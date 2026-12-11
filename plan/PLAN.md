# memoV2 — CF Worker 备忘录 项目计划

> 最后更新：2026-12-11
> 目标：跑在 Cloudflare Workers 上的个人备忘录服务，KV 分片存储，支持加密，后续扩展分享等功能。

## 1. 已实现

### 架构

```
浏览器（内置单页 UI）
   │  HTTP / JSON API
Cloudflare Worker (src/index.ts)
   │  WebCrypto：AES-GCM-256（密钥 = secret MEMO_KEY，部署时生成）
Workers KV（绑定 MEMO_KV，分片存储）
```

- 无数据库、无第三方运行时依赖，只有 `wrangler`（devDependency）。
- 单 Worker 同时提供 API 和静态页面（`GET /` 返回内置 HTML）。
- 机密变量：`MEMO_KEY`（普通条目加密密钥）、`HIDDEN_PATH`（隐藏分类入口路径）、`AUTH_USER`（登录账号）、`AUTH_PASSWORD`（登录密码）、`HIDDEN_PASSWORD`（隐藏分类密码，参与加密），均部署时生成、存 secret、**不入库**，全部在 `.env` 管理。本地开发用 `.env`（`secrets.required` 声明），生成/推送脚本 `scripts/setup.mjs`。
- 鉴权：单用户。登录后发随机 token，session 存 KV（`session:{token}`，30 天），请求带 `Authorization: Bearer <token>`；未登录 401。

### KV 分片存储布局

| 键 | 内容 |
|---|---|
| `memo:{id}/meta` | JSON 元数据：id、title、category、hidden、createdAt、updatedAt、encrypted、chunks、iv |
| `memo:{id}/{n}` | 第 n 个内容分片（n 从 0 开始），每片 ≤ **1 MiB** |

- **分片是为了存储更长的文档**：KV 单值上限 25 MiB，分片（每片 1 MiB）让长文档可写入并高效读写：
  - 控制单次 Worker 调用的 KV 操作数（免费档 1000 次/调用）；
  - 大文档分片并行读写、删除时按 `meta.chunks` 精确清理；
  - 避免超大值反复整体重写。
- 空内容 = 0 个分片（`chunks: 0`）。
- id 用 `crypto.randomUUID()`。

### 加密方案（部署时生成密钥）

- 普通条目：密钥 `MEMO_KEY`（部署时生成，secret/.env，32 字节 base64url），AES-GCM-256，每条随机 IV。
- 隐藏分类条目：密钥由 `HIDDEN_PASSWORD`（secret）经 PBKDF2-SHA256 派生，同样 AES-GCM-256。
- meta 只存 IV，**密钥/密码均不入库**。
- 未配置密钥时退化为明文（meta.encrypted=false），读取返回 `needKey: true`。
- 密钥缓存于 Worker isolate（importKey/派生一次）。
- ⚠️ 局限：Worker 端解密意味着服务端能看到明文（非零知识）。升级为 E2E 见 §4 P2。
- 换密钥 = 换一把锁：旧密文需带旧密钥重存（暂未做密钥轮换工具，P4 已决定不做）。

### 分类与隐藏分类

- meta 含 `category`（自定义文本，列表页可按分类过滤）与 `hidden`（布尔）。
- **隐藏分类只能从部署时生成的路径进入**：`/<HIDDEN_PATH>`（路径存 secret，不入库）。该路径渲染隐藏模式 UI（服务端注入 `HIDDEN=true`）。
- **进入隐藏分类还需单独密码** `HIDDEN_PASSWORD`（secret，参与加密，不入库）：
  - UI 先弹密码卡（sessionStorage 记住当次会话），密码经 `X-Hidden-Password` 头随请求发送；
  - API：`GET /api/memos?hidden=1` 需同时带 `X-Memo-Path: <HIDDEN_PATH>` 与 `X-Hidden-Password: <HIDDEN_PASSWORD>`，任一不符 403；
  - **隐藏分类内容用 HIDDEN_PASSWORD 派生密钥加密**（PBKDF2-SHA256 100k，固定 salt，isolate 内缓存）；普通分类内容用 `MEMO_KEY`。解密时按 meta.hidden 选择密钥。
  - 隐藏模式下新建/更新的条目自动 `hidden=true`（即用隐藏密钥加密）。

### Markdown 渲染

- 正文支持 Markdown；UI「预览 MD」按钮客户端渲染：marked + DOMPurify（jsDelivr CDN，加载失败回退 jsdmirror 镜像，参考 anynote）。
- 渲染在浏览器完成，加密/解密流程不受影响。

