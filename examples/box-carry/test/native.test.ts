import type { NativeInfo } from "@spatial-framework/adapter-bridge";
import { expect, it, vi } from "vitest";
import "../src/native.ts";

const os = { id: "os-proposed", rotate: "selectable", scale: "selectable" } as const;
const info: NativeInfo = {
  name: "test",
  strategies: { bounded: [], immersive: [{ ...os, constrain: ["plane"], native: [] }] },
};

it("場面が閉じた時と開けなかった時は知らせ、開き直せる", async () => {
  const states: string[] = [];
  const diagnostics: string[] = [];
  let refuse = false;
  let opened = "";
  globalThis.hostReport = (kind, text) => (kind === "state" ? states : diagnostics).push(text);
  globalThis.hostPost = (json) => {
    const { type, call, id } = JSON.parse(json);
    if (type === "apply") return;
    if (type === "open") opened = id;
    const answer =
      type === "open" && refuse
        ? { type: "failed", call, reason: "the user cancelled" }
        : { type: "reply", call, value: { status: "available" } };
    queueMicrotask(() => hostReceive(JSON.stringify(answer)));
  };

  start(info, "table");
  await vi.waitFor(() => expect(states).toEqual(["idle"]));

  const event = { type: "presentation", id: opened, state: "closed" };
  hostReceive(JSON.stringify({ type: "events", events: [event] }));
  expect(states).toEqual(["idle", "closed"]);

  refuse = true;
  reopen();
  await vi.waitFor(() => expect(states).toEqual(["idle", "closed", "closed"]));
  expect(diagnostics.join()).toContain("the user cancelled");

  refuse = false;
  reopen();
  await vi.waitFor(() => expect(states).toEqual(["idle", "closed", "closed", "idle"]));
  expect(diagnostics).toHaveLength(1);
});
