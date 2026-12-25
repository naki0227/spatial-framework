# Todo

更新: 2026-12-25（JST）

## 本人の判断待ち

- [ ] ADR 0004・0005の確認（試作では採用済み）
- [ ] three-liveへの報告・貢献をするか。貢献にはGoogleのCLAへの署名が要る

## 次にやること

- [ ] ADR 0002の項目3: visionOSのJSホストを決める（Macが要る）
- [ ] Three-LiveのGLBがSceneCoreの実物で読めるか（エミュレータ）。箱以外の物体の色を変える手段
- [ ] SceneCore: 利用者が原点を動かした後も、床に合わせ直す（今は開いた時だけ。実験09）
- [ ] 箱のアプリ: ホームから戻った後、箱を掴めない回があった（エミュレータで1回。原因は未調査）
- [ ] SceneCore: OSの起動直後は床が見つからず、従来の高さになることがある（実験09）
- [ ] エミュレータで、視線での操作

## 要確認（実機・エミュレータ）

- [ ] SceneCore: `MovableComponent` と `InteractableComponent` を同じ物体に付けたときの動作。取消を拾えるか
- [ ] SceneCore: 両手の拡縮。2つの手の入力が同じ物体に届くか、視線とピンチで片手と両手が切り替わる間隔（今は200 msまで待つ）
- [ ] SceneCore: 実機で床が見つかるまでの時間。移動イベントの頻度
- [ ] visionOSのSafariで、つまむ入力から掴めるか
- [ ] visionOS: `ManipulationComponent` の許可要否と、追跡を失ったときの終了理由
- [ ] 操作感・追従・性能・メモリ
- [ ] SceneCore: 実機の背景での箱の明るさ。エミュレータでは側面が黒くなる

- [ ] Vicon: `vicon_dssdk` の戻り値の形、軸と向き、遅れ。グラスに付けたマーカーの向き
- [ ] 2Dグラス: Meta Ray-Ban Displayの実機での選択・文字の大きさ・読み上げ。開発者登録と本人確認が要る

## その他の確認

- [ ] fork版React Nativeの継続性
- [ ] Meta SDKへの任意依存の可否（条文の専門家確認）
- [ ] 名前。候補の単独名はnpm・crates.ioですべて使用済み。商標は未調査
- [ ] Gradleの依存の検証（`verification-metadata.xml`）。Maven Centralのミラーを使っているため

## 保留

- visionOSアダプター（Macを使えるようになるまで）
- 掴める状態の解除、終わった後の慣性、イベントの時刻・左右の手（使う実例が出るまで）
- MCPサーバー、コード生成器

## 完了

- [x] SceneCoreの物の高さを、実際の床に合わせる（実験09）
- [x] ADR 0010（ボタンの板）と、ADR 0002のAndroid側（QuickJS）の承認
- [x] エミュレータで、掴んだままホームへ行くと中断になり、元の場所へ戻る（実験05）
- [x] 段階5: エミュレータで、手で物を掴んで運ぶ（実験05）
- [x] 段階4: AndroidのJSホストの比較（実験08。HermesとReact Nativeは大きさだけ）
- [x] 文とボタンの板を、ページ・WebXR・Androidで共通にする（実験07）
- [x] 部屋の模様替えサンプルと、機能を増やした時の比較（実験06）
- [x] Android XRエミュレータでの起動と表示（実験05）
- [x] 外部計測（Vicon）と2Dグラスの口、箱の案内サンプル（合成データのみ）
- [x] 起動できるAndroidアプリ（APKのビルドと模擬環境のテストまで）
- [x] SceneCoreの両手拡縮（模擬環境のみ）
- [x] ADR 0008: 形はThree-Live、掴みはこちら
- [x] ライセンス（Apache-2.0）と既定ブランチ `main`
- [x] Three-LiveのGLBをWebで掴む確認（実験04）
- [x] Phase 0・1: 調査と設計
- [x] Phase 2: CI（検査・ブラウザ・SceneCoreの3ジョブ）
- [x] Phase 3の段階1〜3: 既存OSS・Web・SceneCore・ネイティブ別の比較
