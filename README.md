# 备忘录 · 隐私优先的自托管笔记

一个跑在 Cloudflare Workers 上的单用户备忘录。**正文在浏览器里加密后才上传**，服务端只存密文；没有第三方分析、没有账号体系、没有社交功能。数据只在你的 KV 和你的浏览器里。

```
浏览器 ──AES-GCM 密文──> Worker ──密文分片──> Cloudflare KV
   ↑ 密钥由登录密码 PBKDF2 派生，只存在于当前页面的内存
```

## 隐私与安全模型

### 服务端能看到什么

| 数据 | 服务端是否可见 | 说明 |
|---|---|---|
| 正文 | ❌ 不可见 | 新条目为客户端 AES-GCM 加密，服务端只有密文分片 |
| 标题 / 分类 / 标签 | ✅ 可见（明文） | 列表索引需要，无法加密后检索 |
| 登录密码 | ❌ 不可见 | 只用于比对，不入库、不落日志 |
| 派生密钥 | ❌ 不可见 | 只存在于浏览器内存，刷新即丢 |
| 隐藏分类密钥 | ❌ 不可见 | 由 HIDDEN_PASSWORD 在浏览器派生，服务端只校验密码本身 |
| 分享密钥 | ❌ 不可见 | 在 URL fragment（`#k=`），**不随 HTTP 请求发送** |

> **如实说明**：加密的是正文，不是元数据。标题、分类、标签是明文存储，这是"列表一次读取、服务端可检索"的代价。介意的话把敏感信息放在正文里，标题用中性词。

> **旧格式兼容**：早期条目为服务端加密（`enc=server`，密钥为 `MEMO_KEY`）。这类条目服务端可以解密，安全边界退化为"信任 Cloudflare 与本项目代码"。新写入的条目一律走客户端加密。

### 具体措施

- **零知识正文**：浏览器用 `PBKDF2-SHA256(登录密码, 100k 次)` 派生 AES-256-GCM 密钥；服务端拿到的只有 `base64(iv + ciphertext)`。
- **分享用一次性密钥**：生成分享链接时，浏览器用随机 256 位密钥重新加密当前内容上传快照。`#k` **只解这一条**，泄露也不暴露仓库主密钥；撤销/过期即失效。
- **密钥不进日志**：`#k` 在 fragment 里，浏览器不会把它放进 HTTP 请求，因此 Worker 日志、Cloudflare 日志、CDN 的 Referer 都看不到。分享页解密成功后还会把 `#k` 从地址栏抹掉。
- **隐藏分类双门槛**：入口路径 `/ <HIDDEN_PATH>` + 密码。命中隐藏条目时，**读、改、删、分享、回收站**全部要求 `X-Memo-Path` + `X-Hidden-Password`（常量时间比较），普通登录无法越界。
- **防爆破**：同一 IP 5 分钟内 10 次登录失败后返回 429（成功即清零）。
- **多端同时登录**：同一账号可在多处登录，页面顶部常驻横条显示当前登录点数（1 个绿色，多个红色，不可关闭），每 30 秒与页面切回时刷新。点数按 `IP + UA` 指纹统计（`device:{fp}` 键，30 分钟 TTL，每次请求节流续期），所以刷新、多标签、重启浏览器都不会把数字顶上去，关掉页面约 30 分钟后自然掉出。
- **假密码（`MEMO_SALT`）**：用一个伪装成"加密盐"的变量存放。用它登录与正常登录表现完全一致（同样拿 token、同样进入列表），但服务端会先销毁全部条目、分享与其它会话，再发新会话——对使用者而言就像账号被重置回初始状态。不提示、不可撤销。
- **会话**：token 为双 UUID（约 244 位熵）；服务端 KV 30 天自动过期；客户端 **只存在页面内存里**——刷新、Ctrl+Shift+T 恢复标签页、重开浏览器、关标签页都要重新登录。代价是每次 F5 需重新输密码。
- **安全响应头**：`Content-Security-Policy`（脚本只允许 self 与 Cloudflare 边缘注入的 Insights 域名，无任何第三方 CDN；`img-src` 只允许 self 与 data:，`base-uri`/`form-action` 锁 self）、`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`（跨域只发 origin）、`Cache-Control: no-store`（API 与页面永不被缓存）、`frame-ancestors 'none'`（禁止被嵌入）、`Permissions-Policy`（关掉定位/摄像头/麦克风等）、`Cross-Origin-Opener-Policy`/`Cross-Origin-Resource-Policy: same-origin`。
- **渲染**：所有用户内容走 `textContent`；Markdown 预览经 `marked` + `DOMPurify` 清洗，两个库由 Worker 自托管（`/vendor/*`）——**页面不向任何第三方发请求**。

### 不收集什么

- 没有自己的统计脚本、没有 Cookie、没有指纹、没有错误上报。
- 前端不加载任何第三方资源：Markdown 依赖与图标全部由 Worker 自己返回。
- 部署在 Cloudflare 上，Cloudflare 边缘仍会看到请求元数据（IP、时间、路径），并可能注入其站点分析脚本——这是平台的既成事实，本项目无法关闭或删除。

