# 実験01: 既存OSSだけで Box Carry は足りるか

確認日: 2026-12-24。実機・Mac・Android SDKは使っていない。**visionOS / Quest / Android XR の結果はすべてソースの読み取り（documented）**である。

## 結論

- **3つとも、対象の全環境で base＋変更課題3件を満たすものはなかった。** ただし理由は「描画や移動が共通化できない」ではない。
- **アプリのコード量と変更のしやすさでは、独自に作る理由は出なかった。** アプリは104〜130行、変更課題は0〜11行で、アプリ本体にOS分岐は書いていない。
- 不足は次の3つに集まる。①離したのか中断したのかを区別できない（3つとも）、②OS標準の掴みへの接続（Three-Liveはネイティブ側の移動処理が利用者任せ、Viroは自前描画）、③対象環境の穴（WebSpatialは普通のWebとAndroid XR、ViroはAndroid XRとWebXR）。
- ①の大半と個別の不具合は、既存OSSへの貢献で埋まる見込みがある。計画の中止条件「OS分岐ゼロで満たせる」には当たらないが、「不足が貢献で埋まる」には**一部当たる**。

## 対象

| 技術 | 版 | ソース |
|---|---|---|
| Three-Live | `three-live` 2.0.1（Apache-2.0） | google/three-live `eefabb7` |
| ViroReact | `@reactvision/react-viro` 3.6.0、`viro-web-renderer` 1.5.2（MIT） | 配布物、ReactVision/virocore `1a55c80` |
| WebSpatial | react-sdk / core-sdk / platform-visionos 2.0.0（MIT） | 配布物、main `347d6ab` |

目標領域は「箱の中心が目標点から0.15 m以内」に統一した。

## 要求 × 技術 × 環境

◎ 動かして確認（模擬環境・ブラウザ） / ○ ソース上は満たす / △ 一部 / × 不可 / ? 未確認

| 要求 | Three-Live Web (WebXR AR) | Three-Live visionOS・Android XR | Viro Quest | Viro visionOS | Viro Web（平面） | WebSpatial visionOS | WebSpatial 普通のWeb・Android XR |
|---|---|---|---|---|---|---|---|
| 掴んで運ぶ | ◎ | ×（移動処理をホストに書く） | ○ | ○ ※1 | ◎（ポインター） | ○ ※2 | × |
| 最終位置でplaced / dropped | ◎（自作の合図が要る） | △（判定グラフは共有。合図はホスト） | ○ | ○ | ◎ | ○ ※2 | × |
| 中断を離しと区別 | △（自作31行で◎） | ×（通知の型が無い） | × | × | ×（取り消しがplacedになった） | × | × |
| C1 回転禁止 | △（90度を超えると反転） | △（同じ宣言。ホストが毎回呼ぶ） | ○（元から回らない） | ○（同左） | ◎（同左） | ○（元から回らない） | × |
| C2 机の面だけ | ◎ | △（同上） | ○ | ○ | ◎ | ○ ※2 | × |
| C3 両手で拡縮 | △（倍率は◎、位置が飛ぶ） | ×（ホストに書く） | × | × | ◎（2本指） | ○ ※2 | × |
| 固有: 視線ホバー・持ち替え | 対象外 | △（ホバー部品は付く。持ち替えはホスト） | 対象外 | × | 対象外 | △（OSの視線＋ピンチ。持ち替えの扱いは?） | × |

- ※1 公式は visionOS を対応としつつ、同梱の試験例の説明には「入力は失敗する見込み」という記述が残る。橋渡しコードは存在するため、どちらが正しいかは実機待ち。
- ※2 visionOSシェルの代わりにJSBの模擬を差し込み、「イベントが届いた後」の処理は動かして確認した（simulated）。イベントが本当に届くかは未確認。
- visionOSのSafariでThree-Liveを使う場合、選択をgamepadのボタンか手の関節距離で判定し、WebXRの `select` を掴みに使わない。ボタンも関節も出ない入力では掴めない可能性がある（?）。

