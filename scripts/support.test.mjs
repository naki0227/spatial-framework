import { expect, test } from "vitest";
import { problemsOf, tableOf } from "./support.mjs";

const feature = { name: "掴む", level: "emulated", evidence: "docs/a.md" };
const device = { model: "XR-1", os: "14", date: "2027-01-02" };
const check = (change, exists = () => true) =>
  problemsOf({ platform: "P", features: [{ ...feature, ...change }] }, exists);

test("根拠のある記録は通る", () => {
  expect(check({})).toEqual([]);
  expect(check({ level: "device-verified", device })).toEqual([]);
});

test.each([
  ["記録なし", undefined],
  ["機種なし", { ...device, model: undefined }],
  ["OS版なし", { ...device, os: undefined }],
  ["日付なし", { ...device, date: undefined }],
  ["日付の形が違う", { ...device, date: "昨日" }],
])("実機の記録が足りないdevice-verifiedは拒む: %s", (_, record) => {
  expect(check({ level: "device-verified", device: record })).toHaveLength(1);
});

test("知らない段階、根拠のない記録、段階と合わない実機の記録を拒む", () => {
  expect(check({ level: "supported" })).toHaveLength(1);
  expect(check({}, () => false)).toHaveLength(1);
  expect(check({ device })).toHaveLength(1);
  expect(problemsOf({ platform: "P", features: [] })).toHaveLength(1);
});

test("表に、実機の機種・OS版・日付が出る", () => {
  const features = [{ ...feature, level: "device-verified", device }];
  expect(tableOf([{ platform: "P", features }])).toContain("（XR-1、14、2027-01-02）");
});
