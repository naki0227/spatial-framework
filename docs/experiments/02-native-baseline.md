# 実験02: ネイティブ別の基準実装（three.js + WebXR / SceneCore）

日付: 2026-12-24。検証段階: **simulated**（ヘッドレスChromium + IWER、SceneCoreの公式フェイク）。実機・エミュレータでは動かしていない。
目的は、共通フレームワーク版と比べる基準を作ること。フレームワークのコードは使っていない。書いたのはAIで、フレームワーク版とそのアダプターを先に読んでいる。独立に書かれた基準ではない。

## 実装の要点

| | native-web | native-scenecore |
|---|---|---|
| 構成 | three.js 0.188.0。`index.html` と `src/main.ts` | SceneCore 1.0.1。Activity 1つとmanifest。版とGradle設定は `adapters/scenecore` に合わせた |
| 移動 | ページは `DragControls`、没入は `XRButton` とコントローラーへの `attach` | OS標準の `MovableComponent.createSystemMovable` |
| 回転 | ページは右ドラッグ、没入は手首 | できない（標準の移動に含まれない） |
| 中断 | `pointercancel`、`select` のない `selectend`、入力の切断、追跡喪失、セッション終了 | `onPause`、生の入力の `CANCEL` |
| 素材 | コードで作る | `.glb` 3個（`tools/make-assets.mjs` で生成） |

寸法・色・判定・中断時に元へ戻す挙動は `examples/box-carry` に揃えた。違いは3つある。没入で手元の光線を表示する。XRの開始に失敗してもページには理由を出さない（`XRButton` のまま）。SceneCore版はmanifestで最初からFull Spaceを開く。

## 行数

コメントだけの行と空行を除く。手段は `comparisons/native-web/tools/variants.mjs`（自作。計画にある `scc` ではないので、他の実装と並べるときは同じ道具で数え直す）。テスト、素材と生成スクリプト、lockとwrapper本体は含めない。

| | アプリ | 設定 |
|---|---|---|
| native-web | 147（`main.ts` 129、`index.html` 18） | 38 |
| native-scenecore | 142（Kotlin 127、manifest 15） | 71 |
| 合計 | **289** | 109 |

## 変更課題

元の実装への差分を `changes/C1.patch` 〜 `C3.patch` に置いた。それぞれ独立に当てる。箇所数は、行数と同じ除き方をしたあとの `diff -U0` のまとまりの数。

| 課題 | Web | SceneCore | 合計 | 直した環境 |
|---|---|---|---|---|
| C1 回転禁止 | +4 −1、1ファイル、4箇所 | **±0** | 5行、1ファイル、4箇所 | Webのみ |
| C2 机の面だけ | +19 −2、1ファイル、5箇所 | +11 −2、1ファイル、2箇所 | 34行、2ファイル、7箇所 | 両方 |
| C3 両手で拡縮 | +29 −1、1ファイル、11箇所 | +42 −6、1ファイル、8箇所 | 78行、2ファイル、19箇所 | 両方 |

- Webは1つのファイルの中で、**ページ用と没入用の両方**を直す必要があった（3課題とも）。実質の対象は、ページ・没入・SceneCoreの3つになる。
- C1のSceneCoreが0なのは、標準の移動が回転を変えないため。公開文書の「translate」と、1.0.1の実装の読解による。**空のpatchで表した**。将来の版でも保証したいなら、更新のたびに回転を戻す処理が要る。
- C2は傾きも禁止した。机の端では止めない（フレームワーク版と同じ）。
- C3のページは、マウスに両手がないのでホイールで代わりにした。複数の指には対応していない。

### SceneCoreの両手拡縮でできたこと、できないこと

SceneCoreに両手で拡縮する標準部品はない。`ResizableComponent` は大きさを変える飾りを出す別の操作である。`InteractableComponent` の `InputEvent`（左右の区別、光線、当たった点）から自前で書いた。

