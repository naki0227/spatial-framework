import { WebGlance } from "@spatial-framework/adapter-glance-web";
import { WebAdapter, XRPanel } from "@spatial-framework/adapter-web";
import { checked } from "@spatial-framework/conformance";
import { type PresentationKind, World } from "@spatial-framework/core";
import { Room } from "./room.ts";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const message = get("message");
const enter = get<HTMLButtonElement>("enter");
const page = new WebGlance(get("controls"));
const panel = new XRPanel({ p: [0, 1.25, -1], q: [0, 0, 0, 1] }, 0.8);

const adapter = new WebAdapter({
  canvas: get<HTMLCanvasElement>("view"),
  background: "#eef1f4",
  panel,
  eye: { from: [0, 1.5, 0.4], to: [0, 0.8, -0.6] },
});
const world = new World(checked(adapter), (d) => {
  // アダプターの不具合。見逃さないよう、ページのエラーとしても知らせる
  if (d.code.startsWith("ADAPTER_")) reportError(new Error(`${d.code}: ${d.message}`));
  message.textContent = `${d.code}: ${d.message}`;
});

async function show(kind: PresentationKind): Promise<void> {
  const space = await world.open(kind);
  document.body.dataset.space = kind;
  const surface = kind === "immersive" ? panel : page;
  new Room(space, surface, localStorage.getItem("room"), (state) => {
    localStorage.setItem("room", state.saved);
    document.body.dataset.layout = JSON.stringify(state.items);
  });
  leave = () => {
    delete space.onState;
    return space.close();
  };
  if (kind === "immersive") {
    space.onState = (state) => {
      if (state === "closed") void change("bounded");
    };
  }
}
let leave: () => Promise<void> = async () => {};

/** 開けなければページ内の表示へ戻す。 */
async function change(kind: PresentationKind): Promise<void> {
  enter.disabled = true;
  await leave();
  leave = async () => {};
  try {
    await show(kind);
  } catch (error) {
    await show("bounded");
    message.textContent = String(error);
  }
  enter.disabled = (await adapter.capability("immersive")).status === "unsupported";
}
enter.addEventListener("click", () => change("immersive"));

await change("bounded");
