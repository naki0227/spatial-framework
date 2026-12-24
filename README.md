# spatial-framework (working name)

> **Status: research and design. There is no usable code yet.**
> No platform listed here is supported, and nothing has been verified on a device.

An experiment in sharing one application codebase across spatial computing platforms (WebXR, visionOS, Android XR and later OpenXR devices) without flattening what each platform does well.

The proposal is a thin semantic layer, not an engine: apps declare intent such as "this object is grabbable", each platform's own system carries it out, and anything that could not be honoured is reported instead of silently degraded. Rendering stays with RealityKit, Jetpack SceneCore or three.js.

Existing projects already cover much of this space, notably [three-live](https://github.com/google/three-live), [ViroReact](https://github.com/ReactVision/viro), [WebSpatial](https://github.com/webspatial/webspatial-sdk) and [Godot](https://github.com/godotengine/godot). The first step is therefore to test whether they are already enough. "They are" would be a valid result.

## 日本語

空間コンピューティング向けの共通化を、実装を通じて検証するプロジェクトです。現在は**調査と設計の段階**で、使えるコードはまだありません。対応済みの環境も、実機で確認した事項もありません。

| 読みたいこと | 資料 |
|---|---|
| 設計案と、決める必要があること | [docs/design/architecture.md](docs/design/architecture.md) |
| 設計判断の理由 | [docs/adr/](docs/adr/) |
| PoCと比較実験の計画 | [docs/poc-plan.md](docs/poc-plan.md) |
| 調査結果と出典 | [docs/research/](docs/research/) |
| 残りの作業 | [docs/todo.md](docs/todo.md) |

## License

Not decided yet (see [ADR 0007](docs/adr/0007-license.md)). Until a `LICENSE` file is added, no permission to use or redistribute is granted.
