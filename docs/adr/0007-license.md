# 0007 ライセンスとSDKの扱い

- 状態: **Accepted**（2026-12-24、本人の回答による）
- 日付: 2026-12-24

## 決定
- 自作コードは**Apache-2.0**。貢献者からの特許許諾が明文になる。貢献はDCOで受け、CLAは置かない。
- Apple・Meta・ViconのSDK、ヘッダ、サンプルの写しをリポジトリに置かない。利用者が公式経路で取得する。
- MetaのSDK契約は、SDKをOSSライセンスの条件に服させる利用・再配布を禁じる（[02](../research/02-openxr-quest.md)）。Questは標準のOpenXR loaderを第一候補とし、Meta SDKに依存するものは別パッケージに分ける。
- CIで依存ライセンスと、`*.aar` / `*.xcframework` の混入を検査する。

## 比較
MITは短く、Hono・WebSpatial・Viroと揃うが、特許許諾の明文がない。普及と簡潔さを優先するならMITも妥当。

## 現状
`LICENSE` を設置した。SDKの条文の解釈は法的助言ではなく、配布前に再確認する。
