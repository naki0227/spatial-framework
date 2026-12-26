import { BridgeAdapter, type NativeInfo } from "@spatial-framework/adapter-bridge";
import { checked } from "@spatial-framework/conformance";
import { World } from "@spatial-framework/core";
import { boxCarry, rules } from "./box-carry.ts";

// ネイティブのホストが用意する関数と、ホストから呼ばれる関数
declare global {
  var hostPost: (json: string) => void;
  var hostReport: (kind: string, text: string) => void;
  var hostReceive: (json: string) => void;
  var start: (info: NativeInfo, rule: keyof typeof rules) => void;
  /** 状態が "closed" の時に、もう一度開く。箱は最初の場所に戻る */
  var reopen: () => void;
}

globalThis.start = (info, rule) => {
  const adapter = new BridgeAdapter(info, (json) => hostPost(json));
  globalThis.hostReceive = (json) => adapter.receive(json);
  const report = (code: string, message: string) => hostReport("diagnostic", `${code}: ${message}`);
  const world = new World(checked(adapter), (d) => report(d.code, d.message));
  globalThis.reopen = () => {
    world.open("immersive").then(
      (space) => {
        // 立体だけが閉じ、窓が残ることがある（visionOSでホームへ戻った時など）
        space.onState = (state) => {
          if (state === "closed") hostReport("state", state);
        };
        boxCarry(space, rules[rule], (state) => hostReport("state", state));
      },
      (error) => {
        report("OPEN_FAILED", String(error));
        hostReport("state", "closed");
      },
    );
  };
  reopen();
};
