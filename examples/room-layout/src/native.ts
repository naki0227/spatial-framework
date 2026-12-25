import { BridgeAdapter, type NativeInfo } from "@spatial-framework/adapter-bridge";
import { World } from "@spatial-framework/core";
import { catalog, Room } from "./room.ts";

// ネイティブのホストが用意する関数と、ホストから呼ばれる関数
declare global {
  var hostPost: (json: string) => void;
  var hostReport: (kind: string, text: string) => void;
  var hostReceive: (json: string) => void;
  var startRoom: (info: NativeInfo) => void;
  var command: (
    name: "add" | "undo" | "redo" | "turn" | "remove",
    kind: keyof typeof catalog,
  ) => void;
}

globalThis.startRoom = (info) => {
  const adapter = new BridgeAdapter(info, (json) => hostPost(json));
  globalThis.hostReceive = (json) => adapter.receive(json);
  const report = (code: string, message: string) => hostReport("diagnostic", `${code}: ${message}`);
  const world = new World(adapter, (d) => report(d.code, d.message));
  world.open("immersive").then(
    (space) => {
      hostReport("catalog", JSON.stringify(catalog));
      const room = new Room(space, (state) => hostReport("state", JSON.stringify(state)));
      globalThis.command = (name, kind) => room[name](kind);
    },
    (error) => report("OPEN_FAILED", String(error)),
  );
};
