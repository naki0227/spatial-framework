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
}

globalThis.start = (info, rule) => {
  const adapter = new BridgeAdapter(info, (json) => hostPost(json));
  globalThis.hostReceive = (json) => adapter.receive(json);
  const report = (code: string, message: string) => hostReport("diagnostic", `${code}: ${message}`);
  const world = new World(checked(adapter), (d) => report(d.code, d.message));
  world.open("immersive").then(
    (space) => boxCarry(space, rules[rule], (state) => hostReport("state", state)),
    (error) => report("OPEN_FAILED", String(error)),
  );
};
