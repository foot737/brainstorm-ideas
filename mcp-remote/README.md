# MCPサーバー：ながさきブレスト・アイデア

人間がブレストで出したアイデア（[ブレストアイデア・オープンデータセット](../data/)、CC0）を、AIから**ツールとして直接呼び出せる**MCPサーバーです。

インターネット上（Cloudflare Workers）で動いているので、**URLを登録するだけ**で使えます。インストールは不要です。

```
https://mcp-remote.foot737.workers.dev/mcp
```

## できること

| 種類 | 名前 | 役割 |
|---|---|---|
| ツール | `get_brainstorm_hints` | テーマを渡すと、発想のヒントを3種類返す（メイン）。<br>乗っかり用（テーマに近いアイデア）・偶然の出会い用（無関係なアイデア）・掛け合わせ用（別テーマのアイデア2つの組）。<br>ブレストの進め方も一緒に返すので、どのAIから呼んでも同じ流れになります |
| ツール | `search_ideas` | キーワード・カテゴリ・テーマ名でアイデアを探す |
| ツール | `list_themes` | 収録テーマとカテゴリ、件数の一覧 |
| プロンプト | `brainstorm` | テーマを渡すと、このデータを使ったブレストを始める |

## 使い方

### Claude

Claudeの設定の「コネクタ」から、カスタムコネクタとして上のURLを追加します。認証の設定は不要です。追加したら、「商店街を盛り上げるアイデアをブレストして」などと頼んでみてください。

### Claude Code

```bash
claude mcp add --transport http brainstorm-ideas https://mcp-remote.foot737.workers.dev/mcp
```

### そのほかのアプリ

リモートのMCPサーバー（Streamable HTTP）に対応したアプリなら、上のURLを登録すれば使えます。

## しくみ

- Cloudflare Workers 上で、ステートレスなMCPサーバーとして動いています（[Agents SDK](https://developers.cloudflare.com/agents/) の `createMcpHandler` を使用）。
- データは、このリポジトリの `data/brainstorm_ideas.json` をURLから読み込み、1時間キャッシュします。データを更新すると、1時間以内に反映されます。
- 読み取り専用です。データの追加・変更はできません（アイデアの投稿は [投稿ガイド](../contribute/README.md) から）。

## プライバシー

入力されたテーマやキーワードは、記録しません（ログにも出力しません）。外部への通信は、公開データのJSONを取得するときだけです。

## 開発者向け

```bash
npm install
npm start                      # http://localhost:8788/mcp で起動
node test/smoke.mjs            # すべてのツールとプロンプトを呼び出して確認（別のターミナルで）
npx wrangler deploy            # Cloudflare にデプロイ
node test/smoke.mjs https://mcp-remote.foot737.workers.dev/mcp   # デプロイ後の確認
```

| ファイル | 内容 |
|---|---|
| `src/index.ts` | MCPサーバー本体（ツール・プロンプトの定義） |
| `src/core.ts` | データの読み込みとキャッシュ、ヒントの選び方 |
| `test/smoke.mjs` | 動作確認用のスクリプト |

テスト用に別のデータを使う場合は、`npm start -- --var DATA_URL:〈JSONのURL〉` で読み込み先を変えられます。

## ライセンス

[CC0 1.0](../LICENSE)
