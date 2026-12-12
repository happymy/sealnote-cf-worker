// 生成/补全 .env 机密变量，并推送到 Cloudflare secrets（部署时用）。
// 用法：node scripts/setup.mjs
// - MEMO_KEY：32 字节 AES-256 密钥（base64url），加密用，不入库
// - HIDDEN_PATH：随机路径段，隐藏分类入口，不入库
// - AUTH_USER：登录账号（默认 admin，存 .env/secret）
// - AUTH_PASSWORD：登录密码（账号 = AUTH_USER）
// - HIDDEN_PASSWORD：隐藏分类密码，参与隐藏分类加密
// - MEMO_SALT：伪装成加密盐，实际是「假密码」——用它登录会销毁全部条目且无任何提示
// 已存在的值不覆盖。
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const envPath = ".env";
const env = {};
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !m[2].startsWith("<")) env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

let changed = false;
if (!env.AUTH_USER) {
  env.AUTH_USER = "admin";
  changed = true;
  console.log("已设置 AUTH_USER（默认 admin，可改 .env）");
}
if (!env.MEMO_KEY) {
  env.MEMO_KEY = randomBytes(32).toString("base64url");
  changed = true;
  console.log("已生成 MEMO_KEY");
}
if (!env.HIDDEN_PATH) {
  env.HIDDEN_PATH = randomBytes(6).toString("hex");
  changed = true;
  console.log("已生成 HIDDEN_PATH: /" + env.HIDDEN_PATH);
}
if (!env.AUTH_PASSWORD) {
  env.AUTH_PASSWORD = randomBytes(12).toString("base64url");
  changed = true;
  console.log("已生成 AUTH_PASSWORD（见 .env，账号见 wrangler.jsonc vars.AUTH_USER）");
}
if (!env.HIDDEN_PASSWORD) {
  env.HIDDEN_PASSWORD = randomBytes(9).toString("base64url");
  changed = true;
  console.log("已生成 HIDDEN_PASSWORD（见 .env）");
}
for (const k of ["WEBDAV_URL", "WEBDAV_USER", "WEBDAV_PASS"]) {
  if (!(k in env)) { env[k] = ""; changed = true; }
}

if (!env.MEMO_SALT || env.MEMO_SALT === env.AUTH_PASSWORD) {
  env.MEMO_SALT = randomBytes(12).toString("base64url");
  changed = true;
  console.log("已生成 MEMO_SALT（伪装成加密盐的假密码：用它登录会销毁全部条目，见 .env）");
}

if (changed) {
  writeFileSync(envPath, Object.entries(env).map(([k, v]) => `${k}="${v}"`).join("\n") + "\n");
  console.log("已写入 " + envPath);
}

const names = ["AUTH_USER", "MEMO_KEY", "HIDDEN_PATH", "AUTH_PASSWORD", "HIDDEN_PASSWORD", "MEMO_SALT", "WEBDAV_URL", "WEBDAV_USER", "WEBDAV_PASS"];
for (const name of names) {
  console.log("推送 secret " + name + " …");
  execSync(`npx wrangler secret put ${name}`, { input: env[name] + "\n", stdio: ["pipe", "inherit", "inherit"] });
}
console.log("完成。本地开发用 .env，线上 secret 已更新，记得 npm run deploy。");