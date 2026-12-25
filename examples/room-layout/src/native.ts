import { BridgeAdapter, BridgeGlance, type NativeInfo } from "@spatial-framework/adapter-bridge";
import { checked } from "@spatial-framework/conformance";
import { World } from "@spatial-framework/core";
import { Room } from "./room.ts";

// ネイティブのホストが用意する関数と、ホストから呼ばれる関数
declare global {
  var hostPost: (json: string) => void;
  var hostReport: (kind: string, text: string) => void;
  var hostReceive: (json: string) => void;
  var startRoom: (info: NativeInfo, saved: string | null) => void;
  var press: (id: string) => void;
}

globalThis.startRoom = (info, saved) => {
  const adapter = new BridgeAdapter(info, (json) => hostPost(json));
  globalThis.hostReceive = (json) => adapter.receive(json);
  const report = (code: string, message: string) => hostReport("diagnostic", `${code}: ${message}`);
  const world = new World(checked(adapter), (d) => report(d.code, d.message));
  world.open("immersive").then(
    (space) => {
      const surface = new BridgeGlance((json) => hostReport("glance", json));
      globalThis.press = (id) => surface.press(id);
      new Room(space, surface, saved, (state) => hostReport("state", JSON.stringify(state)));
    },
    (error) => report("OPEN_FAILED", String(error)),
  );
};
