import { BridgeAdapter, BridgeGlance, type NativeInfo } from "@spatial-framework/adapter-bridge";
import { checked } from "@spatial-framework/conformance";
import { type Presentation, World } from "@spatial-framework/core";
import { GlanceView } from "@spatial-framework/glance";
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
  const surface = new BridgeGlance((json) => hostReport("glance", json));
  globalThis.press = (id) => surface.press(id);
  let last = saved;
  const enter = () => {
    world.open("immersive").then(begin, (error) => {
      report("OPEN_FAILED", String(error));
      wait(`開けませんでした: ${error}`);
    });
  };
  const begin = (space: Presentation) => {
    new Room(space, surface, last, (state) => {
      last = state.saved;
      hostReport("state", JSON.stringify(state));
    });
    // 立体だけが閉じ、窓が残ることがある。勝手に開き直さず、窓のボタンで選んでもらう
    space.onState = (state) => {
      if (state === "closed") wait("");
    };
  };
  const wait = (detail: string) => {
    new GlanceView(surface, enter).show({
      title: "部屋の模様替え",
      detail,
      actions: [{ id: "open", label: "部屋を開く" }],
    });
  };
  enter();
};
