# 作業報告: visionOS対応と、Android XRで何も映らない不具合

作成日時: 2026年12月26日 04時18分50秒 JST

## 目的
本人の委任（おすすめ案でのADR承認、検査が通れば確認なしでのマージ）を受けて、実装を進める。

## 変更
| 内容 | 理由 |
|---|---|
| ADR 0004・0005を承認済みにし、対応表を記録から作る（#12） | 実機の記録がないのに「実機で確認済み」と書けないようにする |
| 契約の見張り（`packages/conformance`） | アダプターが約束を破ると、動かしている最中に知らせる。ブラウザの全試験に付けた |
| SceneCore: 広い空間に入ったことを確かめ、入れなければホームへ戻して入り直す | OSが「3Dを出せる」と答えながら、何も映らないことがある |
| SceneCore: 数でない座標（NaN）を捨てる | そのまま使うと、置いた物の位置も数でなくなる |
| visionOSのアダプターと、サンプル2つ | 同じTypeScriptがvisionOSでも動く。JSはOS同梱のJavaScriptCoreで動かす（ADR 0002、本人の委任による） |
| visionOSで、GLBをビルド時にUSDZへ変換する | RealityKitはGLBを読めない。画像つきのGLBは、模様を黙って落とさずに止める |
| visionOSの試験、起動、画面に物が映ったかの確認をCIに追加 | 記録だけでは「映っていない」を見つけられない |
| Googleへの[報告文](google-issue-full-space.md) | OS側の不具合。送るのは本人 |
| 依存の照合の続き | 640件のうち600件が配布元と一致 |

経過は [実験09](../experiments/09-floor-height.md)（Android XR）、[実験10](../experiments/10-visionos-simulator.md)（visionOS）。

## 確認
| 対象 | 結果 |
|---|---|
| visionOS（GitHubのMac、シミュレーター） | アダプターの試験10件、アプリ2つの起動と立体の表示、窓のボタンの試験: 成功 |
| Android XR（エミュレータ） | 直した版を292回起動し、291回で部屋が動き出した |
| Androidの `testDebugUnitTest lintRelease assembleRelease` | 成功 |
| `npm test` | 160件成功、2件は対象外 |
| ブラウザの試験（`npm run e2e`） | 16件成功 |
| `npm run lint`、`npm run check:repo` | 成功 |

## 未確認・残る問題
- 実機はどれも未確認。
- visionOSの面の制約・拡縮・取消は、試験がOSの知らせを作って動かしただけ。箱をつまんで運ぶ操作は、この報告の後、シミュレーターでマウスを使って確かめた（12月26日 08時44分、[実験10](../experiments/10-visionos-simulator.md)）。本物の手や視線では試していない。
- Android XRで、入り直す途中に焦点を失い、部屋が開かなかった回が292回中1回あった。
- Android XRのエミュレータでは、床に合わない回が残る。多くは、部屋の面が1枚も届かない回。実機でも起きるかは未確認。
- 「後から床に合わせ直す」処理は、一度も働かなかったので採らなかった。

## この報告の後に直したこと
- ホームへ戻ると立体の場面だけが閉じ、残った窓のボタンが何もしなくなっていた。閉じたら「部屋を開く」を出し、同じ配置で開き直せるようにした。場面を開けなかった時も、理由を出してやり直せる。Web版には元から備えがあり、visionOSとAndroidが使う入口（`examples/room-layout/src/native.ts`）にだけなかった。

## 次に読むもの
`docs/todo.md`。visionOSは `adapters/realitykit/` と `scripts/visionos-simulator.sh` から読む。
