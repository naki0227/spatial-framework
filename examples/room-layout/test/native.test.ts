import type { NativeInfo } from "@spatial-framework/adapter-bridge";
import type { Glance } from "@spatial-framework/glance";
import { beforeEach, expect, it, vi } from "vitest";
import "../src/native.ts";

const info: NativeInfo = {
  name: "test",
  strategies: {
    bounded: [],
    immersive: [
      {
        id: "os-managed",
        rotate: "selectable",
        scale: "selectable",
        constrain: ["plane"],
        native: [],
      },
    ],
  },
};

let glance: Glance;
let items: number;
let opened: string[];
/** 次に開く時の失敗の理由 */
let refuse: string | undefined;
let diagnostics: string[];

beforeEach(() => {
  opened = [];
  refuse = undefined;
  diagnostics = [];
  globalThis.hostReport = (kind, text) => {
    if (kind === "glance") glance = JSON.parse(text);
    else if (kind === "state") items = JSON.parse(text).items.length;
    else diagnostics.push(`${kind} ${text}`);
  };
  // 頼まれたことを、いつも引き受けるネイティブのホスト
  globalThis.hostPost = (json) => {
    const { type, call, id } = JSON.parse(json);
    if (type === "apply") return;
    if (type === "open") {
      opened.push(id);
      const reason = refuse;
      refuse = undefined;
      if (reason) {
        queueMicrotask(() => hostReceive(JSON.stringify({ type: "failed", call, reason })));
        return;
      }
    }
    const value = type === "capability" ? { status: "available" } : undefined;
    queueMicrotask(() => hostReceive(JSON.stringify({ type: "reply", call, value })));
  };
});

const ids = () => glance.actions?.map(({ id }) => id);
const closed = () => {
  const event = { type: "presentation", id: opened.at(-1), state: "closed" };
  hostReceive(JSON.stringify({ type: "events", events: [event] }));
};

it("OSや利用者が場面を閉じたら、窓のボタンから、同じ配置で開き直せる", async () => {
  startRoom(info, null);
  await vi.waitFor(() => expect(ids()).toContain("sofa"));
  press("sofa");
  expect(items).toBe(5);

  closed();
  expect(ids()).toEqual(["open"]);

  press("open");
  await vi.waitFor(() => expect(ids()).toContain("sofa"));
  expect(opened).toHaveLength(2);
  expect(items).toBe(5);
  press("sofa");
  expect(items).toBe(6);
  expect(diagnostics).toEqual([]);
});

it("開けなかった時は、理由を知らせ、もう一度試せる", async () => {
  refuse = "the user cancelled";
  startRoom(info, null);
  await vi.waitFor(() => expect(ids()).toEqual(["open"]));
  expect(glance.detail).toContain("the user cancelled");
  expect(diagnostics).toHaveLength(1);

  press("open");
  await vi.waitFor(() => expect(ids()).toContain("sofa"));
});
