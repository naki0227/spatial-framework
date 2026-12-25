import { WebAdapter } from "@spatial-framework/adapter-web";
import { type PresentationKind, World } from "@spatial-framework/core";
import { catalog, type Item, Room } from "./room.ts";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const message = get("message");
const enter = get<HTMLButtonElement>("enter");
const undo = get<HTMLButtonElement>("undo");
const redo = get<HTMLButtonElement>("redo");
const turn = get<HTMLButtonElement>("turn");
const remove = get<HTMLButtonElement>("remove");
let room: Room;

for (const [kind, { label }] of Object.entries(catalog)) {
  const add = document.createElement("button");
  add.type = "button";
  add.textContent = `${label}を足す`;
  add.onclick = () => room.add(kind as Item["kind"]);
  get("catalog").append(add);
}
undo.onclick = () => room.undo();
redo.onclick = () => room.redo();
turn.onclick = () => room.turn();
remove.onclick = () => room.remove();

const adapter = new WebAdapter({
  canvas: get<HTMLCanvasElement>("view"),
  background: "#eef1f4",
  eye: { from: [0, 1.5, 0.4], to: [0, 0.8, -0.6] },
});
const world = new World(adapter, (d) => {
  message.textContent = `${d.code}: ${d.message}`;
});

async function show(kind: PresentationKind): Promise<void> {
  const space = await world.open(kind);
  document.body.dataset.space = kind;
  room = new Room(space, localStorage.getItem("room"), (state) => {
    localStorage.setItem("room", state.saved);
    undo.disabled = !state.canUndo;
    redo.disabled = !state.canRedo;
    turn.disabled = remove.disabled = !state.selected;
    message.textContent = state.message;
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
