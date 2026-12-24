# Todo

更新: 2026-12-24（UTC）

## 本人の判断待ち

- [ ] 作る範囲と中止条件（ADR 0001）
- [ ] 言語と実行方式（ADR 0002）
- [ ] 目標が衝突したときの原則（ADR 0003）
- [ ] 最初の2環境。Macと実機の有無の確認を含む（ADR 0006）
- [ ] ライセンス（ADR 0007）
- [ ] 残りのADR 0004・0005の承認

## 承認後

- [ ] 段階1: three-live・ViroReact・WebSpatialで箱と変更課題を書く
- [ ] Phase 2: CI（formatter / linter / typecheck / unit / contract / build / 依存ライセンスとSDK混入の検査）。機能とは別コミット
- [ ] 段階2: Core・fake・Webアダプター
- [ ] 段階3以降は [poc-plan.md](poc-plan.md)

## 要確認

- [ ] visionOS: `ManipulationComponent` の許可要否と、追跡を失ったときの終了理由（実機）
- [ ] SceneCore: 移動イベントの頻度と、必ず終了が届くか（実機）
- [ ] fork版React Nativeの継続性
- [ ] Meta SDKへの任意依存の可否（条文の専門家確認）
- [ ] 名前。候補の単独名はnpm・crates.ioですべて使用済み。商標は未調査

## 保留

- 外部計測アダプター（計測室を使える時期が決まるまで）
- MCPサーバー、コード生成器、2D表示グラス向けの別プロファイル