### API

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/login` | 登录 `{user, password}` → `{token, expiresAt}`（唯一免鉴权接口） |
| GET | `/api/memos` | 列表（非隐藏，元数据，按 updatedAt 倒序） |
| GET | `/api/memos?hidden=1` | 隐藏分类列表，需 `X-Memo-Path` 头 |
| POST | `/api/memos` | 新建，body `{title?, content, category?, hidden?}` → 201 + meta |
| GET | `/api/memos/:id` | 读取（服务端用 MEMO_KEY 解密） |
| PUT | `/api/memos/:id` | 整体更新 `{title?, content, category?, hidden?}` |
| DELETE | `/api/memos/:id` | 删除 meta + 全部分片 |

页面：`/` 普通模式；`/<HIDDEN_PATH>` 隐藏分类模式。

### 部署步骤

```bash
npm install
node scripts/setup.mjs   # 生成/补全 .env 机密变量（MEMO_KEY、HIDDEN_PATH）并推送线上 secret；幂等，不覆盖已有值
npm run dev              # 本地开发（miniflare 模拟 KV，读 .env）
npm run deploy           # 部署到 Cloudflare
```

- KV 命名空间 `MEMO` 已创建并绑定（id `7598867d41e64e0493d7ebcfb1659256`，写在 wrangler.jsonc）。
- 已部署（2026-12-11）：
  - 自定义域名：见 `wrangler.jsonc` 的 routes（按项目规则，域名不写入本文档）
  - workers.dev：https://memo-v2.xzb2022.workers.dev（本机直连被 DNS 污染，需代理或其他网络）
- `.env` 存本地开发变量（gitignore）；线上 secret 已推送。

鉴权已实现（单用户登录 + Bearer token）。隐藏分类另有路径门槛（`X-Memo-Path` 头）。

## 2. 参考的开源项目（2026-12-11 社区调研）

| 项目 | 要点 | 可借鉴 |
|---|---|---|
| [love-ztm/cf-edge-notes](https://github.com/love-ztm/cf-edge-notes) | E2E 私人笔记，密码=独立仓库（vault），浏览器端 AES-GCM+PBKDF2(25 万次)，零框架单页，公开分享+过期+撤销，回收站，WebDAV 定时备份（Cron），全文搜索本地过滤 | **功能规划的主要参照**：分享、回收站、标签、备份、E2E 模式 |
| [homielab/noteflare](https://github.com/homielab/noteflare) | Argon2id + AES-GCM 浏览器端加密，KEK/DEK 两层密钥包裹，恢复码，Cloudflare Access 鉴权，免费档架构 | 密钥分层设计（DEK 包裹）、恢复码机制 |
| [ml4den/gonenote](https://github.com/ml4den/gonenote) | **纯 KV** 零知识加密便签：密钥在浏览器生成、放在 URL fragment，服务端只见密文；阅读计数/过期自毁 | KV 上做零知识加密的完整范式；分享链接「密钥进 fragment」方案 |
| [taoyadev/protected-text](https://github.com/taoyadev/protected-text) | 零知识加密笔记，保留最近 10 个加密版本，改密码，读写凭证分离 | 版本历史、改密码流程 |
| [azu/memory-note](https://github.com/azu/memory-note) | Workers KV 后端的可编程便签中间件，`MEMORY_NOTE_TOKEN` 查询参数鉴权，StorageAdapter 接口抽象 | 极简 token 鉴权模式 |
| [linaut/Cloudflare-notepad](https://github.com/linaut/Cloudflare-notepad) | 中文 Workers+KV 记事本：`FIXED_PASSWORD` secret 全局密码加密、自动保存、`?raw` 纯文本输出、移动端适配 | 自动保存、?raw 输出 |
| [bestK/anynote](https://github.com/bestK/anynote) | KV 笔记四视图（raw/html/md/gist），`LIST_PASSWD` 保护列表，国内 CDN 镜像 | Markdown 渲染、国内访问优化 |
| [souvenp/memos-worker](https://github.com/souvenp/memos-worker) | Workers+D1+R2+KV 笔记知识库：归档/置顶/收藏、附件上传 R2、公开分享链接（可过期） | 分享链接 + 过期设计、R2 附件 |

结论：本项目走「最小可用」路线（部署密钥服务端加密 + KV 分片），上述项目作为后续功能的实现参照，尤其 cf-edge-notes（功能面）与 gonenote（KV 零知识加密）。

## 3. 已知限制与风险

- **KV 免费档**：10 万读/天、1000 写（不同键）/天、同键 1 写/秒、1000 次操作/调用。个人备忘录够用；列表接口是 N+1 读（每条 meta 一次读），条目多了要加索引键（§4 P1）。
- **KV 最终一致性**：`kv.list` 可能短暂滞后于 `put`（新建后立即刷新列表可能看不到）。缓解：写后本地直接用返回的 meta 更新 UI（已如此实现）。
- **MEMO_KEY 丢失 = 数据全锁死**：密钥只在 secret/.env，无恢复码（P4 可加）。换密钥需重存全部条目（尚无轮换工具，P4）。
- **无 API 鉴权** → 已解决（单用户登录）。但密码比对为明文全等比较、token 存 KV，够用即可。
- **服务端加密非零知识**：Worker 运行时可见明文。
- **Markdown CDN 依赖**：marked/DOMPurify 走 jsDelivr（回退 jsdmirror）；加载失败时预览降级为 `<pre>` 纯文本。
- **PUT 整体覆盖**：无并发合并，多设备同时编辑后写覆盖先写。

## 4. 功能规划（按优先级）

### P1 — 上线前必须有

- [x] **鉴权**：已实现（单用户）。账号 `AUTH_USER`（默认 admin）与密码 `AUTH_PASSWORD` 都存 secret（`.env` / `wrangler secret`）；`POST /api/login` 校验后发随机 token，session 存 KV（`session:{token}`，30 天过期 + expirationTtl），后续请求带 `Authorization: Bearer <token>`，未登录一律 401。参考 memory-note 的 token 模式。
- [ ] **列表索引键**：维护 `index:memos` 有序索引（或按日期分桶键），避免 N+1 读。
- [x] **HTTPS/自定义域**：已绑定自定义域名（2026-12-11）。

### P2 — 核心价值

- [ ] **分享（只读链接）**：
  - `share:{token}` 键存「快照」：分享时把内容（密文或明文）复制一份到独立键，`share:{token}` → `{memoId, expiresAt, revoked}`；
  - 访问 `/s/{token}` 返回只读页面；过期/撤销即 404/410；
  - 加密笔记分享两种模式：a) 分享时输入分享密码（简单）；b) 零知识——密钥放链接 fragment（参考 gonenote），服务端永不见密钥；
  - 列表页显示「已分享」标记，可一键撤销。
- [ ] **E2E 零知识加密升级**：浏览器端 WebCrypto 加解密，服务端只存密文（参考 cf-edge-notes / gonenote / noteflare）。可与现有部署密钥模式共存：meta 加 `enc` 字段渐进迁移。
- [ ] **搜索**：标题+正文本地即时过滤（列表接口已返回全部元数据，正文可加 `?search=` 服务端过滤）；后续可做全文索引键。
- [x] **Markdown 渲染**：已实现（UI「预览 MD」，marked + DOMPurify + 镜像回退）。

### P3 — 体验完善

- [ ] **回收站**：删除先入 `trash:{id}`，30 天自动清理（Cron），可恢复（参考 cf-edge-notes）。
- [ ] **多标签 / 置顶 / 收藏**：已实现单分类（category）+ 隐藏分类；后续升级为多标签、置顶、收藏。
- [ ] **版本历史**：保留最近 N 个版本键 `memo:{id}/v:{ts}`（参考 protected-text：10 个版本）。
- ~~**附件/图片（R2）**~~：**不做**（用户决定）。
- [ ] **导出/导入**：单条导出 Markdown、全量导出 JSON/Markdown（参考 noteflare、inkstone）。
- [ ] **备份**：WebDAV 手动/定时备份，Cron 服务端执行（参考 cf-edge-notes、inkstone）。
- [ ] **PWA / 离线**：manifest + service worker，IndexedDB 离线缓存（参考 inkstone）。
- [ ] **自动保存**：编辑停顿 2s 自动 PUT（参考 linaut/Cloudflare-notepad）。
- [ ] **多设备同步与冲突**：updatedAt 乐观锁，冲突时提示合并。

### P4 — 可选（整体不做，用户决定）

- ~~密钥轮换工具~~、~~恢复码~~、~~多用户/多 vault~~、~~AI 摘要/语义搜索~~、~~OpenAPI/API key~~。

## 5. 容量（一条备忘录能存多少字）

- 理论上**无上限**：KV 键数无限，分片可持续增长。
- 实际约束：
  - Worker 内存约 128 MiB，读写时整篇重组 → **单篇建议 ≤ 100 MB**；
  - 免费档每次调用 1000 次 KV 操作 → 单次写入最多约 1000 片 ≈ 1 GiB；
  - 换算：中文（UTF-8 3 字节/字）100 MB ≈ 3000 多万字；英文 ASCII ≈ 1 亿字符。

## 5. 文件结构

```
memoV2-cf-worker/
├── AGENTS.md              # 项目规则
├── plan/PLAN.md           # 本文件
├── package.json
├── wrangler.jsonc         # Worker 配置 + KV 绑定（MEMO_KV）+ secrets.required
├── .env                   # 本地变量（gitignore；.env.example 为模板）
├── scripts/
│   └── setup.mjs          # 生成/补全 .env 机密变量 + 推送线上 secret
└── src/
    ├── index.ts           # Worker：路由 + 分片读写 + AES-GCM 加解密 + 隐藏分类门槛
    └── ui.ts              # 内置单页前端（字符串模板，模式注入）
```