import type { Pose, Quat, Vec3 } from "@spatial-framework/core";
import type { BodySample, TrackingFrame } from "./index.ts";

/** Viconの既定の軸（+X前・+Y左・+Z上、mm）から、+X右・+Y上・-Z前、mへ。 */
export function viconToPose(t: Vec3, q: Quat): Pose {
  return {
    p: [-t[1] / 1000, t[2] / 1000, -t[0] / 1000],
    q: [-q[1], q[2], -q[0], q[3]],
  };
}

/** adapters/vicon/bridge.py が送る1行を読む。形が違えば、位置として使わず例外にする。 */
export function readViconFrame(line: string): TrackingFrame {
  const raw = JSON.parse(line);
  if (raw?.format !== "vicon-frame/1") throw new Error(`Unknown tracking format: ${raw?.format}`);
  if (!Number.isInteger(raw.frame) || !Array.isArray(raw.subjects)) {
    throw new Error("Malformed tracking frame");
  }
  return { frame: raw.frame, samples: raw.subjects.map(sample) };
}

function sample(raw: { name: unknown; t?: unknown; q?: unknown; lost?: unknown }): BodySample {
  if (typeof raw.name !== "string") throw new Error("Malformed tracking subject");
  if (raw.lost === true) return { body: raw.name, lost: true };
  if (!numbers(raw.t, 3) || !numbers(raw.q, 4) || Math.abs(Math.hypot(...raw.q) - 1) > 0.01) {
    throw new Error(`Malformed pose: ${raw.name}`);
  }
  return {
    body: raw.name,
    pose: viconToPose(raw.t as unknown as Vec3, raw.q as unknown as Quat),
  };
}

const numbers = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every(Number.isFinite);
