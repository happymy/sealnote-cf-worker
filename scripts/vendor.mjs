// 把 marked / DOMPurify 的构建产物复制成 Worker 可内联的文本资源。
// 目的：Markdown 预览不再请求 CDN（不向第三方暴露访问者 IP，也消除"CDN 全挂时降级为未消毒渲染"的缺口）。
// 产物不入库：src/vendor/ 已 gitignore，npm run dev / deploy 前自动生成。
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, "src", "vendor");

const assets = [
  { src: join(root, "node_modules", "marked", "marked.min.js"), dst: "marked.txt", marker: "marked" },
  { src: join(root, "node_modules", "dompurify", "dist", "purify.min.js"), dst: "purify.txt", marker: "DOMPurify" },
];

await mkdir(outDir, { recursive: true });
for (const a of assets) {
  let code;
  try {
    code = await readFile(a.src, "utf8");
  } catch {
    console.error(`缺少 ${a.src}，先运行 npm install`);
    process.exit(1);
  }
  if (!code.includes(a.marker)) {
    console.error(`${a.src} 内容异常（找不到 ${a.marker}）`);
    process.exit(1);
  }
  await writeFile(join(outDir, a.dst), code);
  console.log(`${a.dst}: ${(code.length / 1024).toFixed(1)} KiB`);
}