- できた（フェイクで確認）: 2つの手の距離の比で拡縮し、取り消しで大きさも戻す。
- しない: 拡縮中の移動。標準の移動は手を区別せず両手の入力が混ざると読めるため、2つ目の手が来たら外している。片手を離すと掴み全体が終わり、続けて運ぶには掴み直す。Web版は拡縮しながら運べる。
- 分からない: 視線とピンチの入力。文書では光線の始点が両手とも目の位置になるため、開始時の距離がほぼ0になりうる。下限（2 cm）を置いたが、倍率が飛ぶ恐れがある。片手から両手へ移るときに `CANCEL` が来れば、箱はいったん元へ戻る。

## 開発者が知る必要があった固有の罠

**Web（three.js / WebXR）**

1. `selectend` は取り消しでも届く。正常に離したかは、先に `select` が来たかで見分ける。
2. 追跡が切れるとthree.jsがコントローラーを隠すので、`attach` した箱も消える。
3. XRの終了後、カメラの位置と向きは頭の位置のまま残る。three.jsが戻すのは画角だけ。
4. 箱の内側から出た光線は、箱に当たらない。手を箱に入れて掴む場合は別の判定が要る。
5. 選択と同時に現れる入力では、行列を更新してから判定しないと古い位置で判定する。
6. `DragControls` は `pointercancel` を扱わず、`pointerleave` で離した扱いにする。捕捉と中断を自分で足す。
7. `DragControls` は画面に平行な面で動かす。机の面に沿わせるには、掴んだ点を通る面で計算し直す。最初は机の高さで計算し、箱がずれて `dropped` になった。
8. `DragControls` は指を区別しない。2本目の指でも箱が動く（直していない）。

**SceneCore（★は公開ソースの読解。実機では未確認）**

1. pause・破棄・部品の取り外しでは、掴みの終了が届かない。
2. ★ glTFの移動では入力の `CANCEL` が捨てられる。生の入力を併用しないと掴んだまま残る。
3. 中断した部品には「移動中」の状態が残るため、作り直す（★）。
4. ★ 2つ目の手で掴むと、開始がもう一度届く。
5. `scaleInZ` は既定で有効で、奥行きにより大きさが変わる（★ glTFでは効かない）。
6. ActivitySpaceの原点は床ではない。床からの高さで置くには、仮の原点が要る。
7. 材質の色はリニアで渡す。`KhronosPbrMaterial` の金属度は既定で1。
8. 3Dの表示にはFull Spaceが要る。manifestで指定するか、フォーカスを得てから要求する。
9. `Session.create(activity)` は非推奨の版に解決される。`lifecycleOwner` を明示する。

## 確認の手順と結果

```bash
cd comparisons/native-web && npm ci
npm run typecheck && npm run build
npm run variants            # patchを当てて variants/ に展開し、行数を出す（ずれたら失敗する）
npm test                    # 展開した4つを動かす。CHROMIUM_PATH で実行ファイルを指定できる

cd ../native-scenecore      # JDK 21、Android SDK 36、ANDROID_HOME が必要
node ../native-web/tools/variants.mjs .
./gradlew -p variants/C2 assembleDebug testDebugUnitTest   # base / C2 / C3
```

- Web: 4つとも型検査・ビルド・動作確認が通った。ページと没入の両方で `held → placed`、外で離して `dropped`、中断で元の位置へ戻ること、XR終了後にページで再び掴めること、C1〜C3それぞれの効果を見た。没入の追跡喪失は、コントローラーの切断で試した。
- SceneCore: base・C2・C3でAPKのビルドとテストが通った（4件 / 5件 / 6件）。C1はbaseと同じなので実行していない。

## 未確認

- 実機とエミュレータでの表示、操作感、性能。Full Spaceで開くこと、仮の原点が適切な高さになること。
- SceneCoreで `MovableComponent` と `InteractableComponent` を同じ箱に付けたときの実際の動作。フェイクは2つを別々に扱う。
- `.glb` が実機で読めること（フェイクはファイルがなくても成功する）。1つはthree.jsで読み、面の向きを確かめた。
- `./gradlew` でのビルド（上の結果は、同じ版のGradleを直接使った）。手の入力とvisionOSのSafari、ARの表示。