## 功能

- **编辑**：Markdown 编辑与预览、自动保存（1.5 秒防抖、内容未变只提交元数据）、`Ctrl+S` 保存、`Ctrl+Enter` 预览、`/` 聚焦搜索、`Esc` 关闭。
- **组织**：置顶、收藏、分类、标签、搜索、单版历史回滚。
- **回收站**：软删除，30 天后懒清理（下次访问列表时真正删除）。
- **隐藏分类**：独立入口 + 独立密码 + 独立加密密钥，普通列表完全不可见。
- **分享**：免登录只读链接，可选 1–365 天，可撤销，过期返回 410。
- **数据自由**：JSON 导出/导入（**导出的正文为解密后明文**，请自行保管）；可选 WebDAV 备份（密文原样上传，密钥不上传）。
- **PWA**：可安装，离线打开外壳（内容仍需联网与登录）。
- **登录点横条**：页面顶部常驻，显示当前登录点数，多端在线时变红提醒（不可关闭）。
- **假密码**：用一个像加密盐的变量存另一套密码，输入即静默销毁全部条目，表现等同首次登录。

## 架构

单 Worker + 单 KV 命名空间。

```
GET  /                      主应用
GET  /<HIDDEN_PATH>         隐藏分类入口
GET  /s/{token}             分享只读页
GET  /api/*                 JSON API
GET  /manifest.webmanifest   PWA
GET  /sw.js                  Service Worker
GET  /favicon.ico            favicon（32×32）
GET  /icon.svg               SVG 图标（源图）
GET  /icon-180.png           apple-touch-icon
GET  /icon-{192,512}.png     PWA 图标
GET  /icon-maskable.png      PWA maskable 图标
GET  /vendor/marked.js      自托管 Markdown 依赖（marked）
GET  /vendor/purify.js      自托管 Markdown 依赖（DOMPurify）
```

KV 键布局：

| 键 | 内容 |
|---|---|
| `index:memos` | 全部元数据数组（列表一次读取） |
| `memo:{id}/meta` | 单条元数据 |
| `memo:{id}/{n}` | 内容分片，每片 1 MiB（支持超长文档） |
| `memo:{id}/prev`、`/prevmeta` | 上一版内容 |
| `session:{token}` | 会话（30 天 TTL） |
| `share:{token}/meta`、`/{n}` | 分享快照 |

> 分片存在的理由是**长文档**，不是为了性能：KV 单值上限 25 MiB，切成 1 MiB 后可以并行读写。

## 部署

```bash
npm install                   # 同时装 marked/dompurify（构建时内联为 /vendor/*）
cp .env.example .env          # 或直接跑下面的 setup 生成随机值
node scripts/setup.mjs        # 生成缺失的密钥并推送为 Worker secret（幂等）
npm run dev                   # 本地 http://127.0.0.1:8787（dev/deploy 前自动生成 src/vendor）
npm run deploy                # 部署
```

`wrangler.jsonc` 里需要改：`kv_namespaces[0].id`（你自己的 KV 命名空间）与 `routes`（你自己的域名，可删掉走 workers.dev）。

变量全部在 `.env`（已 gitignore），并由 `wrangler.jsonc` 的 `secrets.required` 声明：

| 变量 | 作用 |
|---|---|
| `AUTH_USER` / `AUTH_PASSWORD` | 登录账号密码 |
| `HIDDEN_PATH` | 隐藏分类入口路径段 |
| `HIDDEN_PASSWORD` | 隐藏分类密码（同时派生其加密密钥） |
| `MEMO_KEY` | 旧格式（服务端加密）条目用的 32 字节密钥 |
| `MEMO_SALT` | 伪装成加密盐：实为**假密码**，用该密码登录会销毁全部条目。生成自 `setup.mjs`，须与 `AUTH_PASSWORD` 不同 |
| `WEBDAV_URL` / `WEBDAV_USER` / `WEBDAV_PASS` | 可选备份目标，留空则关闭 |

改线上配置 = 改 `.env` → `node scripts/setup.mjs` → `npm run deploy`。**不要**直接 `wrangler secret put`，否则 `.env` 与线上会不一致。

### 本地验证

```bash
npm run dev      # 一个终端
npm run check    # 安全边界回归：鉴权/隐藏门槛/类型与长度校验/非法 id/分享 token（37 项）
npm run e2e      # 真实 Chromium 跑 UI 全流程（24 项）
npm run icons    # 改了 ICON_SVG 后重新生成 favicon.ico 与各尺寸 PNG 到 src/icons.ts
```

`scripts/api-check.mjs` 只发 HTTP 请求，覆盖：未登录 401、错误密码 401、登录体过大 413、`hidden`/`pinned` 传错类型 400、标题/标签超长 400、非 UUID id 与非法百分号编码 404、普通登录访问隐藏条目/列表/回收站/备份全部 403、分享 token 非 UUID 404、跨分类改 `hidden` 不带内容 400、登录点计数增减、假密码登录后数据与旧会话被清空。会创建并清理少量数据，同样只允许本地地址。**用例末尾会用 `MEMO_SALT` 登录，等于清空该实例的全部数据**（本地无所谓，别指向线上）。

