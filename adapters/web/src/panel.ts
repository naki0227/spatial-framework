import type { Pose } from "@spatial-framework/core";
import type { Glance, GlanceAction, GlanceSurface } from "@spatial-framework/glance";
import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Vector2,
} from "three";

/** 板の中の寸法。1000を板の幅とする */
const WIDTH = 1000;
const EDGE = 40;
const GAP = 20;
const HEADER = 160;
const BUTTON = 100;
const COLUMNS = 4;

const heightFor = (count: number): number =>
  EDGE * 2 + HEADER + Math.ceil(count / COLUMNS) * (BUTTON + GAP);

function boxOf(index: number): { x: number; y: number; w: number; h: number } {
  const w = (WIDTH - EDGE * 2 - GAP * (COLUMNS - 1)) / COLUMNS;
  const x = EDGE + (index % COLUMNS) * (w + GAP);
  return { x, y: EDGE + HEADER + Math.floor(index / COLUMNS) * (BUTTON + GAP), w, h: BUTTON };
}

/** WebXRの中に浮かぶ、文とボタンの板。没入中はHTMLが見えないので、絵として描いて光線で押す。 */
export class XRPanel implements GlanceSurface {
  readonly name = "xr-panel";
  readonly display = true;
  readonly speech = false;
  readonly mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial());
  readonly #canvas = document.createElement("canvas");
  readonly #width: number;
  #glance: Glance = { title: "" };
  #hovered = "";
  #onAction: (id: string) => void = () => {};

  /** 位置は下の辺の中央。ボタンが増えると上へ伸びる。幅の単位はm */
  constructor(pose: Pose, width: number) {
    this.#width = width;
    this.mesh.geometry.translate(0, 0.5, 0);
    this.mesh.position.set(...pose.p);
    this.mesh.quaternion.set(...pose.q);
  }

  connect(onAction: (id: string) => void): void {
    this.#onAction = onAction;
  }

  render(glance: Glance): void {
    this.#glance = glance;
    this.#draw();
  }

  speak(): void {}

  /** 板の上の位置にあるボタン */
  at(uv: Vector2): string | undefined {
    const actions = this.#actions;
    const x = uv.x * WIDTH;
    const y = (1 - uv.y) * heightFor(actions.length);
    return actions.find((_, index) => {
      const box = boxOf(index);
      return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    })?.id;
  }

  hover(ids: readonly string[]): void {
    const hovered = ids.join();
    if (hovered === this.#hovered) return;
    this.#hovered = hovered;
    this.#draw(ids);
  }

  press(id: string): void {
    this.#onAction(id);
  }

  get #actions(): readonly GlanceAction[] {
    return this.#glance.actions ?? [];
  }

  #draw(hovered: readonly string[] = this.#hovered.split(",")): void {
    const context = this.#canvas.getContext("2d");
    if (!context) return;
    const height = heightFor(this.#actions.length);
    const { material } = this.mesh;
    if (!material.map || this.#canvas.height !== height) {
      this.#canvas.width = WIDTH;
      this.#canvas.height = height;
      material.map?.dispose();
      material.map = new CanvasTexture(this.#canvas);
      material.map.colorSpace = SRGBColorSpace;
      material.needsUpdate = true;
      this.mesh.scale.set(this.#width, (this.#width * height) / WIDTH, 1);
    }
    const text = (value: string, size: number, x: number, y: number, room: number): void => {
      context.font = `${size}px system-ui, sans-serif`;
      context.fillText(value, x, y, room);
    };
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, WIDTH, height);
    context.fillStyle = "#1d2733";
    context.textBaseline = "middle";
    context.textAlign = "left";
    text(this.#glance.title, 52, EDGE, EDGE + 35, WIDTH - EDGE * 2);
    text(this.#glance.detail ?? "", 38, EDGE, EDGE + 105, WIDTH - EDGE * 2);
    context.textAlign = "center";
    this.#actions.forEach(({ id, label, disabled }, index) => {
      const { x, y, w, h } = boxOf(index);
      context.fillStyle = disabled ? "#eef1f4" : hovered.includes(id) ? "#a9c7ee" : "#d5dde6";
      context.fillRect(x, y, w, h);
      context.fillStyle = disabled ? "#8a94a0" : "#1d2733";
      text(label, 34, x + w / 2, y + h / 2, w - GAP);
    });
    material.map.needsUpdate = true;
  }
}
