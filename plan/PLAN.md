# memoV2 — CF Worker 备忘录 项目计划

> 最后更新：2026-12-11
> 目标：跑在 Cloudflare Workers 上的个人备忘录服务，KV 分片存储，支持加密，后续扩展分享等功能。

## 1. 已实现（v0.1）

### 架构

```
浏览器（内置单页 UI）
   │  HTTP / JSON API
Cloudflare Worker (src/index.ts)
   │  WebCrypto：PBKDF2-SHA256(100k) → AES-GCM-256
Workers KV（绑定 MEMO_KV，分片存储）
```

- 无数据库、无第三方依赖，只有 `wrangler`（devDependency）。
- 单 Worker 同时提供 API 和静态页面（`GET /` 返回内置 HTML）。

### KV 分片存储布局

| 键 | 内容 |
|---|---|
| `memo:{id}/meta` | JSON 元数据：id、title、createdAt、updatedAt、encrypted、chunks、salt、iv |
| `memo:{id}/{n}` | 第 n 个内容分片（n 从 0 开始），每片 ≤ **1 MiB** |

- 分片大小 `CHUNK_SIZE = 1 MiB`（src/index.ts 顶部常量）。
- KV 单值上限实为 25 MiB（官方文档确认），分片的目的不是绕上限，而是：
  - 控制单次 Worker 调用的 KV 操作数（免费档 1000 次/调用）；
  - 大备忘录分片可并行读写、删除时按 `meta.chunks` 精确清理；
  - 避免超大值反复整体重写（更新时只重写变化的分片数）。
- 空内容 = 0 个分片（`chunks: 0`）。
- id 用 `crypto.randomUUID()`。

### 加密方案（v0.1：服务端加密）

- 写入时带 `password` → PBKDF2-SHA256（100k 次迭代）从密码+随机 salt 派生 AES-GCM-256 密钥，加密正文后分片存储；salt/iv 存 meta（base64）。
- 读取时带密码 → 同法派生密钥解密；密码错误 AES-GCM 直接抛错（400 语义）。
- 不带密码写入 → 明文存储（meta.encrypted=false）。
- 加密的备忘录读取时不带密码 → 返回元数据 + `needPassword: true`，不返回正文。
- 每次写入都换新 salt/iv。
- 密码通过 `X-Memo-Password` 头或 `?password=` 查询参数传入。
- ⚠️ 局限：Worker 端解密意味着服务端能看到明文（非零知识）。升级为 E2E 见 §4 P2。

### API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/memos` | 列表（元数据，按 updatedAt 倒序） |
| POST | `/api/memos` | 新建，body `{title?, content, password?}` → 201 + meta |
| GET | `/api/memos/:id` | 读取（`?password=` 或 `X-Memo-Password`） |
| PUT | `/api/memos/:id` | 整体更新 `{title?, content, password?}`；加密条目必须带密码 |
| DELETE | `/api/memos/:id` | 删除 meta + 全部分片 |

### 部署步骤

```bash
npm install
npm run dev        # 本地开发（miniflare 模拟 KV）
npm run deploy     # 部署到 Cloudflare
```

- KV 命名空间 `MEMO` 已创建并绑定（id `7598867d41e64e0493d7ebcfb1659256`，写在 wrangler.jsonc）。
- 已部署（2026-12-11）：
  - 自定义域名：见 `wrangler.jsonc` 的 routes（按项目规则，域名不写入本文档）
  - workers.dev：https://memo-v2.xzb2022.workers.dev（本机直连被 DNS 污染，需代理或其他网络）

无 secret、无环境变量。v0.1 **无鉴权**——拿到 Worker URL 即可读写，公开使用前必须加鉴权（§4 P1）。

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

结论：本项目 v0.1 走「最小可用」路线（服务端加密 + KV 分片），上述项目作为后续功能的实现参照，尤其 cf-edge-notes（功能面）与 gonenote（KV 零知识加密）。

## 3. 已知限制与风险

