import { readViconFrame, type TrackingFrame } from "@spatial-framework/tracking";

const PERIOD = 14;

/** 計測機がない時に使う合成データ。実測ではない。橋渡しと同じ形の行を作る。 */
export function demoLine(seconds: number): string {
  const t = seconds % PERIOD;
  // 目標の上 → 左へ離す → 途中で1秒隠れる → 目標へ戻す
  const x =
    t < 4
      ? 0.25
      : t < 6
        ? 0.25 - (t - 4) * 0.25
        : t < 10
          ? -0.25
          : t < 12
            ? -0.25 + (t - 10) * 0.25
            : 0.25;
  const hidden = t >= 8 && t < 9;
  return JSON.stringify({
    format: "vicon-frame/1",
    frame: Math.round(seconds * 100),
    subjects: [
      hidden
        ? { name: "box", lost: true }
        : { name: "box", t: [600, -x * 1000, 900], q: [0, 0, 0, 1] },
      { name: "glasses", t: [0, 0, 1600], q: [0, 0, 0, 1] },
    ],
  });
}

/** `?live` なら橋渡し、なければ合成データにつなぐ。 */
export function connect(
  onFrame: (frame: TrackingFrame) => void,
  onProblem: (message: string) => void,
): void {
  const query = new URLSearchParams(location.search);
  const receive = (line: string): void => {
    try {
      onFrame(readViconFrame(line));
    } catch (error) {
      onProblem(String(error));
    }
  };
  if (query.has("live")) {
    // 切れた時のつなぎ直しはブラウザが行う
    new EventSource("/tracking").addEventListener("message", (event) => receive(event.data));
  } else {
    const speed = Number(query.get("speed") ?? 1);
    const start = performance.now();
    setInterval(() => receive(demoLine(((performance.now() - start) / 1000) * speed)), 20);
  }
}
