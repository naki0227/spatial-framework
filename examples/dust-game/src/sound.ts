/** 音の波を計算で作る。どの端末でも、同じ波を鳴らすだけにする。 */
export const RATE = 44100;
export type SoundName = "hit" | "take" | "miss" | "arrive" | "end";

const wave = (seconds: number, at: (t: number, i: number) => number): Float32Array => {
  const out = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => at(i / RATE, i));
  const peak = out.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-6);
  return out.map((v, i) => (v / peak) * 0.5 * Math.min(1, (out.length - i) / 200));
};
/** 指ではじく小さな木琴。高い成分は強く出して、早く消す */
const pluck = (hz: number, t: number): number =>
  t < 0
    ? 0
    : Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * 9) +
      0.8 * Math.sin(2 * Math.PI * hz * 2.76 * t) * Math.exp(-t * 34) +
      0.9 * Math.sin(2 * Math.PI * hz * 5.4 * t) * Math.exp(-t * 90);
/** 布をはたく音。低い「ぽふ」と、短いざらつき */
const pat = (hz: number, seconds: number): Float32Array => {
  let [seed, low] = [1, 0];
  return wave(seconds, (t) => {
    seed = (Math.imul(seed, 48271) >>> 0) % 2147483647;
    low += 0.35 * ((seed / 2147483647) * 2 - 1 - low);
    return (
      Math.sin(2 * Math.PI * hz * t * (1 - t)) * Math.exp(-t * 26) + 0.9 * low * Math.exp(-t * 45)
    );
  });
};
const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99];

/** @param combo 続けて取った数。多いほど高い音になる */
export function sound(name: SoundName, combo = 0): Float32Array {
  const note = SCALE[Math.min(SCALE.length, Math.max(1, combo)) - 1] ?? 392;
  if (name === "take") {
    const cloth = pat(150, 0.45);
    return wave(0.45, (t, i) => pluck(note, t - 0.02) + 0.9 * (cloth[i] ?? 0));
  }
  if (name === "hit") return pat(190, 0.2);
  if (name === "miss") return pat(95, 0.14);
  if (name === "arrive") return wave(0.4, (t) => pluck(262, t) + pluck(220, t - 0.12));
  return wave(1.5, (t) =>
    [392, 523.25, 659.25, 783.99].reduce((sum, hz, i) => sum + pluck(hz, t - i * 0.13), 0),
  );
}
