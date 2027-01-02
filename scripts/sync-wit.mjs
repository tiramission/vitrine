// 将仓库根的 WIT 协议源文件同步为前端可直接展示与复制的 TS 常量。
// 用法：node scripts/sync-wit.mjs           生成/更新 src/wit-source.ts
//       node scripts/sync-wit.mjs --check   仅校验是否同步（CI 用）
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const witPath = join(root, "wit", "site-plugin.wit");
const outPath = join(root, "src", "wit-source.ts");

const source = readFileSync(witPath, "utf8").replace(/\r\n/g, "\n");
const lines = source.replace(/\n$/, "").split("\n");
const generated =
  "// 由 scripts/sync-wit.mjs 根据 wit/site-plugin.wit 生成，请勿手改。\n" +
  "// 修改 WIT 后运行 `node scripts/sync-wit.mjs` 同步。\n" +
  `export const WIT_SOURCE = ${JSON.stringify(source)};\n` +
  `export const WIT_LINE_COUNT = ${lines.length};\n`;

if (process.argv.includes("--check")) {
  const current = existsSync(outPath) ? readFileSync(outPath, "utf8") : "";
  if (current !== generated) {
    console.error("src/wit-source.ts 与 wit/site-plugin.wit 不同步，请运行 node scripts/sync-wit.mjs");
    process.exit(1);
  }
  console.log(`wit source ok (${lines.length} lines)`);
} else {
  writeFileSync(outPath, generated, "utf8");
  console.log(`synced src/wit-source.ts (${lines.length} lines)`);
}
