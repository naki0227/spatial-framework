# Todo

更新: 2026-12-24（UTC）

## 本人の判断待ち

- [ ] ADR 0008: Three-Liveを形の供給元として使う方針
- [ ] ADR 0004・0005の確認（試作では採用済み）
- [ ] three-liveへの報告・貢献をするか。貢献にはGoogleのCLAへの署名が要る

## 次にやること

- [ ] SceneCoreの両手拡縮を、生の入力から裏側で吸収する（ネイティブ版の実装が参考になる）
- [ ] 段階4: AndroidのJSホストを作って測る（React Nativeのモジュール / Hermesの自前埋込）。Activityを含む実際に起動できるアプリにする
- [ ] Three-LiveのGLBがSceneCoreの実物で読めるか（エミュレータ）。箱以外の物体の色を変える手段
- [ ] 段階5: Android XRエミュレータでイベント順・原点・見た目を確かめる

## 要確認（実機・エミュレータ）

- [ ] SceneCore: `MovableComponent` と `InteractableComponent` を同じ物体に付けたときの動作。取消を拾えるか
- [ ] SceneCore: 両手が同時に触れたときの動き。床の高さの求め方。移動イベントの頻度
- [ ] visionOSのSafariで、つまむ入力から掴めるか
- [ ] visionOS: `ManipulationComponent` の許可要否と、追跡を失ったときの終了理由
- [ ] 操作感・追従・性能・メモリ

## その他の確認

- [ ] fork版React Nativeの継続性
- [ ] Meta SDKへの任意依存の可否（条文の専門家確認）
- [ ] 名前。候補の単独名はnpm・crates.ioですべて使用済み。商標は未調査
- [ ] Gradleの依存の検証（`verification-metadata.xml`）。Maven Centralのミラーを使っているため

## 保留

- visionOSアダプター（Macを使えるようになるまで）
- 外部計測アダプター（計測室を使える時期が決まるまで）
- 掴める状態の解除、終わった後の慣性、イベントの時刻・左右の手（使う実例が出るまで）
- MCPサーバー、コード生成器、2D表示グラス向けの別プロファイル

## 完了

- [x] ライセンス（Apache-2.0）と既定ブランチ `main`
- [x] Three-LiveのGLBをWebで掴む確認（実験04）
- [x] Phase 0・1: 調査と設計
- [x] Phase 2: CI（検査・ブラウザ・SceneCoreの3ジョブ）
- [x] Phase 3の段階1〜3: 既存OSS・Web・SceneCore・ネイティブ別の比較
