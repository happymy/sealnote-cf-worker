# 项目规则

## 不记录用户添加的自定义域名
- 用户为 Worker 添加的自定义域名（custom_domain 路由），**不写入**项目文档（plan/、README 等）和长期记忆。
- `wrangler.jsonc` 的 `routes` 是部署配置，照常保留，不属于「记录」。

## 项目约定
- 单 Worker 同时提供 JSON API（`/api/memos*`）和内置单页 UI（`GET /`，模板在 `src/ui.ts`）。
- KV 分片存储：`memo:{id}/meta`（JSON 元数据）+ `memo:{id}/{n}`（内容分片，每片 1 MiB）。
- 加密：PBKDF2-SHA256(100k 迭代) 派生 AES-GCM-256；密码经 `X-Memo-Password` 头或 `?password=` 传入；不带密码 = 明文。
- 架构细节、已知限制与功能规划见 `plan/PLAN.md`。

## 部署
```bash
npm run dev      # 本地开发（miniflare 模拟 KV）
npm run deploy   # 部署（KV 绑定 MEMO_KV，自定义域名见 wrangler.jsonc）
```