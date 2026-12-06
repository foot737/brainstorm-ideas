/**
 * データの読み込みと、ヒントの選び方。
 * ローカル版（mcp-server/src/brainstorm_ideas_mcp/core.py）と同じロジックを TypeScript に移したもの。
 */

export const DEFAULT_DATA_URL =
	"https://raw.githubusercontent.com/foot737/brainstorm-ideas/main/data/brainstorm_ideas.json";
export const ATTRIBUTION =
	"ながさきキャンバス ブレストアイデア・オープンデータセット（CC0）https://github.com/foot737/brainstorm-ideas";
const CACHE_SECONDS = 3600;

export interface Idea {
	theme: string;
	theme_category: string;
	idea: string;
	origin?: string;
	license?: string;
}

export interface SlimIdea {
	idea: string;
	theme: string;
	theme_category: string;
}

// ---------------------------------------------------------------- 日本語の照合

// テーマ文言にほぼ必ず含まれるため、類似度の計算から外す語
const STOP = ["アイデア", "盛り上げ", "もっと", "どうしたら"];
// ひらがな（助詞・送り仮名）と記号で区切り、漢字・カタカナ・英数字のかたまりだけを使う
const SPLIT = /[぀-ゟ\s、。・：:！!？?「」『』（）()〜~／/"“”'→\-—＝=＆&×,.]+/u;

export function grams(text: string): Map<string, number> {
	let t = text.toLowerCase();
	for (const w of STOP) t = t.split(w).join(" ");
	const out = new Map<string, number>();
	const add = (g: string) => out.set(g, (out.get(g) ?? 0) + 1);
	for (const chunk of t.split(SPLIT)) {
		if (!chunk) continue;
		const chars = Array.from(chunk);
		if (chars.length === 1) add(chars[0]); // 「坂」「街」など1文字の漢字
		for (let i = 0; i < chars.length - 1; i++) add(chars[i] + chars[i + 1]);
	}
	return out;
}

// ---------------------------------------------------------------- データの読み込みとキャッシュ

interface Prepared {
	ideas: Idea[];
	ideaGrams: Map<string, number>[];
	themeGrams: Map<string, number>[];
	idf: Map<string, number>;
	n: number;
}

let cache: { prepared: Prepared; loadedAt: number; source: string } | null = null;

function prepare(ideas: Idea[]): Prepared {
	const ideaGrams = ideas.map((i) => grams(i.idea));
	const themeGrams = ideas.map((i) => grams(i.theme));
	const df = new Map<string, number>();
	ideas.forEach((_, k) => {
		const seen = new Set([...ideaGrams[k].keys(), ...themeGrams[k].keys()]);
		for (const g of seen) df.set(g, (df.get(g) ?? 0) + 1);
	});
	const n = ideas.length;
	const idf = new Map<string, number>();
	for (const [g, d] of df) idf.set(g, Math.log((n + 1) / (d + 1)) + 0.1);
	return { ideas, ideaGrams, themeGrams, idf, n };
}

function isIdeaArray(data: unknown): data is Idea[] {
	return (
		Array.isArray(data) &&
		data.every(
			(i) => i && typeof i === "object" && typeof i.theme === "string" && typeof i.idea === "string",
		)
	);
}

/** データを返す。1時間はキャッシュし、取得に失敗したら前回のデータを使い続ける。 */
export async function getData(source: string): Promise<Prepared> {
	const now = Date.now();
	if (cache && cache.source === source && now - cache.loadedAt < CACHE_SECONDS * 1000) {
		return cache.prepared;
	}
	try {
		const res = await fetch(source, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const data: unknown = await res.json();
		if (!isIdeaArray(data)) {
			throw new Error("データの形式が想定と違います（theme と idea を持つ要素の配列が必要です）");
		}
		cache = { prepared: prepare(data), loadedAt: now, source };
		return cache.prepared;
	} catch (e) {
		if (cache && cache.source === source) return cache.prepared; // 古いデータでも使い続ける
		throw new Error(
			`アイデアのデータを読み込めませんでした（${source}）: ${(e as Error).message}。しばらくしてから再度お試しください。`,
		);
	}
}

// ---------------------------------------------------------------- 採点と選び方

function score(p: Prepared, q: Map<string, number>, k: number): number {
	let s = 0;
	const ig = p.ideaGrams[k];
	const tg = p.themeGrams[k];
	for (const g of q.keys()) {
		const w = p.idf.get(g) ?? Math.log(p.n + 1) + 0.1;
		if (ig.has(g)) s += w;
		else if (tg.has(g)) s += 0.3 * w;
	}
	return s;
}

/** 乱数の種から同じ順番の乱数を作る（mulberry32） */
function makeRng(seed?: number): () => number {
	let a = (seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[arr[i], arr[j]] = [arr[j], arr[i]];
	}
	return arr;
}

const slim = (i: Idea): SlimIdea => ({ idea: i.idea, theme: i.theme, theme_category: i.theme_category ?? "" });

/** 同じテーマに偏らないように上位から選ぶ */
function spread(cands: Idea[], n: number, perTheme: number): Idea[] {
	const out: Idea[] = [];
	const used = new Map<string, number>();
	for (const c of cands) {
		if (out.length >= n) break;
		const u = used.get(c.theme) ?? 0;
		if (u >= perTheme) continue;
		out.push(c);
		used.set(c.theme, u + 1);
	}
	return out;
}

export function pickHints(
	p: Prepared,
	query: string,
	nRelated = 8,
	nRandom = 6,
	nPairs = 3,
	seed?: number,
	perTheme = 3,
) {
	const rng = makeRng(seed);
	const q = grams(query);
	const scored = p.ideas
		.map((_, k) => ({ s: q.size ? score(p, q, k) : 0, r: rng(), k }))
		.sort((a, b) => b.s - a.s || a.r - b.r);

	const hits = scored.filter((x) => x.s > 0).map((x) => p.ideas[x.k]);
	const related = spread(hits, nRelated, perTheme);
	const used = new Set<Idea>(related);

	let far = scored.filter((x) => x.s === 0 && !used.has(p.ideas[x.k])).map((x) => p.ideas[x.k]);
	if (far.length < nRandom) far = scored.map((x) => p.ideas[x.k]).filter((i) => !used.has(i));
	shuffle(far, rng);
	let rand = spread(far, nRandom, 1);
	if (rand.length === 0) rand = far.slice(0, nRandom);
	for (const i of rand) used.add(i);

	const byTheme = new Map<string, Idea[]>();
	for (const i of p.ideas) {
		if (used.has(i)) continue;
		const list = byTheme.get(i.theme) ?? [];
		list.push(i);
		byTheme.set(i.theme, list);
	}
	const themes = [...byTheme.keys()];
	const pairs: SlimIdea[][] = [];
	for (let n = 0; n < nPairs && themes.length >= 2; n++) {
		const t1 = Math.floor(rng() * themes.length);
		let t2 = Math.floor(rng() * (themes.length - 1));
		if (t2 >= t1) t2++;
		const pick = (t: string) => {
			const list = byTheme.get(t)!;
			return slim(list[Math.floor(rng() * list.length)]);
		};
		pairs.push([pick(themes[t1]), pick(themes[t2])]);
	}

	return { related: related.map(slim), random: rand.map(slim), pairs };
}

export function search(
	p: Prepared,
	keyword = "",
	themeCategory?: string,
	theme?: string,
	limit = 20,
) {
	let pool = p.ideas.map((_, k) => k);
	if (themeCategory) pool = pool.filter((k) => (p.ideas[k].theme_category ?? "").includes(themeCategory));
	if (theme) pool = pool.filter((k) => p.ideas[k].theme.includes(theme));
	const kw = keyword.trim();
	if (kw) {
		const q = grams(kw);
		pool = pool
			.map((k) => ({ k, s: score(p, q, k) + (p.ideas[k].idea.includes(kw) ? 100 : 0) }))
			.filter((x) => x.s > 0)
			.sort((a, b) => b.s - a.s)
			.map((x) => x.k);
	}
	return { total: pool.length, ideas: pool.slice(0, limit).map((k) => slim(p.ideas[k])) };
}

export function listThemes(p: Prepared) {
	const counts = new Map<string, { theme: string; theme_category: string; count: number }>();
	for (const i of p.ideas) {
		const key = `${i.theme}\u0000${i.theme_category}`;
		const c = counts.get(key) ?? { theme: i.theme, theme_category: i.theme_category ?? "", count: 0 };
		c.count++;
		counts.set(key, c);
	}
	return [...counts.values()];
}