`scripts/e2e.mjs` 覆盖登录、新建、自动保存、Markdown 渲染、切换条目、分享与只读页解密、注销、刷新回登录页、隐藏分类、移动端布局。**它会永久删除目标实例的所有备忘录**，因此只允许本地地址；`BASE` 指向别处需显式设 `E2E_ALLOW_DESTRUCTIVE=1`。浏览器缺失时用 `CHROME_EXE` 指定。

## 主要 API

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/login` | — | `{user,password}` → `{token,expiresAt}`；同 IP 限流 |
| POST | `/api/logout` | Bearer | 删除服务端会话 |
| GET | `/api/sessions` | Bearer | 当前未过期的登录点数 `{count}` |
| GET | `/api/memos` | Bearer | 列表；`?hidden=1` 需隐藏头 |
| POST | `/api/memos` | Bearer | 新建（`hidden:true` 需隐藏头） |
| GET/PUT/DELETE | `/api/memos/{id}` | Bearer | 读取/更新/软删除；隐藏条目需隐藏头 |
| DELETE | `/api/memos/{id}/permanent` | Bearer | 彻底删除 |
| POST | `/api/memos/{id}/restore` | Bearer | 从回收站恢复 |
| POST | `/api/memos/{id}/restore-prev` | Bearer | 回滚到上一版 |
| POST/DELETE | `/api/memos/{id}/share` | Bearer | 创建/撤销分享 |
| GET | `/api/share/{token}` | — | 分享内容（免登录，过期 410） |
| GET | `/api/trash` | Bearer | 回收站（`?hidden=1` 需隐藏头） |
| POST | `/api/backup`、`/api/restore-backup` | Bearer | WebDAV 备份/恢复；`?hidden=1` 需隐藏头，普通与隐藏分类分文件存放 |

更新用 `baseUpdatedAt` 做乐观锁，冲突返回 409 并附最新元数据。

写入边界（服务端强制，`src/index.ts` 的 `LIMITS`）：正文上传字符串 ≤ 20 MiB（E2E 加密后是 base64，约对应 15 MiB 明文），标题 ≤ 300 字，分类 ≤ 64 字，标签 ≤ 20 个、每个 ≤ 40 字；`hidden`/`pinned`/`favorite` 必须是布尔值，否则 400。这是为了防止超长字段把 `index:memos`（KV 单值 25 MiB）写满导致所有写入失败。

## 已知限制

- **标题/分类/标签明文**（见上），务必把敏感信息写进正文。
- **索引读改写无锁**：多端同时写可能丢一次索引更新（单用户场景可接受；升级路径是 Durable Object）。
- **导出/导入是明文**：导出的 JSON 里正文是解密后的文本。
- **备份是密文**：WebDAV 上只有密文分片，但没有恢复工具就只是归档；恢复走 `/api/restore-backup`。备份按分类分文件（`memo-v2-latest.json` / `memo-v2-hidden.json`），隐藏分类那份必须有隐藏密码才能备份或恢复。
- **Markdown 不显示外链图片**：CSP 的 `img-src` 只允许 `self` 与 `data:`，`![](https://…)` 会被浏览器拦下（显示破图）。这是为了守住“渲染时不向任何第三方发请求”。
- **刷新要重新登录**：会话与密钥只存内存，F5、恢复标签页、重开浏览器都会回到登录页（自动保存已落盘，内容不丢；但刷新瞬间未保存的按键会丢）。
- **登录点数是近似值**：按 `IP + UA` 指纹统计。同一 WiFi 下同型号同浏览器（UA 相同）会被并成一个点，属漏报；关掉页面后要等约 30 分钟（`device:` 键 TTL）才从计数里消失，属误报。
- **不能跨分类搬正文**：正文用当前分类的密钥加密（普通与隐藏密钥不同），所以 `PUT` 改 `hidden` 必须同时提交 `content` 重新加密，否则返回 400。客户端导入/导出就是按"重新加密"实现的。
- **假密码不可误触**：`MEMO_SALT` 一旦被输入就会真删全部条目（仅 WebDAV 备份可救）。它故意与正常登录无法区分，所以没有二次确认。
- **不做**：多用户、附件/图片存储、密钥轮换与恢复码、公开 API。换登录密码后旧条目需重新保存一次才能用新密钥加密。

## 许可

[MIT](LICENSE) © 2026 xzb2022。可自由使用、修改、分发，保留版权与许可声明即可；软件按"现状"提供，不附带任何担保。

自建实例请自行保管好 `.env` 与 secret（`AUTH_PASSWORD`、`HIDDEN_PASSWORD`、`MEMO_SALT`、`MEMO_KEY`）：它们既是登录凭证，也是正文加密密钥的来源，丢失后数据无法恢复。
