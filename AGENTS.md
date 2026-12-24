# AGENTS.md

AIエージェントと開発者向けの作業規則。

## 現在の段階

調査・設計のみ。ADRはすべて `Proposed`。**本人が承認するまで、フレームワークの実装を始めない。** 承認後も、機能実装より先にCIを整え、CIと機能のコミットを分ける。

## 最初に読むもの

1. `docs/todo.md` — 今の状態
2. `docs/design/architecture.md` — 設計案と判断待ちの項目
3. `docs/adr/` — 判断の理由
4. `docs/research/` — 根拠。各文書の冒頭にある訂正の注記を優先する

## 守ること

- **検証段階を偽らない。** `documented / simulated / emulated / device-verified` を使い分ける。機種・OS版・日付の記録がないものを「対応」と書かない。
- 外部の事実には出典・版・確認日を付ける。SDKの挙動は記憶で書かず、一次資料で確かめる。
- Coreは依存ゼロ。DOM、React Native、JSエンジン、描画APIを持ち込まない。
- OSの差を黙って隠さない。満たせなかった要求は診断として返す。
- 共通契約から漏れた差異は、回避コードで埋める前に記録する。

## 公開リポジトリとしての注意

- 秘密情報、個人情報、Private Vaultの内容を書かない。
- Apple・Meta・ViconなどのSDK、ヘッダ、サンプルの写しを入れない。

## 文書

- ADRは `docs/adr/NNNN-<名前>.md`。状態は `Proposed / Accepted / Superseded`。`Accepted` にできるのは本人だけ。
- 作業報告は `docs/reports/`、残作業は `docs/todo.md`。別の管理台帳を増やさない。

## コマンド

ビルド・テストはまだない。CI整備時にここへ追記する。
