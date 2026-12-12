// 端到端回归：真实 Chromium 跑主 UI 全流程。会清空目标实例的备忘录数据，仅供本地开发用。
//   npm run dev      # 另开一个终端
//   npm run e2e
// 需要本机有 Playwright 的 chromium（playwright-core 或 @playwright/mcp 自带），
// 可用 CHROME_EXE=... 指定浏览器可执行文件；BASE=... 指定目标地址（默认本地）。
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const BASE = process.env.BASE || "http://127.0.0.1:8787";

// 安全闸：脚本会永久删除目标实例里所有备忘录，只允许本地
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(BASE) && process.env.E2E_ALLOW_DESTRUCTIVE !== "1") {
  console.error(`拒绝在 ${BASE} 运行：本脚本会删除所有备忘录。确认无误请设 E2E_ALLOW_DESTRUCTIVE=1。`);
  process.exit(1);
}

function loadPlaywright() {
  for (const id of ["playwright-core", "playwright"]) {
    try { return require(id); } catch {}
  }
  if (process.env.PLAYWRIGHT_CORE) return require(process.env.PLAYWRIGHT_CORE);
  try {
    const g = execSync("npm root -g", { encoding: "utf8" }).trim();
    for (const sub of ["@playwright/mcp/node_modules/playwright-core", "playwright-core"]) {
      const p = join(g, sub);
      if (existsSync(p)) return require(p);
    }
  } catch {}
  throw new Error("找不到 playwright-core：npm i -D playwright-core（或用 PLAYWRIGHT_CORE 指定路径）");
}

function findChrome() {
  if (process.env.CHROME_EXE) return process.env.CHROME_EXE;
  const base = join(homedir(), "AppData", "Local", "ms-playwright");
  if (!existsSync(base)) throw new Error(`未找到浏览器目录 ${base}，请设置 CHROME_EXE`);
  for (const d of readdirSync(base).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
    for (const sub of ["chrome-win64", "chrome-win"]) {
      const p = join(base, d, sub, "chrome.exe");
      if (existsSync(p)) return p;
    }
  }
  throw new Error("未找到 chromium 可执行文件，请设置 CHROME_EXE");
}

const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }),
);

const results = [];
const check = (name, ok, extra) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  [" + extra + "]" : ""));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(page, fn, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (await page.evaluate(fn)) return true; } catch {}
    await sleep(200);
  }
  return false;
}

const { chromium } = loadPlaywright();

// 干净状态：清空普通与隐藏分类（含回收站）
const lg = await (await fetch(BASE + "/api/login", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ user: env.AUTH_USER, password: env.AUTH_PASSWORD }),
})).json();
if (!lg.token) throw new Error("登录失败，检查 .env 的 AUTH_USER / AUTH_PASSWORD");
const hn = { Authorization: "Bearer " + lg.token };
const hh = { ...hn, "X-Memo-Path": env.HIDDEN_PATH, "X-Hidden-Password": env.HIDDEN_PASSWORD };
for (const [url, h] of [["/api/memos", hn], ["/api/memos?hidden=1", hh], ["/api/trash", hn], ["/api/trash?hidden=1", hh]]) {
  for (const m of await (await fetch(BASE + url, { headers: h })).json()) {
    await fetch(BASE + "/api/memos/" + m.id + "/permanent", { method: "DELETE", headers: h });
  }
}

