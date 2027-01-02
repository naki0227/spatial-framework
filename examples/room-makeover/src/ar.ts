import type { Item } from "./layout.ts";
import { onPlane, pick, type Ray, type Vec3 } from "./pick.ts";

/**
 * ARの中で、家具を1つずつ床の上で動かす。
 *
 * three-live 2.3.1の `grab` を使わない理由:
 * - スマホの指では始まらず、指を動かすと部屋全体が動く
 * - `snapTo: { surface: "floor" }` は、`<three-live>` のARでは家具を床の25 cm下へ置く
 */
export interface ARHost {
  readonly active: () => boolean;
  readonly items: () => readonly Item[];
  /** 床の上の動かした先を渡す。部屋の外へ出さない処理などは、受け取った側で行う */
  readonly move: (item: Item, x: number, z: number) => void;
}

/** 部屋を置いた場所を表す行列（回転・移動・一様な拡大）を使い、現実の線を部屋の中の線に直す。 */
export function toRoom(root: ArrayLike<number>, { from, dir }: Ray): Ray {
  const m = (i: number) => root[i] ?? 0;
  const s2 = m(0) ** 2 + m(1) ** 2 + m(2) ** 2;
  const turn = ([x, y, z]: Vec3): Vec3 => [
    (m(0) * x + m(1) * y + m(2) * z) / s2,
    (m(4) * x + m(5) * y + m(6) * z) / s2,
    (m(8) * x + m(9) * y + m(10) * z) / s2,
  ];
  return { from: turn([from[0] - m(12), from[1] - m(13), from[2] - m(14)]), dir: turn(dir) };
}

type Hold = { item: Item; y: number; dx: number; dz: number };

export function arMover(host: ARHost) {
  const known = new WeakSet<XRSession>();
  /** 押している指や手。掴めるかは、次のコマで線が分かってから決める */
  const pressed = new Map<XRInputSource, Hold | "new" | "missed">();
  let placed = false;
  const holding = () => [...pressed.values()].some((v) => v === "new" || typeof v === "object");

  // three-liveは、windowまで届いた指の動きで部屋全体を動かす。家具を掴んでいる間は届かせない
  window.addEventListener(
    "touchmove",
    (e) => {
      if (host.active() && placed && holding()) e.stopPropagation();
    },
    { capture: true, passive: true },
  );

  const watch = (session: XRSession): void => {
    known.add(session);
    placed = false;
    pressed.clear();
    session.addEventListener("selectstart", ({ inputSource }) => {
      if (placed) pressed.set(inputSource, "new");
    });
    session.addEventListener("selectend", ({ inputSource }) => {
      pressed.delete(inputSource);
      // 最初の1回は、three-liveが部屋を床に置くのに使う
      placed = true;
    });
  };

  return {
    name: "room-makeover-ar",
    onXRFrame(
      viewer: { modelRootMatrix?: ArrayLike<number> | null },
      session: XRSession,
      frame: XRFrame,
      space: XRReferenceSpace,
    ): void {
      if (!host.active() || !viewer.modelRootMatrix) return;
      if (!known.has(session)) watch(session);
      for (const [source, state] of pressed) {
        if (state === "missed") continue;
        const t = frame.getPose(source.targetRaySpace, space)?.transform.matrix;
        if (!t) continue;
        const at = (i: number) => t[i] ?? 0;
        const ray = toRoom(viewer.modelRootMatrix, {
          from: [at(12), at(13), at(14)],
          dir: [-at(8), -at(9), -at(10)],
        });
        if (state === "new") {
          const hit = pick(host.items(), ray);
          const start = hit && onPlane(ray, hit.y);
          const { item, y } = hit ?? {};
          const taken = [...pressed.values()].some(
            (v) => typeof v === "object" && v.item.id === item?.id,
          );
          pressed.set(
            source,
            item && start && y !== undefined && !taken
              ? { item, y, dx: item.x - start.x, dz: item.z - start.z }
              : "missed",
          );
          continue;
        }
        const now = onPlane(ray, state.y);
        // 水平に近い線は、とても遠い床に当たる。8 mより先は動かさない
        if (!now || Math.hypot(now.x - ray.from[0] * 100, now.z - ray.from[2] * 100) > 800)
          continue;
        host.move(state.item, now.x + state.dx, now.z + state.dz);
      }
    },
  };
}
