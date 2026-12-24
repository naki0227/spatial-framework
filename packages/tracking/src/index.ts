import type { Pose } from "@spatial-framework/core";

export { readViconFrame, viconToPose } from "./vicon.ts";

/** 1つの物体の1回分の計測。見失った時は値を持たせず、原点などの値と取り違えないようにする。 */
export type BodySample =
  { readonly body: string; readonly pose: Pose } | { readonly body: string; readonly lost: true };

export interface TrackingFrame {
  /** 計測側が付けた番号。再生し直すと戻ることがある */
  readonly frame: number;
  readonly samples: readonly BodySample[];
}

export interface TrackerOptions {
  /** この時間届かなければ見失ったとみなす (ms) */
  readonly staleAfter?: number;
}

/**
 * 描画も操作も持たない、外からの位置の入力。座標は計測室の原点基準、右手系・+Y上・-Z前・m。
 * 計測側の時計とは比べられないので、古さは受け取った側の時計で判断する。
 */
export class Tracker {
  readonly #staleAfter: number;
  readonly #bodies = new Map<string, { pose: Pose | null; seen: number }>();
  #last: number | undefined;

  constructor(options: TrackerOptions = {}) {
    this.#staleAfter = options.staleAfter ?? 200;
  }

  /** 同じ番号の繰り返しは新しい計測として数えない。止まった計測を「動いていない」と見せないため。 */
  receive(frame: TrackingFrame, now: number): void {
    if (frame.frame === this.#last) return;
    this.#last = frame.frame;
    for (const sample of frame.samples) {
      this.#bodies.set(sample.body, { pose: "pose" in sample ? sample.pose : null, seen: now });
    }
  }

  /** 今の位置。見失っている・届いていない・一度も見ていない時はnull */
  pose(body: string, now: number): Pose | null {
    const known = this.#bodies.get(body);
    return known && now - known.seen <= this.#staleAfter ? known.pose : null;
  }
}
