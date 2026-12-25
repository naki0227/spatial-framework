# 対応表

`node scripts/support.mjs` が、各アダプターの `support.json` から作る。手で直さない。

| 検証段階 | 意味 |
|---|---|
| `documented` | 資料で読んだだけ |
| `simulated` | 模擬の部品や作ったデータで動いた |
| `emulated` | ブラウザ・WebXRの模擬環境・公式エミュレータで動いた |
| `device-verified` | 実機で動いた |

## Android XRのボタンの板

| できること | 検証段階 | 根拠 |
|---|---|---|
| 文とボタンの表示、押した時の動作 | `emulated` | [05-xr-emulator.md](../docs/experiments/05-xr-emulator.md) |

## 2D表示のグラス（Web）

| できること | 検証段階 | 根拠 |
|---|---|---|
| 文とボタンの表示、決定キーでの操作 | `emulated` | [guide.spec.ts](../e2e/guide.spec.ts) |

## visionOS（RealityKit）

| できること | 検証段階 | 根拠 |
|---|---|---|
| 物体と、2Dの窓の表示 | `emulated` | [10-visionos-simulator.md](../docs/experiments/10-visionos-simulator.md) |
| 窓のボタン（Glance）の押下 | `emulated` | [10-visionos-simulator.md](../docs/experiments/10-visionos-simulator.md) |
| 手で掴んで運ぶ | `simulated` | [BoxCarryTests.swift](../adapters/realitykit/Tests/SpatialRealityKitTests/BoxCarryTests.swift) |
| 机の面だけを動く制約 | `simulated` | [BoxCarryTests.swift](../adapters/realitykit/Tests/SpatialRealityKitTests/BoxCarryTests.swift) |
| 拡縮 | `simulated` | [BoxCarryTests.swift](../adapters/realitykit/Tests/SpatialRealityKitTests/BoxCarryTests.swift) |
| 入力の取消や画面の切り替えを中断にする | `simulated` | [BoxCarryTests.swift](../adapters/realitykit/Tests/SpatialRealityKitTests/BoxCarryTests.swift) |
| GLBの表示と掴み（画像のないもの。ビルド時にUSDZへ変換） | `simulated` | [AssetTests.swift](../adapters/realitykit/Tests/SpatialRealityKitTests/AssetTests.swift) |

## Android XR（Jetpack SceneCore）

| できること | 検証段階 | 根拠 |
|---|---|---|
| 手で掴んで運ぶ | `emulated` | [05-xr-emulator.md](../docs/experiments/05-xr-emulator.md) |
| 視線とつまむ操作で掴む | `emulated` | [05-xr-emulator.md](../docs/experiments/05-xr-emulator.md) |
| ホームへの移動や入力の取消を中断にする | `emulated` | [05-xr-emulator.md](../docs/experiments/05-xr-emulator.md) |
| 机の面だけを動く制約 | `simulated` | [BoxCarryTest.kt](../adapters/scenecore/src/test/kotlin/io/github/naki0227/spatial/scenecore/BoxCarryTest.kt) |
| 両手での拡縮 | `simulated` | [BoxCarryTest.kt](../adapters/scenecore/src/test/kotlin/io/github/naki0227/spatial/scenecore/BoxCarryTest.kt) |
| 床の高さに合わせる | `emulated` | [09-floor-height.md](../docs/experiments/09-floor-height.md) |
| GLBの表示と掴み | `emulated` | [04-three-live-layering.md](../docs/experiments/04-three-live-layering.md) |

## Viconの橋渡し

| できること | 検証段階 | 根拠 |
|---|---|---|
| 計測した位置を読む | `simulated` | [0009-tracking-and-glance.md](../docs/adr/0009-tracking-and-glance.md) |

## Webページ・WebXR

| できること | 検証段階 | 根拠 |
|---|---|---|
| ページで、マウスで掴んで運ぶ | `emulated` | [page.spec.ts](../e2e/page.spec.ts) |
| WebXRで、コントローラーで掴んで運ぶ | `emulated` | [xr.spec.ts](../e2e/xr.spec.ts) |
| 机の面だけを動く制約 | `emulated` | [xr.spec.ts](../e2e/xr.spec.ts) |
| 入力が途中で消えたら中断にする | `emulated` | [xr.spec.ts](../e2e/xr.spec.ts) |
| GLBの表示と掴み | `emulated` | [04-three-live-layering.md](../docs/experiments/04-three-live-layering.md) |
| 空間に浮かぶボタンの板 | `emulated` | [07-shared-buttons.md](../docs/experiments/07-shared-buttons.md) |
