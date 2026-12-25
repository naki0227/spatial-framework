# Viconの橋渡し

> 実物の計測機では確かめていない。確認は、公式ソースの約束どおりに答える偽物まで。

```bash
# 計測機につなぐ。vicon_dssdkは、Vicon DataStream SDKに付属のものを先に入れる
python3 adapters/vicon/bridge.py --vicon localhost:801 --subject box --subject glasses --record take1.jsonl

# 記録を流す。SDKも計測機も不要
python3 adapters/vicon/bridge.py --replay take1.jsonl

# 別の端末で。?live を付けると橋渡しの値を使う
npm run dev:guide
```

- グラスに付けた剛体は、**正面が+X、上が+Z**になるように登録する。違うと案内の方向がずれる。
- `--subject` に書いた物体だけを送る。人の名前を付けた対象は書かない。
- 記録は公開リポジトリに入れない。動きから人を推測できることがある。
