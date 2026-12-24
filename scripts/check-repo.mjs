// 公開リポジトリに入れてはいけないものと、採用できないライセンスの依存を止める。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const ALLOWED = new Set([
  "MIT",
  "MIT-0",
  "ISC",
  "0BSD",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BlueOak-1.0.0",
  "CC0-1.0",
  "Python-2.0",
  // 改変しない開発時の依存に限り許す(viteが使うlightningcss)
  "MPL-2.0",
]);
const SDK_BINARY = /\.(aar|so|dylib|a)$|\.xcframework\//;
const PRIVATE = /\/home\/[a-z]+\/|\/Users\/[a-z]+\/|BEGIN [A-Z ]*PRIVATE KEY/;

const problems = [];
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"])
  .toString()
  .split("\0")
  .filter((f) => f && existsSync(f));

for (const file of files) {
  if (SDK_BINARY.test(file)) problems.push(`${file}: SDKのバイナリは置けない`);
  if (
    /\.(md|ts|mjs|js|json|ya?ml|kts?|swift|sh)$/.test(file) &&
    file !== "scripts/check-repo.mjs"
  ) {
    if (PRIVATE.test(readFileSync(file, "utf8"))) problems.push(`${file}: ローカルパスか秘密鍵`);
  }
}

const allowed = (expr) =>
  expr
    .replace(/[()]/g, "")
    .split(" OR ")
    .some((alt) => alt.split(" AND ").every((id) => ALLOWED.has(id.trim())));

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path.includes("node_modules/") || pkg.link) continue;
  if (!allowed(pkg.license ?? "UNKNOWN")) problems.push(`${path}: license ${pkg.license}`);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`ok: ${files.length} files, ${Object.keys(lock.packages).length} packages`);
