# spatial-framework (working name)

> **Status: prototype.** Two sample apps run from the same TypeScript in a web page, in WebXR, on Jetpack SceneCore and on visionOS (RealityKit).
> This was checked only in an emulated WebXR runtime and against SceneCore's official test fakes. The Android XR app also runs in Google's emulator, where one hand grabbed the box and carried it to the target, and a gaze grab interrupted by the system was reported as cancelled. On visionOS, both apps appear in the simulator, their window buttons work, and a mouse-driven pinch carried the box to the target. **Nothing has been verified on a real device.**

**Main development has moved to contributing to [three-live](https://github.com/google/three-live).** This repository stays as the demos, the experiments and the parts three-live does not cover. The core and the adapters get fixes, not new features ([decision](docs/adr/0011-shift-to-contribution.md), Japanese).

An experiment in sharing one application codebase across spatial computing platforms (WebXR, visionOS, Android XR and later OpenXR devices) without flattening what each platform does well.

It is a thin semantic layer, not an engine: apps declare intent such as "this object is grabbable", each platform's own system carries it out, and anything that could not be honoured is reported instead of silently degraded. Rendering stays with RealityKit, Jetpack SceneCore or three.js.

Existing projects already cover much of this space, notably [three-live](https://github.com/google/three-live), [ViroReact](https://github.com/ReactVision/viro), [WebSpatial](https://github.com/webspatial/webspatial-sdk) and [Godot](https://github.com/godotengine/godot). We wrote the same app with three of them and natively. [The comparison](docs/experiments/03-comparison.md) (Japanese) is candid: for a single app the shared layer costs more code than it saves. What it adds is a contract for how a grab ends.

```ts
const space = await world.open("immersive", "bounded");
const box = space.add({ kind: "box", size: [0.2, 0.2, 0.2], color: "#e08a3c" }, pose);
box.grabbable(
  { constrain: { shape: "plane", direction: [0, 1, 0] } },
  { onEnd: (box, reason) => judge(box.pose, reason) },
);
```

Two smaller parts sit beside the core. `packages/tracking` reads poses from an external system such as Vicon, and `packages/glance` shows short messages on glasses that have no 3D display. `npm run dev:guide` combines them: the tracker knows where the box and the wearer are, so even glasses without tracking can say "25 cm to the right". Only synthetic data has been used so far.

`npm run dev:room` is a second, larger sample: arranging furniture with undo, add, remove and save. It was written twice, shared and native, to see [whether the gap grows with features](docs/experiments/06-room-layout.md) (Japanese). It does, but only modestly.

`npm run dev:makeover` arranges real-size furniture on a page and places it in your room through a phone camera. It is built on three-live instead of the shared layer, to find [what three-live still lacks](docs/experiments/11-room-makeover.md) (Japanese). It works on a real iPhone 17 (iOS 27.3). Android phones and headsets are not yet checked.

`npm run dev:dust` is a 60-second game: tap the dust bunnies before they reach your feet. It is an experiment to find [how much of one game can ship unchanged](docs/experiments/12-dust-game.md) (Japanese) on the web, iPhone and Android with three-live. The web version runs in a browser and a simulated headset; the iPhone and Android apps play through in a simulator and an emulator, and have not been tried on real phones yet.

The buttons in that sample are declared once and appear as HTML on the page, as a floating panel inside WebXR, as Android views in Android XR, and as SwiftUI buttons on visionOS.

**[Try the demos in your browser](https://naki0227.github.io/spatial-framework/)** (phones work too; the page is in Japanese). If you have a headset, [tell us how it went](https://github.com/naki0227/spatial-framework/issues/new?template=device-report.yml).

To run it locally, use `npm ci --ignore-scripts && npm run dev`. Other commands are in [AGENTS.md](AGENTS.md).

## 日本語

**主な開発は、[three-live](https://github.com/google/three-live)への貢献に移しました**（[理由](docs/adr/0011-shift-to-contribution.md)）。ここには、デモと実験、three-liveが扱わない部分を残します。

空間コンピューティング向けの共通化を、実装を通じて検証するプロジェクトです。現在は**試作の段階**です。同じTypeScriptのアプリ2つ（箱を運ぶ、部屋の模様替え）が、Webページ・WebXR・Android XR（SceneCore）・visionOS（RealityKit）で動きます。ただし**実機で確かめたことはありません**。Android XRのエミュレータでは、片手で箱を掴んで運べること、途中でホームへ行ったり、OSが入力を取り消したりすると元の場所へ戻ることを確かめました（[実験05](docs/experiments/05-xr-emulator.md)）。両手はまだです。visionOSのシミュレーターでは、表示と窓のボタン、箱をつまんで目標まで運べることを確かめました（つまむ操作はマウスで代用。[実験10](docs/experiments/10-visionos-simulator.md)）。

**[ブラウザで試せます](https://naki0227.github.io/spatial-framework/)**（スマホでも動きます）。ヘッドセットをお持ちの方は、[結果を教えてください](https://github.com/naki0227/spatial-framework/issues/new?template=device-report.yml)。

Viconなどの外部計測と、2D表示のグラスにも、Coreとは別の小さな口を用意しました（[ADR 0009](docs/adr/0009-tracking-and-glance.md)）。こちらも合成データで動かしただけです。

| 読みたいこと | 資料 |
|---|---|
| 対応表（どこまで確かめたか） | [docs/support.md](docs/support.md) |
| 比較実験の結果 | [docs/experiments/03-comparison.md](docs/experiments/03-comparison.md) |
| 機能を増やした時の比較 | [docs/experiments/06-room-layout.md](docs/experiments/06-room-layout.md) |
| three-liveで作った、実寸の模様替え | [docs/experiments/11-room-makeover.md](docs/experiments/11-room-makeover.md) |
| 1つのコードのゲームを、3つの環境に出す実験 | [docs/experiments/12-dust-game.md](docs/experiments/12-dust-game.md) |
| アダプターの書き方と確かめ方 | [docs/writing-an-adapter.md](docs/writing-an-adapter.md) |
| 設計 | [docs/design/architecture.md](docs/design/architecture.md) |
| 設計判断の理由 | [docs/adr/](docs/adr/) |
| PoCと比較実験の計画 | [docs/poc-plan.md](docs/poc-plan.md) |
| 調査結果と出典 | [docs/research/](docs/research/) |
| 残りの作業 | [docs/todo.md](docs/todo.md) |

## License

[Apache-2.0](LICENSE). Platform SDKs are not included; get them from their vendors under their own terms.