## 行数とOS分岐

`cloc` 2.12（npm版 2.12.0-cloc）の code 行。空行・コメントは除く。変更は `diff` の追加/削除行。

| | アプリ本体(base) | 入口・配線 | 合計 | OS別ファイル | C1 | C2 | C3 |
|---|---|---|---|---|---|---|---|
| Three-Live | 60 | 39＋中断の補い31 | 130（Webのみ） | Web用の配線。**visionOS / Android XRのホストは未作成で、この行数に含まない** | +1/-1 | +1/-1 | +1/-1 |
| ViroReact | 81 | 25＋Web用20 | 126 | 入口がWebと端末で別。端末側も根がAR用とヘッドセット用の2つ | 0 | +2/-1 | +8 |
| WebSpatial | 86 | 18 | 104 | なし（能力の確認が1か所） | 0 | +1/-1 | +11 |

アプリ本体の中のOS分岐は3つとも0。変更行が少なくても満たせたとは限らない（上の表と併せて読む）。

## 漏れの一覧

### Three-Live

1. **掴み・離しの標準イベントが無い。** Webは `xr-select-start/end` を受けて、掴み中の物体を調べて自分で合図を送る。使った `traitSystem` は公開の型で確かめられない（7）。
2. **入力源の消失を通知しない（Web、emulated）。** 運搬中に消しても `held` のまま。戻った時の離しが普通の終了になり `placed` になった。非表示も同じ。`xr-input.ts` は存在する入力源だけを走査し、姿勢が無ければ飛ばす。
3. **ネイティブの掴みは印だけ。** visionOSは `InputTargetComponent` とホバー部品までで、`ManipulationComponent` もドラッグ処理もソースに無い（`XRLiveRealityKit.swift` 364行付近）。Android XRは `SceneCoreComponentApplier.onAttachMovable` が空の既定実装で、実装は試験用だけ。`requestGrab/endGrab` は「掴み中」の印を付け外しするだけで、`XRLiveRuntimeSessionDelegate` に掴み・離し・中断の通知は無い。
4. **ARで場面の置き場所を掴みの計算に入れていない（emulated＋ソース）。** 当たり判定は `modelRootMatrix` を使うが、`xr-traits.ts` の `startGrab` / `update` は使わない。手を30度回すと箱が約0.44 m振れ、両手で掴むと奥へ約0.9 m飛んだ。不具合と思われ、報告・修正の候補。**2026-12-27追記:** 2.0.1で再確認した。置いた場面が90度回っていると、手を右へ動かしても箱は奥へ動く。実際の位置は、`modelRootMatrix` を使わない計算と一致した（[報告文](../reports/three-live-issues.md)）。
5. 掴み中の回転禁止が無い。`snapTo.angleDeg: 180` で代用したが、100度で裏返った。物理の `lockRotation` は掴みとは別。
6. 追従に平滑化があり、素早く運んですぐ離すと手より手前で止まる（0.5 m動かし約30 ms後に離すと0.21 m手前。模擬環境の瞬間移動による極端な例）。
7. 配布物の型定義が同梱されていない `./three-live/src/…` を参照し、`skipLibCheck` 無しでは解決エラーが62件。有効時は多くの型が `any` になる。
8. 判定に使った `KHR_interactivity` のグラフはGLBに入るが、USDZには文字列検索で見つからなかった。

### ViroReact

1. **手の見失いが離しと同じ `CLICK_UP` で届く。** Questは `VROInputControllerOpenXR.cpp` 354〜405行・763〜767行で離しを合成する。visionOSの橋渡しも同じ。Web版は `pointercancel` が `placed` になることを実行して確認した。
2. **両手の拡縮がヘッドセットに届かない。** `onPinch` を呼ぶのはスマートフォンARとWebの入力だけ。片手で運んでいる物をもう一方の手で掴むこともできない。
3. ドラッグは開始時の向きを保つ（`VROInputControllerBase.cpp` 458行付近）。C1には有利だが、手首で向きを変える自然な持ち方は表せない。
4. visionOSは没入空間に自前で描き、手の追跡の光線＋ピンチで入力する。OSの視線ホバーや標準の掴みは使えず、手の追跡の許可が要る。
5. `onDrag` の通知は1 cm刻み。Web用の指定は公開の型に無く、型を外す必要があった。
6. 既定で利用状況を開発元へ送る（説明書に記載、停止可）。比較コードでは止めた。

