#!/usr/bin/env node
// Builds and signs the Vitrine update manifest (`latest.json` + `latest.json.sig`).
//
// The manifest keeps the exact NSH updater schema for the two entries consumed by
// `nsh/updater` (`platforms.android-aarch64` APK and `platforms.windows-x86_64` portable ZIP)
// and adds `variants.windows-x86_64.{portable,setup,msix}` for `vitrine-native`'s per-install-mode
// updater (Inno Setup silent upgrade and in-process MSIX deployment). The signature is Ed25519
// over `b"nsh-updater-manifest\0" + manifestBytes`, matching `nsh/updater`, so the same
// `UPDATE_SECRET` key and public key in `nsh.json` verify every channel.
//
// Usage:
//   UPDATE_SECRET=<base64 32-byte seed> node scripts/build-update-manifest.mjs \
//     --version 0.8.0 --notes release-notes.md \
//     --base-url https://github.com/tiramission/vitrine/releases/download/v0.8.0 \
//     --out dist \
//     dist/Vitrine-0.8.0-windows-x86_64.zip \
//     dist/Vitrine-0.8.0-windows-x86_64-setup.exe \
//     dist/Vitrine-0.8.0-windows-x86_64.msix \
//     dist/Vitrine-0.8.0-android-aarch64.apk
//
// `--key-file <path>` can be used locally instead of the UPDATE_SECRET environment variable.

import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const APP_ID = "io.github.tiramission.vitrine";
const SIGNATURE_CONTEXT = Buffer.from("nsh-updater-manifest\0", "utf8");
const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

function fail(message) {
  console.error(`build-update-manifest: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { files: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--version" || arg === "--notes" || arg === "--base-url" || arg === "--out" || arg === "--key-file" || arg === "--public-key") {
      const value = argv[i + 1];
      if (!value) fail(`缺少 ${arg} 的参数`);
      opts[arg.slice(2).replace("-", "_")] = value;
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: build-update-manifest.mjs --version X --notes FILE --base-url URL --out DIR [--key-file FILE | env UPDATE_SECRET] ASSET...");
      process.exit(0);
    } else if (arg.startsWith("--")) {
      fail(`未知参数 ${arg}`);
    } else {
      opts.files.push(arg);
    }
  }
  for (const required of ["version", "notes", "base_url", "out"]) {
    if (!opts[required]) fail(`缺少 --${required.replace("_", "-")}`);
  }
  if (opts.files.length === 0) fail("缺少发布资产文件");
  return opts;
}

function readSecret(opts) {
  let text;
  if (opts.key_file) {
    text = readFileSync(opts.key_file, "utf8");
  } else if (process.env.UPDATE_SECRET) {
    text = process.env.UPDATE_SECRET;
  } else if (process.env.UPDATE_SECRET_B64) {
    text = process.env.UPDATE_SECRET_B64;
  } else {
    fail("未提供更新私钥：请设置 UPDATE_SECRET 或传入 --key-file");
  }
  const trimmed = text.trim();
  let seed;
  try {
    seed = Buffer.from(trimmed, "base64");
  } catch {
    fail("更新私钥不是有效的 Base64 内容");
  }
  if (seed.length !== 32) fail(`更新私钥长度应为 32 字节，实际 ${seed.length} 字节`);
  return seed;
}

function publicKeyFromNshJson(opts) {
  if (opts.public_key) return opts.public_key;
  const path = resolve("nsh.json");
  if (!existsSync(path)) return null;
  try {
    const config = JSON.parse(readFileSync(path, "utf8"));
    return config?.updater?.publicKey ?? null;
  } catch {
    return null;
  }
}

function classifyAsset(file, version) {
  const name = basename(file);
  if (!name.startsWith(`Vitrine-${version}-`)) {
    fail(`资产文件名必须以 Vitrine-${version}- 开头：${name}`);
  }
  if (name === `Vitrine-${version}-windows-x86_64.zip`) return { key: "portable", platform: "windows-x86_64", name };
  if (name === `Vitrine-${version}-windows-x86_64-setup.exe`) return { key: "setup", platform: "windows-x86_64", name };
  if (name === `Vitrine-${version}-windows-x86_64.msix`) return { key: "msix", platform: "windows-x86_64", name };
  if (name === `Vitrine-${version}-android-aarch64.apk`) return { key: "apk", platform: "android-aarch64", name };
  fail(`无法识别的发布资产名称：${name}`);
}

function describeAsset(file, baseUrl, version) {
  if (!existsSync(file)) fail(`资产文件不存在：${file}`);
  const info = statSync(file);
  if (!info.isFile() || info.size === 0) fail(`资产文件为空或不可读：${file}`);
  const bytes = readFileSync(file);
  const meta = classifyAsset(file, version);
  return {
    ...meta,
    entry: {
      url: `${baseUrl.replace(/\/+$/, "")}/${encodeURIComponent(meta.name)}`,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      size: info.size,
    },
  };
}

const opts = parseArgs(process.argv.slice(2));
const version = opts.version.trim().replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) fail(`版本号无效：${opts.version}`);
let baseUrl;
try {
  const parsed = new URL(opts.base_url);
  if (parsed.protocol !== "https:") fail("--base-url 必须使用 https");
  baseUrl = opts.base_url;
} catch {
  fail(`--base-url 无效：${opts.base_url}`);
}
const notesPath = resolve(opts.notes);
if (!existsSync(notesPath)) fail(`更新说明文件不存在：${notesPath}`);
const notes = readFileSync(notesPath, "utf8");

const assets = new Map();
for (const file of opts.files) {
  const described = describeAsset(resolve(file), baseUrl, version);
  if (assets.has(described.key)) fail(`重复的资产类型 ${described.key}：${described.name}`);
  assets.set(described.key, described);
}
for (const required of ["portable", "setup", "msix", "apk"]) {
  if (!assets.has(required)) fail(`缺少发布资产：${required}`);
}

const manifest = {
  id: APP_ID,
  version,
  notes,
  platforms: {
    "android-aarch64": assets.get("apk").entry,
    "windows-x86_64": assets.get("portable").entry,
  },
  variants: {
    "windows-x86_64": {
      portable: assets.get("portable").entry,
      setup: assets.get("setup").entry,
      msix: assets.get("msix").entry,
    },
  },
};
const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");

const seed = readSecret(opts);
const privateKey = createPrivateKey({
  key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
  format: "der",
  type: "pkcs8",
});
const publicKeyDer = createPublicKey(privateKey).export({ format: "der", type: "spki" });
const derivedPublicKey = publicKeyDer.subarray(publicKeyDer.length - 32).toString("base64");
const expectedPublicKey = publicKeyFromNshJson(opts);
if (expectedPublicKey && derivedPublicKey !== expectedPublicKey.trim()) {
  fail("UPDATE_SECRET 与 nsh.json updater.publicKey 不匹配");
}
const signature = sign(null, Buffer.concat([SIGNATURE_CONTEXT, manifestBytes]), privateKey).toString("base64");

const outDir = resolve(opts.out);
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "latest.json"), manifestBytes);
writeFileSync(join(outDir, "latest.json.sig"), signature);
console.log(`build-update-manifest: wrote ${join(outDir, "latest.json")} (${manifestBytes.length} bytes) for v${version}; publicKey=${derivedPublicKey}`);
