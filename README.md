# spatial-framework (working name)

> **Status: prototype.** One sample app runs from the same TypeScript in a web page, in WebXR and on Jetpack SceneCore.
> This was checked only in an emulated WebXR runtime and against SceneCore's official test fakes. **Nothing has been verified on a device or emulator.** An Android XR app builds, but nobody has launched it on real hardware.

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

Try it with `npm ci --ignore-scripts && npm run dev`. Other commands are in [AGENTS.md](AGENTS.md).

## 日本語

空間コンピューティング向けの共通化を、実装を通じて検証するプロジェクトです。現在は**試作の段階**です。同じTypeScriptの箱アプリが、Webページ・WebXR・Android XR（SceneCore）で動きます。ただし確認は模擬環境までで、**実機で確かめたことはありません**。Android XR用のAPKは作れますが、端末やエミュレータで起動したことはありません。

| 読みたいこと | 資料 |
|---|---|
| 比較実験の結果 | [docs/experiments/03-comparison.md](docs/experiments/03-comparison.md) |
| 設計 | [docs/design/architecture.md](docs/design/architecture.md) |
| 設計判断の理由 | [docs/adr/](docs/adr/) |
| PoCと比較実験の計画 | [docs/poc-plan.md](docs/poc-plan.md) |
| 調査結果と出典 | [docs/research/](docs/research/) |
| 残りの作業 | [docs/todo.md](docs/todo.md) |

## License

[Apache-2.0](LICENSE). Platform SDKs are not included; get them from their vendors under their own terms.
