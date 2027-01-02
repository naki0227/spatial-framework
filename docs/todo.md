# Todo

更新: 2027-01-02（JST）

## 本人の判断待ち

- [ ] 広い空間に入れない不具合の、Googleからの返事（[600772913](https://issuetracker.google.com/issues/600772913)）

## 次にやること

- [x] three-liveへ、入れ子の不具合の修正（[#649](https://github.com/google/three-live/pull/649)）とvisionOSの掴み（[#650](https://github.com/google/three-live/pull/650)）を出した。どちらも2027-01-01にマージ。シミュレーターで確認し、実機は未確認
- [x] three-liveの[#631](https://github.com/google/three-live/pull/631)（空間のパネル）は、2027-01-01に本体へマージされた。レビューで見つけた残り2件の直し（[#663](https://github.com/google/three-live/pull/663)）は、2027-01-01に#631の枝へ取り込まれた。[#651](https://github.com/google/three-live/pull/651)と[#654](https://github.com/google/three-live/pull/654)も2027-01-01にマージ
- [x] three-liveへ、`RealityView` の中で `start()` しても毎コマの更新が始まらない不具合の直し（[#655](https://github.com/google/three-live/pull/655)）を出した。2027-01-01にマージ。Macの試験とシミュレーターで確認し、実機は未確認
- [x] three-liveへ、visionOSの頭の位置の部品（[#656](https://github.com/google/three-live/pull/656)）を出した。2027-01-01にマージ。シミュレーターで確認し、頭を動かす試験と実機は未確認
- [x] three-liveへ、visionOSの手の追跡を止めた後に再開できるようにする直し（[#657](https://github.com/google/three-live/pull/657)）を出した。2027-01-01にマージ。動作は実機でしか確かめられない
- [x] [#630](https://github.com/google/three-live/issues/630)で合意したvisionOSの部品を出し終えた。最後の場所の記憶（[#660](https://github.com/google/three-live/pull/660)）は2027-01-01にマージ。シミュレーターは場所の記憶に対応せず、開き直した時に戻るかは実機でしか確かめられない
- [x] three-liveへ、場所の記憶の後片付け（[#698](https://github.com/google/three-live/pull/698)）、Android XRで物を面に置く機能（[#699](https://github.com/google/three-live/pull/699)）、AI向けの説明の直し（[#700](https://github.com/google/three-live/pull/700)）を出した。2027-01-02にマージ。実機は未確認
- [x] three-liveへ、Android XRの両手の拡縮（[#705](https://github.com/google/three-live/pull/705)）、visionOSで物を面に置く機能（[#706](https://github.com/google/three-live/pull/706)）、AI向けの説明書の直し（[#707](https://github.com/google/three-live/pull/707)、[#710](https://github.com/google/three-live/pull/710)）を出した。2027-01-02にマージ。実機は未確認
- [x] three-liveへ、AI向けの説明書の数字の直し（[#711](https://github.com/google/three-live/pull/711)）を出した。2027-01-02にマージ
- [x] three-liveで、実寸の模様替え（`examples/room-makeover`）を作った。模擬環境のほか、iPhoneの実機でカメラで置けた。Androidのスマホとヘッドセットの実機は未確認（[実験11](experiments/11-room-makeover.md)）
- [x] three-liveへ、`<three-live>` のARで床に吸い付けると25 cm沈む不具合の直し（[#712](https://github.com/google/three-live/pull/712)）を出した。2027-01-02にマージ。模擬環境で確認し、実機は未確認
- [ ] 1つのコードのゲーム「ほこりとり60」（`examples/dust-game`、[実験12](experiments/12-dust-game.md)）。Web版が動き、iPhoneアプリはシミュレーターで、Androidアプリはエミュレータで最後まで進んだ。次はTestFlightと実機の確認。Android版を配る前に、使っている部品のライセンスを足す
- [ ] ゲームの結果を持って、three-liveがアプリ丸ごとの「1つのコード」を目指すのかを担当者に聞く
- [ ] three-liveへ、素材が複数ある物を掴むとばらばらになる不具合（[#713](https://github.com/google/three-live/issues/713)）の直し（[#719](https://github.com/google/three-live/pull/719)）を出した。返事待ち
- [ ] three-liveへ、スマホのARで物を1つずつ指で動かす機能を、先にissueで相談する
- [ ] three-liveの実機の確認を待つ（担当者がAndroid XRで、両手の拡縮の感触を見る予定）。違和感があれば直す
- [x] three-liveへ、ヘッドセット専用の対応表（[#658](https://github.com/google/three-live/pull/658)）と、visionOSの面の検出の部品（[#659](https://github.com/google/three-live/pull/659)）を出した。2027-01-01にマージ。面の検出は単体試験だけで、本物の面は実機でしか確かめられない
- [ ] Android XRの面の制約と両手の拡縮
- [ ] デモのページから届く、実機の結果（issue）を `support.json` へ反映する
- [ ] GLBの色を変える手段。必要なアプリが出たら（理由は実験04）
- [ ] SceneCore: 利用者が原点を動かした後も、床に合わせ直す（今は開いた時だけ。実験09）。エミュレータでは原点を動かせず、試せない
- [ ] 箱のアプリ: ホームから戻った後、箱を掴めない回があった（エミュレータで1回。同じ操作を10回くり返しても再現せず、原因は不明）

## 要確認（実機・エミュレータ）

- [ ] ほこりとり60: スマホのブラウザで遊べるか、音の感じ、難しさ。Androidではカメラの中でも遊べるか（実験12）
- [ ] 模様替え: Androidのスマホでカメラで置けるか、大きさが実物どおりか（iPhoneは確認済み）。Androidでは家具を1つずつ指で動かせるか（実験11）
- [ ] SceneCore: 実機でも、`MovableComponent` と一緒に付けた `InteractableComponent` で取消を拾えるか（エミュレータでは拾えた。実験05）
- [ ] SceneCore: 視線で動かすと手より手前で止まる理由。実機でも同じか（実験05）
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
- [ ] Gradleの依存の指紋のうち、未照合の40件を配布元と照合する。今の作業環境は配布元の取得制限が続くので、手元のPCなど別の環境で行う（[作業報告](reports/2026-12-25-dependency-verification.md)）
- [ ] macOS・WindowsでもAndroidをビルドするなら、OS別の部品（`aapt2`）の指紋を足す

## 保留

- 機能が使えるかの変化を、アダプターから知らせる（ADR 0004）。使う実例が出るまで
- 掴める状態の解除、終わった後の慣性、イベントの時刻・左右の手（使う実例が出るまで）
- MCPサーバー、コード生成器

## 完了

- [x] visionOSのアダプター、箱のアプリ、部屋の模様替え、ボタンの板、箱をつまんで運ぶ・広げる・中断する検査（シミュレーター。実験10）。JSはOS同梱のJavaScriptCore（ADR 0002）
- [x] SceneCore: OSの起動直後に、開けたと答えたのに何も映らない不具合（実験09）
- [x] アダプターが約束を守るかを、動かしながら調べる `packages/conformance`
- [x] 対応表を、検証段階と根拠つきで自動で作る（ADR 0004）
- [x] ADR 0004・0005の承認
- [x] Gradleの依存を、記録したSHA-256と照合する
- [x] SceneCoreの物の高さを、実際の床に合わせる（実験09）
- [x] ADR 0010（ボタンの板）と、ADR 0002のAndroid側（QuickJS）の承認
- [x] エミュレータで、掴んだままホームへ行くと中断になり、元の場所へ戻る（実験05）
- [x] 段階5: エミュレータで、手で物を掴んで運ぶ（実験05）
- [x] 段階4: AndroidのJSホストの比較（実験08。HermesとReact Nativeは大きさだけ）
- [x] 文とボタンの板を、ページ・WebXR・Androidで共通にする（実験07）
- [x] 部屋の模様替えサンプルと、機能を増やした時の比較（実験06）
- [x] Android XRエミュレータでの起動と表示（実験05）
- [x] エミュレータで、視線での掴みと、入力だけの取消（実験05）
- [x] 外部計測（Vicon）と2Dグラスの口、箱の案内サンプル（合成データのみ）
- [x] 起動できるAndroidアプリ（APKのビルドと模擬環境のテストまで）
- [x] SceneCoreの両手拡縮（模擬環境のみ）
- [x] ADR 0008: 形はThree-Live、掴みはこちら
- [x] ライセンス（Apache-2.0）と既定ブランチ `main`
- [x] Three-LiveのGLBを、WebとAndroid XRのエミュレータで掴む確認（実験04）
- [x] Phase 0・1: 調査と設計
- [x] Phase 2: CI（検査・ブラウザ・SceneCoreの3ジョブ）
- [x] Phase 3の段階1〜3: 既存OSS・Web・SceneCore・ネイティブ別の比較
