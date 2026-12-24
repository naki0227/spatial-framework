import { WebAdapter } from "@spatial-framework/adapter-web";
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
const world = new World(adapter, (d) => {
  notes.textContent = `${d.code}: ${d.message}`;
});

async function show(kind: PresentationKind): Promise<void> {
  const space = await world.open(kind);
  document.body.dataset.space = kind;
  notes.textContent = "";
  boxCarry(space, rules[choice.value as keyof typeof rules], (state) => {
    status.textContent = state;
  });
  leave = () => space.close();
  if (kind === "immersive") {
    space.onState = (state) => {
      if (state === "closed") void show("bounded");
    };
  }
}
let leave: () => Promise<void> = async () => {};

enter.addEventListener("click", async () => {
  await leave();
  try {
    await show("immersive");
  } catch (error) {
    await show("bounded");
    notes.textContent = error instanceof UnsupportedError ? error.message : String(error);
  }
});
choice.addEventListener("change", async () => {
  await leave();
  await show("bounded");
});

await show("bounded");
enter.disabled = (await adapter.capability("immersive")).status === "unsupported";
