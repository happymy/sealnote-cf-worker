# 项目规则

## 不记录用户添加的自定义域名
- 用户为 Worker 添加的自定义域名（custom_domain 路由），**不写入**项目文档（plan/、README 等）和长期记忆。
- `wrangler.jsonc` 的 `routes` 是部署配置，照常保留，不属于「记录」。

## 项目约定
- 单 Worker 提供：JSON API（`/api/*`）、主 UI（`GET /`，模板 `src/ui.ts`）、分享只读页（`/s/{token}`）、PWA 资源（manifest/sw/图标）。图标：`src/ui.ts` 的 `ICON_SVG` 是源图，`src/icons.ts` 是由它渲染出的 favicon.ico 与各尺寸 PNG（**生成物，改了图形跑 `npm run icons`**）。
- KV 分片存储：`index:memos`（元数据索引，列表一次读取）+ `memo:{id}/meta` + `memo:{id}/{n}`（内容分片，每片 1 MiB）。**分片是为了存储更长的文档**。另有 `session:{token}`、`device:{fp}`（登录点计数）、`share:{token}/*`、`memo:{id}/prev*`。
- 加密：**E2E 零知识**。正文在浏览器用登录密码派生密钥（PBKDF2-SHA256 100k，固定 salt）AES-GCM 加密后上传，服务端只存密文；隐藏分类条目用 HIDDEN_PASSWORD 派生密钥。旧格式 meta.enc=`server`（MEMO_KEY 服务端加密）仍可读。密钥/密码/路径均不入库。
- 分类与隐藏：meta.category + hidden。隐藏分类从 `/<HIDDEN_PATH>` 进入 + `HIDDEN_PASSWORD`（API 头 `X-Memo-Path` + `X-Hidden-Password`，错则 403）。**隐藏条目的读/改/删/恢复/分享/回收站全部受双门槛保护**；`hidden:true` 的新建或改挂同样要隐藏头。`/api/memos/:id` 的 id 必须是 UUID（防 KV 键污染）。**改 `hidden` 必须同时提交 `content`**（分片用旧分类密钥加密，只改标记会得到解不开的条目），否则 400。
- 鉴权：**单用户**。账号 `AUTH_USER`、密码 `AUTH_PASSWORD` 存 secret/.env；`POST /api/login` 发 token，session 存 KV（30 天）；token 与派生密钥**只存页面内存**——刷新、恢复标签页、重开浏览器、关标签页都要重新登录，注销按钮另删服务端 session。登录限流：同 IP 5 分钟 10 次失败后 429。
- 多端与假密码：`GET /api/sessions` 只数 `device:` 键（`SHA-256(IP+UA)` 指纹，30 分钟 TTL，`checkAuth` 节流 5 分钟续期），UI 顶部横条常驻显示（1 个绿、多个红，不可关闭）。`MEMO_SALT` 是伪装成"加密盐"的假密码：命中后先 `wipeAll`（清 `index:memos`、`memo:`、`share:`、`session:`、`device:`、`rl:` 前缀）再正常发 token，表现与首次登录一致；须与 `AUTH_PASSWORD` 不同，未设或相同则不启用。
- 写入边界：`LIMITS`（正文 20 MiB、标题 300、分类 64、标签 20×40）在 `POST/PUT /api/memos` 强制校验，`hidden/pinned/favorite` 必须是布尔值；防止超长字段写满 `index:memos`（KV 单值 25 MiB）。
- 分享备份：`/api/share/:token` 的 token 必须是 UUID；WebDAV 备份/恢复按分类分文件（`memo-v2-latest.json` / `memo-v2-hidden.json`），隐藏分类那份同样要过隐藏门槛，普通登录导不出隐藏条目。
- 分享用**单次随机密钥**：客户端重加密副本上传快照，`#k` 只解该条，不暴露仓库主密钥。HTML 响应带 CSP/nosniff/Referrer-Policy；密码比较常量时间。
- Markdown：「预览 MD」客户端渲染（marked + DOMPurify，**由 Worker 自托管 `/vendor/*`，不依赖 CDN**；两者任一加载失败则退化为纯文本，绝不注入未消毒 HTML）。
- 变量管理：全部在 `.env`（gitignore），`wrangler.jsonc` 用 `secrets.required` 声明；生成/推送脚本 `scripts/setup.mjs`（幂等）。改线上值 = 编辑 .env → setup.mjs → deploy。
- 不做（用户决定）：附件/图片（R2）、P4 全部（密钥轮换、恢复码、多用户、AI、OpenAPI）。

## 部署
```bash
node scripts/setup.mjs   # 生成/补全 .env 机密变量并推送线上 secret
npm run dev              # 本地开发（读 .env）
npm run check            # API 安全边界回归（37 项，需 dev 正在跑；只允许本地）
npm run e2e              # UI 端到端回归（真实 Chromium，24 项；会清空本地数据）
npm run icons            # 重生成 favicon/图标位图（改了 ICON_SVG 才需要）
npm run deploy           # 部署（KV 绑定 MEMO_KV，自定义域名见 wrangler.jsonc）
```

脚本：`scripts/setup.mjs`（变量）、`scripts/vendor.mjs`（内联 marked/DOMPurify 到 src/vendor）、`scripts/icons.mjs`（从 ICON_SVG 渲染 `src/icons.ts`，`npm run icons`）、`scripts/api-check.mjs`（安全边界）、`scripts/e2e.mjs`（UI 回归，两个回归脚本都拒绝非本地 BASE）。