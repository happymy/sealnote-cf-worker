// 从 src/ui.ts 的 ICON_SVG 渲染出 favicon.ico / apple-touch / PWA 位图，写入 src/icons.ts。
// 改了图标图形就重跑：npm run icons
// 需要本机有 Playwright 的 chromium，可用 CHROME_EXE=... 指定浏览器可执行文件。
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));

function loadPlaywright() {
  for (const id of ["playwright-core", "playwright"]) {
    try { return require(id); } catch {}
  }
  const g = execSync("npm root -g", { encoding: "utf8" }).trim();
  for (const sub of ["@playwright/mcp/node_modules/playwright-core", "playwright-core"]) {
    const p = join(g, sub);
    if (existsSync(p)) return require(p);
  }
  throw new Error("找不到 playwright-core / playwright，请先安装或在全局装 @playwright/mcp");
}

function findChrome() {
  if (process.env.CHROME_EXE) return process.env.CHROME_EXE;
  const base = join(homedir(), "AppData", "Local", "ms-playwright");
  if (existsSync(base)) {
    for (const d of readdirSync(base).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
      for (const sub of ["chrome-win64", "chrome-win", "chrome-linux", "chrome-headless-shell-win64"]) {
        const p = join(base, d, sub, sub.startsWith("chrome-headless") ? "chrome-headless-shell.exe" : "chrome.exe");
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error("找不到 chromium，请设 CHROME_EXE=/path/to/chrome");
}

const svg = /export const ICON_SVG = `([^`]+)`/.exec(readFileSync(join(root, "src/ui.ts"), "utf8"))?.[1];
if (!svg) throw new Error("src/ui.ts 里没找到 ICON_SVG");

const { chromium } = loadPlaywright();
const browser = await chromium.launch({ executablePath: findChrome() });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });

// round=true 保留圆角（透明四角）；round=false 去圆角，给 iOS 与 maskable 用
const render = async (size, round) => {
  const markup = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
  const body = round ? markup : markup.replace('rx="8"', 'rx="0"');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;padding:0;background:transparent}svg{display:block}</style>${body}`);
  return page.screenshot({ omitBackground: true });
};

const out = {
  "32": await render(32, true),
  "180": await render(180, false), // apple-touch-icon：不透明方图，系统自己切圆角
  "192": await render(192, true),
  "512": await render(512, true),
  "512m": await render(512, false), // maskable：不能有透明角
};
await browser.close();

// ICO 容器里直接塞 32×32 PNG（Vista 起浏览器都认）
const png32 = out["32"];

const ico = Buffer.alloc(22 + png32.length);
ico.writeUInt16LE(0, 0);
ico.writeUInt16LE(1, 2); // type: icon
ico.writeUInt16LE(1, 4); // 1 张图
ico[6] = 32;
ico[7] = 32;
ico.writeUInt16LE(1, 10); // color planes
ico.writeUInt16LE(32, 12); // bpp
ico.writeUInt32LE(png32.length, 14);
ico.writeUInt32LE(22, 18);
png32.copy(ico, 22);

const b64 = (buf) => buf.toString("base64");
writeFileSync(
  join(root, "src/icons.ts"),
  [
    "// 生成物，勿手改：由 scripts/icons.mjs 从 ui.ts 的 ICON_SVG 渲染（npm run icons）",
    `export const FAVICON_ICO = "${b64(ico)}";`,
    `export const ICON_180_PNG = "${b64(out["180"])}";`,
    `export const ICON_192_PNG = "${b64(out["192"])}";`,
    `export const ICON_512_PNG = "${b64(out["512"])}";`,
    `export const ICON_512_MASK_PNG = "${b64(out["512m"])}";`,
    "",
  ].join("\n"),
);
console.log("src/icons.ts:", Object.entries(out).map(([k, v]) => `${k}=${v.length}B`).join(" "), `ico=${ico.length}B`);