### WebSpatial

1. **終了イベントに最終位置も取り消しの理由も無い。** シェルはSwiftUIの `onChanged` / `onEnded` だけを送る。終了が来なければアプリは `held` のまま（simulated）。取り消し時にOSがどう振る舞うかは未確認。
2. **普通のブラウザでは何も出ない。** `supports()` は必要な4項目すべてfalse（Chromeで確認）。Questのブラウザ・Android XRのChromeにも経路が無い。対象はvisionOSとPICO。
3. 2.0.0の移動量はポイント・Y下向きで、アプリが換算する。未公開の変更（`drag-translation-parent-local`）でメートル・親基準に変わる予定で、**いまの換算は更新時に壊れる**。
4. 公開の型では `BoxEntity` に操作イベントを付けられず、親で受けてidで見分ける。
5. 移動は毎回Reactとブリッジを通る。遅延は未計測。

## 独自に作る価値

**残らない点**: 箱を描いて運ぶこと、アプリの行数の削減、変更課題の行数、宣言的な場面記述、Reactでの記述、能力の問い合わせ（WebSpatialに実例）、1つの場面からのGLB / USDZ生成。

**残りうる点**

| 候補 | 貢献で埋まるか |
|---|---|
| 終了理由（離した / 失った / 中断）と最終位置を必ず返す契約 | 各OSSに個別には足せる。3つに共通の契約は今は無い |
| OS標準の掴み（`ManipulationComponent` / `MovableComponent`）への接続と所有権の扱い | Three-Liveの空の接続口を実装する形なら貢献になりうる。最初に比べるべき代案 |
| 満たせない要求を実行時に診断する | 部分的。C1の反転やC3の未配送は、どれも黙って起きる |
| visionOS・Android XR・Webを同じ契約で覆う範囲 | 3つとも穴がある。最も近いのはThree-Live |

推奨: 独自版の価値は「中断を含む操作の契約」と「OS標準の掴みへの接続」に絞って検証する。並行してThree-Liveへの報告（漏れ2・4）と接続口の実装を、転換先として見積もる。

## 再現手順

Node 22、Chrome 159（場所が違う場合は環境変数 `CHROME`）。

```
cd comparisons/three-live && npm ci --ignore-scripts && npm run typecheck && npm run validate && npm run emulate
cd comparisons/viro       && npm ci --ignore-scripts && npm run typecheck && npm run web
cd comparisons/webspatial && npm ci --ignore-scripts && npm run typecheck && npm run browser
```

| 段階 | 実行した結果 |
|---|---|
| 型検査（TypeScript 5.9.3） | 3つとも成功。Three-Liveは漏れ7のため検査の効きが弱い |
| Three-Live公式CLI | `validate` 4場面とも成功、`convert` でGLB / USDZを各4つ生成（端末での表示は未確認） |
| Three-Live Web | Chrome＋IWER 2.10.0のQuest 3模擬、コントローラー入力で12通り（emulated） |
| Viro Web | Chromeでポインターとタッチ9通り。WebXRではない |
| WebSpatial | Chromeで代替表示、JSBの模擬で6通り（simulated） |

## 未検証

- 実機、visionOS / Android XRのシミュレーター、ネイティブのビルドはすべて未実施。Three-Liveのネイティブ側ホストは書いていないので、必要な行数も不明。
- Three-Liveの手の追跡とVRセッション、判定グラフのネイティブ実行、WebSpatialのPICO、性能とメモリ。
- 1アプリ・1回の試作であり、書き手（AI）の習熟差を含む。より良い書き方が見つかれば結果は変わりうる。
