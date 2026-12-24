// changes/*.patch を元の実装に当てて variants/ に展開し、行数を数える。
// 使い方: node tools/variants.mjs <比較実装のディレクトリ>   (GNU patch と diff が必要)
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

const root = resolve(process.argv[2] ?? ".");
const out = join(root, "variants");
const SKIP = new Set(["node_modules", "variants", "dist", "build", ".gradle", ".kotlin", "changes", "tools"]);
const CODE = new Set([".ts", ".html", ".kt", ".kts", ".xml", ".properties", ".json"]);

/** コメントだけの行と空行を除く。行末コメントのある行はコードとして数える。 */
function code(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\s*\/\*[\s\S]*?\*\//gm, "")
    .split("\n")
    .filter((line) => line.trim() && !/^\s*(\/\/|#(?!\w))/.test(line));
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

const isApp = (path) => /^(index\.html|src\/(main\/|[^/]+$))/.test(path);
let app = 0;
let config = 0;
for (const path of walk(root)) {
  const name = relative(root, path);
  if (!CODE.has(extname(name)) || /^(src\/test|test|package-lock)/.test(name)) continue;
  const lines = code(readFileSync(path, "utf8")).length;
  if (isApp(name)) app += lines;
  else config += lines;
  console.log(`${name}: ${lines} (${isApp(name) ? "app" : "config"})`);
}
console.log(`base: app ${app}, config ${config}`);

rmSync(out, { recursive: true, force: true });
const base = join(out, "base");
const copy = (to) => {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(root)) {
    if (!SKIP.has(name)) cpSync(join(root, name), join(to, name), { recursive: true });
  }
};
copy(base);

for (const file of readdirSync(join(root, "changes")).filter((f) => f.endsWith(".patch")).sort()) {
  const change = file.replace(".patch", "");
  const to = join(out, change);
  const patch = readFileSync(join(root, "changes", file), "utf8");
  copy(to);
  // 「変更なし」は、空のpatchで表す
  if (patch.trim()) {
    execFileSync("patch", ["-p1", "--fuzz=0", "--no-backup-if-mismatch"], { cwd: to, input: patch });
  }
  // コメントと空行を除いてから比べる
  let added = 0;
  let removed = 0;
  let places = 0;
  let files = 0;
  for (const path of walk(to)) {
    const name = relative(to, path);
    if (!CODE.has(extname(name))) continue;
    const before = existsSync(join(base, name)) ? readFileSync(join(base, name), "utf8") : "";
    const [a, b] = [join(out, "a"), join(out, "b")];
    writeLines(a, code(before));
    writeLines(b, code(readFileSync(path, "utf8")));
    const diff = spawnSync("diff", ["-U0", a, b], { encoding: "utf8" }).stdout.split("\n").slice(2);
    if (diff.length < 2) continue;
    files += 1;
    added += diff.filter((l) => l.startsWith("+")).length;
    removed += diff.filter((l) => l.startsWith("-")).length;
    places += diff.filter((l) => l.startsWith("@@")).length;
  }
  // 課題ごとのテストがあれば、その展開先だけに足す
  const tests = join(root, "changes", `${change}-test`);
  if (existsSync(tests)) cpSync(tests, to, { recursive: true });
  console.log(`${change}: +${added} -${removed}, files ${files}, places ${places}`);
}
for (const name of ["a", "b"]) rmSync(join(out, name), { force: true });

function writeLines(path, lines) {
  writeFileSync(path, `${lines.join("\n")}\n`);
}
