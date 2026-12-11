# 项目规则

## 不记录用户添加的自定义域名
- 用户为 Worker 添加的自定义域名（custom_domain 路由），**不写入**项目文档（plan/、README 等）和长期记忆。
- `wrangler.jsonc` 的 `routes` 是部署配置，照常保留，不属于「记录」。

## 项目约定
- 单 Worker 同时提供 JSON API（`/api/memos*`）和内置单页 UI（`GET /`，模板在 `src/ui.ts`）。
- KV 分片存储：`memo:{id}/meta`（JSON 元数据）+ `memo:{id}/{n}`（内容分片，每片 1 MiB）。**分片是为了存储更长的文档**（控制单次调用 KV 操作数、大文档并行读写）。
- 加密：**部署时生成密钥**，AES-256-GCM 加密所有备忘录正文；密钥存 secret 变量 `MEMO_KEY`（base64url 32 字节），**不入库**（KV 里只有每条的随机 IV）。
- 分类：meta 含 `category`（自定义文本）与 `hidden`。**隐藏分类**只能通过部署时生成的路径进入（`/<HIDDEN_PATH>`）+ **单独密码** `HIDDEN_PASSWORD`（均存 secret，不入库）；隐藏分类内容用 HIDDEN_PASSWORD 派生密钥加密（PBKDF2），普通条目用 `MEMO_KEY`。API 读隐藏列表需带 `X-Memo-Path` + `X-Hidden-Password` 头，否则 403。
- Markdown：正文支持 MD，UI「预览 MD」按钮客户端渲染（marked + DOMPurify，jsDelivr，失败回退 jsdmirror）。
- 鉴权：**单用户**。账号 `AUTH_USER`（默认 admin）与密码 `AUTH_PASSWORD` 都存 secret（`.env` / `wrangler secret`）；`POST /api/login` 发 token，session 存 KV（30 天），请求带 `Authorization: Bearer <token>`。
- 变量管理：本地开发用 `.env`（dotenv 格式，gitignore），`wrangler.jsonc` 用 `secrets.required` 声明；线上 secret 用 `node scripts/setup.mjs` 生成并推送。
- 不做（用户决定）：附件/图片（R2）、P4 全部（密钥轮换、恢复码、多用户、AI、OpenAPI）。

## 部署
```bash
node scripts/setup.mjs   # 生成/补全 .env 机密变量并推送线上 secret（幂等，不覆盖已有值）
npm run dev              # 本地开发（读 .env）
npm run deploy           # 部署（KV 绑定 MEMO_KV，自定义域名见 wrangler.jsonc）
```