// MCPクライアントとしてサーバーに接続し、すべてのツールとプロンプトを呼び出して確認する。
// 使い方：node test/smoke.mjs [MCPのURL]   （既定：http://127.0.0.1:8787/mcp）
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const url = new URL(process.argv[2] ?? "http://127.0.0.1:8787/mcp");
const assert = (cond, msg) => {
	if (!cond) throw new Error("NG: " + msg);
};
const data = (r) => r.structuredContent ?? JSON.parse(r.content[0].text);

const client = new Client({ name: "smoke-test", version: "0.0.0" });
await client.connect(new StreamableHTTPClientTransport(url));

const tools = (await client.listTools()).tools.map((t) => t.name).sort();
console.log("tools:", tools.join(", "));
assert(JSON.stringify(tools) === JSON.stringify(["get_brainstorm_hints", "list_themes", "search_ideas"]), "ツール一覧");

let r = data(await client.callTool({ name: "list_themes", arguments: {} }));
console.log("list_themes:", r.total_ideas, "ideas /", r.themes.length, "themes");
assert(r.total_ideas >= 450 && r.themes.length >= 12, "テーマ数");

r = data(
	await client.callTool({
		name: "get_brainstorm_hints",
		arguments: { theme: "商店街を盛り上げたい", keywords: ["商店", "店", "街", "にぎわい"], seed: 7 },
	}),
);
console.log(`hints: ${r.related.length} related / ${r.random.length} random / ${r.pairs.length} pairs`);
for (const x of r.related.slice(0, 3)) console.log("  related:", x.idea.slice(0, 50), "|", x.theme.slice(0, 15));
assert(r.related.length > 0 && r.random.length === 6 && r.pairs.length === 3, "ヒントの件数");
assert(r.instructions.includes("否定しない") && r.attribution.includes("CC0"), "instructions と出典");

const same = data(
	await client.callTool({
		name: "get_brainstorm_hints",
		arguments: { theme: "商店街を盛り上げたい", keywords: ["商店", "店", "街", "にぎわい"], seed: 7 },
	}),
);
assert(JSON.stringify(same.random) === JSON.stringify(r.random), "同じ seed なら同じ結果");
const other = data(await client.callTool({ name: "get_brainstorm_hints", arguments: { theme: "商店街を盛り上げたい", seed: 8 } }));
assert(JSON.stringify(other.random) !== JSON.stringify(r.random), "seed を変えると結果が変わる");

r = data(await client.callTool({ name: "get_brainstorm_hints", arguments: { theme: "zzzz" } }));
assert(r.related.length === 0 && r.note, "関連なしのときの note");

r = data(await client.callTool({ name: "search_ideas", arguments: { keyword: "会議", limit: 5 } }));
console.log("search 会議:", r.total, "件 →", r.ideas.slice(0, 3).map((i) => i.idea).join(" / "));
assert(r.total >= 3, "キーワード検索");

r = data(await client.callTool({ name: "search_ideas", arguments: { theme_category: "道路・交通", limit: 100 } }));
console.log("search 道路・交通:", r.total, "件");
assert(r.total >= 22, "カテゴリ検索");

const bad = await client.callTool({ name: "get_brainstorm_hints", arguments: { theme: "" } });
assert(bad.isError, "空のテーマはエラーになる");

const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
assert(JSON.stringify(prompts) === '["brainstorm"]', "プロンプト一覧");
const p = await client.getPrompt({ name: "brainstorm", arguments: { theme: "防災訓練に若者を呼びたい" } });
console.log("prompt:", p.messages[0].content.text.slice(0, 40), "…");
assert(p.messages[0].content.text.includes("get_brainstorm_hints"), "プロンプトの中身");

await client.close();
console.log("ALL OK");
