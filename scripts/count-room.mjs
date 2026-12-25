// 実験06の行数を数える。使い方: node scripts/count-room.mjs [コミット...]
// 空行とコメントだけの行を除く。テスト・設定・生成物は対象外。
import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 26 });

const groups = [
  ["共通版 アプリ", /^examples\/room-layout\/src\/(?!main|native).*\.ts$/],
  [
    "共通版 Webの入口",
    /^examples\/room-layout\/(index\.html|src\/main\.ts|src\/browser[^/]*\.ts)$/,
  ],
  [
    "共通版 Androidの入口",
    /^examples\/room-layout\/(src\/native\.ts|android\/src\/main\/.*\.(kt|xml))$/,
  ],
  ["ネイティブWeb 規則", /^comparisons\/native-room-web\/src\/layout\.ts$/],
  ["ネイティブWeb その他", /^comparisons\/native-room-web\/(index\.html|src\/(?!layout).*\.ts)$/],
  ["ネイティブAndroid 規則", /^comparisons\/native-room-scenecore\/src\/main\/.*\/Layout\.kt$/],
  [
    "ネイティブAndroid その他",
    /^comparisons\/native-room-scenecore\/src\/main\/(?!.*\/Layout\.kt).*\.(kt|xml)$/,
  ],
  [
    "共通の裏側",
    /^(packages\/(core|glance)\/src|adapters\/(web|bridge|glance-web)\/src|adapters\/(scenecore|quickjs-host|glance-android)\/src\/main)\/.*\.(ts|kt)$/,
  ],
];

const lines = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\s*\/\*[\s\S]*?\*\/\s*$/gm, "")
    .split("\n")
    .filter((line) => line.trim() && !line.trim().startsWith("//")).length;

const refs = process.argv.slice(2);
if (refs.length === 0) refs.push("HEAD");
for (const ref of refs) {
  const files = git("ls-tree", "-r", "--name-only", ref).trim().split("\n");
  const count = Object.fromEntries(
    groups.map(([name, pattern]) => [
      name,
      files
        .filter((f) => pattern.test(f) && !f.includes("/test/"))
        .reduce((sum, f) => sum + lines(git("show", `${ref}:${f}`)), 0),
    ]),
  );
  const total = (prefix) =>
    Object.entries(count).reduce((sum, [name, n]) => (name.startsWith(prefix) ? sum + n : sum), 0);
  console.log(git("log", "-1", "--format=%h %s", ref).trim());
  console.table({ ...count, "計 共通版": total("共通版"), "計 ネイティブ": total("ネイティブ") });
}