- **KV 免费档**：10 万读/天、1000 写（不同键）/天、同键 1 写/秒、1000 次操作/调用。个人备忘录够用；列表接口是 N+1 读（每条 meta 一次读），条目多了要加索引键（§4 P1）。
- **KV 最终一致性**：`kv.list` 可能短暂滞后于 `put`（新建后立即刷新列表可能看不到）。缓解：写后本地直接用返回的 meta 更新 UI（已如此实现）。
- **PBKDF2 100k 迭代**：每次读加密条目都要派生一次密钥（几十 ms CPU）。条目多时可缓存派生密钥（按密码哈希做 key）。
- **无鉴权**：v0.1 公网裸奔，P1 必须解决。
- **服务端加密非零知识**：Worker 运行时可见明文。
- **PUT 整体覆盖**：无并发合并，多设备同时编辑后写覆盖先写。

## 4. 功能规划（按优先级）

### P1 — 上线前必须有

- [ ] **鉴权**：最简方案 `MEMO_TOKEN` secret + `Authorization: Bearer`（参考 memory-note）；或 Cloudflare Access（零代码，参考 noteflare）。多用户则升级为账号体系（参考 cfmemos：注册/登录/session 存 KV）。
- [ ] **列表索引键**：维护 `index:memos` 有序索引（或按日期分桶键），避免 N+1 读。
- [ ] **HTTPS/自定义域**：绑定自己的域，配缓存头。

### P2 — 核心价值

- [ ] **分享（只读链接）**：
  - `share:{token}` 键存「快照」：分享时把内容（密文或明文）复制一份到独立键，`share:{token}` → `{memoId, expiresAt, revoked}`；
  - 访问 `/s/{token}` 返回只读页面；过期/撤销即 404/410；
  - 加密笔记分享两种模式：a) 分享时输入分享密码（简单）；b) 零知识——密钥放链接 fragment（参考 gonenote），服务端永不见密钥；
  - 列表页显示「已分享」标记，可一键撤销。
- [ ] **E2E 零知识加密升级**：浏览器端 WebCrypto 加解密，服务端只存密文（参考 cf-edge-notes / gonenote / noteflare）。可与 v0.1 的服务端加密共存：meta 加 `enc: "server" | "e2e"` 字段渐进迁移。
- [ ] **搜索**：标题+正文本地即时过滤（列表接口已返回全部元数据，正文可加 `?search=` 服务端过滤）；后续可做全文索引键。
- [ ] **Markdown 渲染**：只读视图渲染 Markdown（参考 anynote：marked + DOMPurify，国内走镜像 CDN）。

### P3 — 体验完善

- [ ] **回收站**：删除先入 `trash:{id}`，30 天自动清理（Cron），可恢复（参考 cf-edge-notes）。
- [ ] **标签 / 置顶 / 收藏**：meta 加 tags/pinned 字段，列表按标签过滤。
- [ ] **版本历史**：保留最近 N 个版本键 `memo:{id}/v:{ts}`（参考 protected-text：10 个版本）。
- [ ] **附件/图片**：R2 存二进制，KV 只存引用（参考 souvenp/memos-worker、cf-edge-notes）。
- [ ] **导出/导入**：单条导出 Markdown、全量导出 JSON/Markdown（参考 noteflare、inkstone）。
- [ ] **备份**：WebDAV 手动/定时备份，Cron 服务端执行（参考 cf-edge-notes、inkstone）。
- [ ] **PWA / 离线**：manifest + service worker，IndexedDB 离线缓存（参考 inkstone）。
- [ ] **自动保存**：编辑停顿 2s 自动 PUT（参考 linaut/Cloudflare-notepad）。
- [ ] **多设备同步与冲突**：updatedAt 乐观锁，冲突时提示合并。

### P4 — 可选

- [ ] 多用户/多 vault（不同密码隔离仓库，参考 cf-edge-notes）。
- [ ] 恢复码（参考 noteflare 的 recovery code → 包裹 DEK）。
- [ ] AI 摘要/语义搜索（Workers AI，参考 inkstone）。
- [ ] REST API 文档（OpenAPI）与 API key。

## 5. 文件结构

```
memoV2-cf-worker/
├── plan/PLAN.md          # 本文件
├── package.json
├── wrangler.jsonc        # Worker 配置 + KV 绑定（MEMO_KV）
└── src/
    ├── index.ts          # Worker：路由 + 分片读写 + 加解密
    └── ui.ts             # 内置单页前端（字符串模板）
```