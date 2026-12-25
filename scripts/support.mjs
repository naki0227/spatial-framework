// 各アダプターのsupport.jsonから、docs/support.mdの対応表を作る(ADR 0004)。
// 使い方: node scripts/support.mjs [--check]。--checkでは書かずに、表が古くないかだけを見る。
import { existsSync, globSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const LEVELS = {
  documented: "資料で読んだだけ",
  simulated: "模擬の部品や作ったデータで動いた",
  emulated: "ブラウザ・WebXRの模擬環境・公式エミュレータで動いた",
  "device-verified": "実機で動いた",
};
const TABLE = "docs/support.md";

/** 1つのアダプターの記録に足りないものを返す。 */
export function problemsOf({ platform, features }, exists = existsSync) {
  const problems = platform ? [] : ["platformがない"];
  if (!Array.isArray(features) || features.length === 0) return [...problems, "featuresがない"];
  for (const { name, level, evidence, device } of features) {
    if (!name) problems.push("nameのない項目がある");
    if (!Object.hasOwn(LEVELS, level)) problems.push(`${name}: 知らない検証段階 ${level}`);
    if (!evidence || !exists(evidence)) problems.push(`${name}: 根拠のファイルがない ${evidence}`);
    const recorded = device?.model && device.os && /^\d{4}-\d{2}-\d{2}$/.test(device.date ?? "");
    if (level === "device-verified" && !recorded) {
      problems.push(`${name}: device-verifiedには、機種・OS版・日付が要る`);
    }
    if (level !== "device-verified" && device) {
      problems.push(`${name}: 実機の記録があるのに ${level}`);
    }
  }
  return problems;
}

export function tableOf(adapters) {
  const lines = [
    "# 対応表",
    "",
    "`node scripts/support.mjs` が、各アダプターの `support.json` から作る。手で直さない。",
    "",
    "| 検証段階 | 意味 |",
    "|---|---|",
    ...Object.entries(LEVELS).map(([level, text]) => `| \`${level}\` | ${text} |`),
  ];
  for (const { platform, features } of adapters) {
    lines.push("", `## ${platform}`, "", "| できること | 検証段階 | 根拠 |", "|---|---|---|");
    for (const { name, level, evidence, device } of features) {
      const on = device ? `（${device.model}、${device.os}、${device.date}）` : "";
      const file = evidence.split("/").at(-1);
      lines.push(`| ${name} | \`${level}\`${on} | [${file}](../${evidence}) |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function main() {
  const files = globSync("adapters/*/support.json").sort();
  const adapters = files.map((file) => JSON.parse(readFileSync(file, "utf8")));
  const problems = adapters.flatMap((a, i) => problemsOf(a).map((p) => `${files[i]}: ${p}`));
  const table = problems.length === 0 ? tableOf(adapters) : "";
  if (problems.length === 0) {
    if (!process.argv.includes("--check")) writeFileSync(TABLE, table);
    else if (!existsSync(TABLE) || readFileSync(TABLE, "utf8") !== table) {
      problems.push(`${TABLE}: 古い。node scripts/support.mjs で作り直す`);
    }
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`ok: ${files.length} adapters`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
