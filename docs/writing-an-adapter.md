# アダプターの書き方

新しいOSや機器に対応させる時に、書く物と確かめ方をまとめる。

## 書くもの
`PlatformAdapter`（[`contract.ts`](../packages/core/src/contract.ts)）を実装する。Coreの変更は要らない。

| 口 | 約束 |
|---|---|
| `capability` | 使えるかを、機種名ではなく実際に調べて答える |
| `grabStrategies` | 提供できる掴み方を、OSの操作感に近い順に並べる。守れない要求は `free` や `locked` で正直に書く |
| `open` | 利用者に見える状態になってから成功にする。開けなければ理由を付けて失敗させる |
| `apply` | 掴まれている間に届いた `place` と `grab` は適用しない |
| イベント | `grab.began` 1回に `grab.finished` を必ず1回返す。OSが知らせない終わりは補う |

KotlinやSwiftで書く場合は、[`adapters/bridge`](../adapters/bridge) を使うと、JSON文字列の往復だけで済む。

## 確かめ方
アダプターを `checked` で包む。約束と違う動きが、診断 `ADAPTER_CONTRACT` として届く。

```ts
import { checked } from "@spatial-framework/conformance";

const world = new World(checked(new MyAdapter()), (d) => console.warn(d.code, d.message));
```

| 見つけるもの | 診断 |
|---|---|
| 守ると宣言した制約（面・軸・回転・拡縮）を外れた | `ADAPTER_CONTRACT` |
| 数でない値、長さが1でない四元数、0以下の大きさ | `ADAPTER_CONTRACT` |
| 掴めない物や、見えていない場面で掴みが始まった | `ADAPTER_CONTRACT` |
| 開始と終了が対になっていない | `ADAPTER_PROTOCOL`（Coreが常に出す） |

**見つけられないもの:** 終わりが最後まで届かないこと、`open` の成功後に何も映っていないこと、操作感、速さ。これらはテストと実機で見る。

サンプルは、ブラウザでもAndroidでもこの見張りを付けて動かしている。

## 記録
できることを `adapters/<名前>/support.json` に、検証段階と根拠を付けて書き、`npm run support` で[対応表](support.md)を作り直す。
