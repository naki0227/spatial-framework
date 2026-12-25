import { WebAdapter } from "@spatial-framework/adapter-web";
import { checked } from "@spatial-framework/conformance";
import { type PresentationKind, UnsupportedError, World } from "@spatial-framework/core";
import { boxCarry, rules } from "./box-carry.ts";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = get("status");
const notes = get("notes");
const enter = get<HTMLButtonElement>("enter");
const choice = get<HTMLSelectElement>("rule");

const adapter = new WebAdapter({
  canvas: get<HTMLCanvasElement>("view"),
  background: "#eef1f4",
  eye: { from: [0, 1.5, 0.5], to: [0, 0.85, -0.6] },
});
const world = new World(checked(adapter), (d) => {
  // アダプターの不具合。見逃さないよう、ページのエラーとしても知らせる
  if (d.code.startsWith("ADAPTER_")) reportError(new Error(`${d.code}: ${d.message}`));
  notes.textContent = `${d.code}: ${d.message}`;
});

async function show(kind: PresentationKind): Promise<void> {
  const space = await world.open(kind);
  document.body.dataset.space = kind;
  notes.textContent = "";
  boxCarry(space, rules[choice.value as keyof typeof rules], (state) => {
    status.textContent = state;
  });
  leave = () => {
    // 自分で閉じるときは、閉じられたときの戻り先を開かない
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

/** 開いている途中の操作を受け付けず、開けなければページ内の表示へ戻す。 */
async function change(kind: PresentationKind): Promise<void> {
  enter.disabled = choice.disabled = true;
  await leave();
  leave = async () => {};
  try {
    await show(kind);
  } catch (error) {
    await show("bounded");
    notes.textContent = error instanceof UnsupportedError ? error.message : String(error);
  }
  choice.disabled = false;
  enter.disabled = (await adapter.capability("immersive")).status === "unsupported";
}
enter.addEventListener("click", () => change("immersive"));
choice.addEventListener("change", () => change("bounded"));

await change("bounded");