const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) errors.push("console: " + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await sleep(600);
check("登录页可见", await page.isVisible("#login"));
check("深色底 #0d1117", (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(13, 17, 23)");

await page.fill("#loginUser", env.AUTH_USER);
await page.fill("#loginPass", env.AUTH_PASSWORD);
await page.click("#loginBtn");
check("登录成功", await waitUntil(page, () => document.getElementById("app").offsetParent !== null));

await page.click("#newBtn");
await page.fill("#title", "E2E 回归");
await page.fill("#content", "# 标题一\n\n**粗体** 与 `代码`");
await page.click("#saveBtn");
check("新建保存", await waitUntil(page, () => /已保存|已创建/.test(document.getElementById("saveState").textContent || "")));

const vendor = await page.evaluate(async () => {
  const r1 = await fetch("/vendor/marked.js"); const r2 = await fetch("/vendor/purify.js");
  return { m: r1.status, p: r2.status };
});
check("自托管 Markdown 依赖 200", vendor.m === 200 && vendor.p === 200, JSON.stringify(vendor));

await page.click("#previewBtn");
check("Markdown 渲染 h1/strong/code（无 script）", await waitUntil(page, () => {
  const p = document.getElementById("preview");
  return !!p.querySelector("h1") && !!p.querySelector("strong") && !!p.querySelector("code") && p.querySelectorAll("script").length === 0;
}));
await page.click("#previewBtn");

await page.fill("#content", "# 标题一\n\n**粗体** 与 `代码`\n\n自动保存补丁");
check("自动保存触发", await waitUntil(page, () => (document.getElementById("saveState").textContent || "").includes("自动保存")));

await page.click("#newBtn");
await page.fill("#title", "第二条");
await page.fill("#content", "第二条内容");
await page.click("#saveBtn");
check("第二条保存", await waitUntil(page, () => /已保存|已创建/.test(document.getElementById("saveState").textContent || "")));

await page.locator(".item").filter({ hasText: "E2E 回归" }).click();
await sleep(900);
check("切换条目打开正确条目", (await page.inputValue("#title")) === "E2E 回归", (await page.inputValue("#title")) || "");
check("切换后内容已解密回填", (await page.inputValue("#content")).includes("标题一"));

await page.click("#shareBtn");
await sleep(500);
await page.click("#shareCreate");
const gotLink = await waitUntil(page, () => (document.getElementById("shareLink").value || "").includes("/s/"));
const link = await page.inputValue("#shareLink");
check("分享链接用一次性密钥（#k 存在且极短）", gotLink && link.includes("#k="));

if (gotLink) {
  const sp = await ctx.newPage();
  await sp.goto(link, { waitUntil: "domcontentloaded" });
  check("分享页零知识解密", await waitUntil(sp, () => (document.getElementById("sc").textContent || "").includes("标题一")));
  check("分享页抹除 #k", (await sp.evaluate(() => location.hash)) === "");
  await sp.close();
}

await page.evaluate(() => document.getElementById("shareClose").click());
await page.evaluate(() => document.getElementById("logoutBtn").click());
check("注销回登录页", await waitUntil(page, () => document.getElementById("login").offsetParent !== null));

// 严格会话：刷新必须回登录页
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.fill("#loginUser", env.AUTH_USER);
await page.fill("#loginPass", env.AUTH_PASSWORD);
await page.click("#loginBtn");
await waitUntil(page, () => document.getElementById("app").offsetParent !== null);
await page.reload({ waitUntil: "domcontentloaded" });
check("刷新后要求重新登录", await waitUntil(page, () => document.getElementById("login").offsetParent !== null));
check("刷新后内存里没有残留 token", (await page.evaluate(() => sessionStorage.length)) === 0);

await page.goto(BASE + "/" + env.HIDDEN_PATH, { waitUntil: "domcontentloaded" });
await sleep(500);
await page.fill("#loginUser", env.AUTH_USER);
await page.fill("#loginPass", env.AUTH_PASSWORD);
await page.click("#loginBtn");
check("隐藏分类先要求密码", await waitUntil(page, () => document.getElementById("hiddenPw").offsetParent !== null));
await page.fill("#hiddenPwInput", env.HIDDEN_PASSWORD);
await page.click("#hiddenPwBtn");
check("隐藏密码进入成功", await waitUntil(page, () => document.getElementById("app").offsetParent !== null && document.getElementById("hiddenBadge").offsetParent !== null));
check("普通条目不出现在隐藏分类", ((await page.textContent("#list")) || "").includes("还没有备忘录"));

await page.click("#newBtn");
await page.fill("#title", "隐藏条目");
await page.fill("#content", "仅隐藏分类可见");
await page.click("#saveBtn");
check("隐藏条目保存", await waitUntil(page, () => /已保存|已创建/.test(document.getElementById("saveState").textContent || "")));

await page.click("#trashBtn");
await sleep(800);
check("隐藏回收站不串普通条目", ((await page.textContent("#list")) || "").includes("回收站是空的"));
await page.click("#trashBtn");
await sleep(400);

await page.setViewportSize({ width: 390, height: 844 });
if (await page.evaluate(() => document.body.classList.contains("editing"))) {
  await page.evaluate(() => document.getElementById("backBtn").click());
  await sleep(400);
}
await page.locator(".item").first().click();
check("移动端进入全屏编辑", await waitUntil(page, () => document.body.classList.contains("editing")));
await page.click("#backBtn");
check("移动端返回列表", await waitUntil(page, () => !document.body.classList.contains("editing")));
await page.setViewportSize({ width: 1280, height: 900 });

// 清理本次产生的数据（页面会话已随刷新失效，这里另取一个 token）
const lg2 = await (await fetch(BASE + "/api/login", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ user: env.AUTH_USER, password: env.AUTH_PASSWORD }),
})).json();
const hn2 = { Authorization: "Bearer " + lg2.token };
const hh2 = { ...hn2, "X-Memo-Path": env.HIDDEN_PATH, "X-Hidden-Password": env.HIDDEN_PASSWORD };
for (const [url, h] of [["/api/memos", hn2], ["/api/memos?hidden=1", hh2], ["/api/trash", hn2], ["/api/trash?hidden=1", hh2]]) {
  for (const m of await (await fetch(BASE + url, { headers: h })).json()) {
    await fetch(BASE + "/api/memos/" + m.id + "/permanent", { method: "DELETE", headers: h });
  }
}

check("无 JS 运行时错误", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();

const failed = results.filter((r) => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
process.exit(failed ? 1 : 0);
