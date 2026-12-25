import { expect, test } from "vitest";
import { type Glance, type GlanceSurface, GlanceView } from "../src/index.ts";

function device(display: boolean, speech: boolean) {
  const log: string[] = [];
  let act: (id: string) => void = () => {};
  const surface: GlanceSurface = {
    name: "test",
    display,
    speech,
    render: (glance: Glance) => log.push(`show ${glance.title}`),
    speak: (text) => log.push(`say ${text}`),
    connect: (onAction) => {
      act = onAction;
    },
  };
  const view = new GlanceView(surface, (id) => log.push(`act ${id}`));
  return { log, view, press: (id: string) => act(id) };
}

test("同じ内容を繰り返しても、描き直しも読み直しもしない", () => {
  const { log, view } = device(true, true);
  view.show({ title: "右へ 25 cm", say: "右へ" });
  view.show({ title: "右へ 25 cm", say: "右へ" });
  view.show({ title: "右へ 20 cm", say: "右へ" });
  expect(log).toEqual(["show 右へ 25 cm", "say 右へ", "show 右へ 20 cm"]);
});

test("表示のない機器ではtitleを読み、音声のない機器では表示だけになる", () => {
  const ear = device(false, true);
  ear.view.show({ title: "ここです" });
  expect(ear.log).toEqual(["say ここです"]);
  const eye = device(true, false);
  eye.view.show({ title: "ここです", say: "ここです" });
  expect(eye.log).toEqual(["show ここです"]);
  expect(() => device(false, false)).toThrow("neither");
});

test("押せないボタンは、押されても届かない", () => {
  const { log, view, press } = device(true, false);
  view.show({ title: "a", actions: [{ id: "undo", label: "元に戻す", disabled: true }] });
  press("undo");
  view.show({ title: "a", actions: [{ id: "undo", label: "元に戻す", disabled: false }] });
  press("undo");
  expect(log).toEqual(["show a", "show a", "act undo"]);
});

test("今の画面にない操作は届けない", () => {
  const { log, view, press } = device(true, false);
  view.show({ title: "a", actions: [{ id: "go", label: "進む" }] });
  press("go");
  view.show({ title: "b" });
  press("go");
  expect(log).toEqual(["show a", "act go", "show b"]);
});
