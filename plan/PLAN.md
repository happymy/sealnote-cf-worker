# memoV2 — CF Worker 备忘录 项目计划

> 最后更新：2026-12-11
> 目标：跑在 Cloudflare Workers 上的个人备忘录服务，KV 分片存储，E2E 加密，单用户登录，含分享/回收站/版本历史/备份等完整功能。
> 状态：**P1–P3 全部完成**；附件（R2）与 P4 按用户决定不做。

## 1. 已实现

### 架构

```
浏览器（内置单页 UI，E2E 加解密在本地 WebCrypto 完成）
   │  HTTP / JSON API（Authorization: Bearer <token>）
Cloudflare Worker (src/index.ts)
Workers KV（绑定 MEMO_KV：索引键 + meta + 内容分片 + session + share）
```

- 无数据库、无第三方运行时依赖，只有 `wrangler`（devDependency）。
- 单 Worker 提供：JSON API、主应用 UI、分享只读页 `/s/{token}`、PWA 资源（manifest/sw/icon）。
- **E2E 零知识**：正文在浏览器用密码派生密钥 AES-GCM 加密后才上传，服务端只存密文（base64 的 iv+密文字节流），看不到明文。

### 变量与机密管理

全部在 `.env`（gitignore，dotenv 格式），`wrangler.jsonc` 用 `secrets.required` 声明；线上 secret 由 `scripts/setup.mjs` 生成并推送（幂等，不覆盖已有值）：

| 变量 | 用途 | 类型 |
|---|---|---|
| `AUTH_USER` | 登录账号（默认 admin） | secret/.env |
| `AUTH_PASSWORD` | 登录密码 | secret/.env |
| `MEMO_KEY` | 服务端加密旧格式用密钥（base64url 32B；E2E 后新数据不再依赖它） | secret/.env |
| `HIDDEN_PATH` | 隐藏分类入口路径段 | secret/.env |
| `HIDDEN_PASSWORD` | 隐藏分类密码（进入门槛 + 隐藏条目客户端加密密钥来源） | secret/.env |
| `MEMO_SALT` | **假密码**（变量名伪装成加密盐）：用它登录会清空全部条目/分享/会话后照常发 token，等同首次登录；须与 `AUTH_PASSWORD` 不同 | secret/.env |
| `WEBDAV_URL/USER/PASS` | WebDAV 备份（可选，留空则备份功能 400） | secret/.env |

改线上值：编辑 `.env` → `node scripts/setup.mjs`（推送 secret）→ `npm run deploy`。

### KV 存储布局（分片是为了存储更长的文档）

| 键 | 内容 |
|---|---|
| `index:memos` | JSON 数组：全部备忘录元数据（列表接口一次读取，无 N+1；缺失时自动从 kv.list 重建） |
| `memo:{id}/meta` | 单条元数据 JSON |
| `memo:{id}/{n}` | 内容分片，每片 ≤ **1 MiB**（E2E 时为密文字节流） |
| `memo:{id}/prev` + `memo:{id}/prevmeta` | 上一版快照（单版；>20 MiB 跳过） |
| `share:{token}/meta` + `share:{token}/{n}` | 分享快照（密文原样复制，免登录读取，带过期时间） |
| `session:{token}` | 登录会话（30 天 TTL，滑动续期；`lastSeen` 只作 5 分钟节流标记） |
| `device:{fp}` | 设备键（`SHA-256(IP+UA)` 指纹），30 分钟 TTL，登录点计数只 list 键名不读值 |

- Worker 内存约 128 MiB，读写整篇重组 → **单篇建议 ≤ 100 MB**（中文 ≈ 3000 多万字）。
- 免费档每次调用 1000 次 KV 操作：单次写入最多约 1000 片 ≈ 1 GiB。
- `index:memos` 读改写无锁（单用户场景，ponytail 注释已标；并发升级路径 = Durable Object）。

### 加密方案（E2E 为主）

- **新数据一律 E2E**：浏览器用登录密码经 PBKDF2-SHA256(100k, 固定 salt `memo-normal-v1`) 派生 AES-GCM-256 密钥；隐藏分类条目用隐藏密码派生（salt `memo-hidden-v1`）。密文 = base64(iv+ct)，服务端原样存分片。
- 同一密码在任何设备派生同一密钥（固定 salt），多端可解密。
- 旧格式兼容：meta.enc=`server`（MEMO_KEY/HIDDEN_PASSWORD 服务端加密）仍可读；API 直连客户端不带 enc 且服务端有 MEMO_KEY 时走服务端加密。
- meta 只存 IV/enc 标记，**密钥、密码、隐藏路径均不入库**。

### 功能清单

- **登录鉴权**：单用户；`POST /api/login` → token；session 存 KV 30 天；未登录 401。**注销按钮**（删服务端 session）+ **会话只存页面内存**（token/派生密钥不落任何存储：刷新、Ctrl+Shift+T 恢复标签页、重开浏览器、关标签页都要重新登录）。
- **多端登录提示**：允许多点同时登录；UI 顶部横条常驻显示 `GET /api/sessions` 的登录点数（`device:{fp}` 键数量，`fp=SHA-256(IP+UA)`，30 分钟 TTL、`checkAuth` 节流续期；1 个绿色、多个红色，不可关闭，30s / 切回页面刷新）。刷新与多标签不会顶高数字，关页约 30 分钟后掉出。
- **假密码**：`MEMO_SALT`（变量名伪装成加密盐）命中即 `wipeAll` 清空 `index:memos`/`memo:`/`share:`/`session:`/`rl:` 前缀，再照常发 token → 使用者看到一个干净的空库。不提示、不回滚；仅 WebDAV 备份可救。
- **分类与隐藏分类**：meta.category 自定义文本 + 列表过滤；隐藏条目只能从 `/<HIDDEN_PATH>` 进入，且需 `HIDDEN_PASSWORD`（API 头 `X-Memo-Path` + `X-Hidden-Password`，错则 403）；隐藏模式 UI 弹密码卡。**门槛覆盖隐藏条目的全部操作**：列表、读、改、删、恢复、彻底删除、版本回滚、分享，以及回收站（`/api/trash?hidden=1`）；反向也拦——把普通条目 `PUT` 成 `hidden:true` 同样要隐藏头，防止普通登录越界。**跨分类移动必须带新内容**：正文用当前分类密钥加密（普通/隐藏密钥不同），只改 `hidden` 会得到解不开的条目，服务端直接 400。
- **Markdown**：正文支持 MD；「预览 MD」客户端渲染（marked + DOMPurify，**由 Worker 自托管 `/vendor/*`**，无第三方 CDN；加载失败退化为纯文本）；分享页同样渲染。
- **分享（单次密钥）**：编辑器内分享按钮（可选天数，默认 7）→ 客户端生成**随机一次性密钥**重新加密当前内容上传为快照（服务端只见这份密文）；免登录只读页 `/s/{token}`；链接带 `#k=<一次性密钥>` fragment——**泄露也只解这一条，不暴露仓库主密钥**；密钥只存当前页面内存，刷新后重新生成；可撤销；过期自动失效（410）。非 e2e 旧格式仍走服务端复制+解密。
- **回收站**：删除进回收站（30 天懒清理），可恢复/彻底删除。
- **版本历史**：更新时快照上一版（单版 prev），「恢复上一版」一键回退。
- **置顶/收藏/标签**：pinned/favorite/tags 字段；列表置顶排序 + 📌⭐ 标记；标签逗号分隔输入，参与搜索。
- **搜索**：标题/分类/标签即时过滤（客户端）。正文全文检索受 E2E 限制（服务端看不到明文）——未做。
- **导出/导入**：全量导出 JSON（客户端解密后导出明文）；导入 JSON 追加（重新 E2E 加密）。
- **WebDAV 备份**：`POST /api/backup` 推送 `memo-v2-latest.json`（普通）/ `memo-v2-hidden.json`（隐藏，需隐藏头）；`POST /api/restore-backup` 拉回追加导入（导入到当前分类，不信任文件里的 hidden）。需配置 WEBDAV_*，单文件上限 60 MiB。
- **PWA**：manifest + service worker。SW 只缓存应用外壳（`/`、`/icon.svg`、`/icon-192.png`、`/favicon.ico`、`/manifest.webmanifest`、`/vendor/*`），API、分享页与隐藏分类入口一律走网络——避免缓存膨胀与串页。
- **自动保存**：编辑停顿 2s 自动 PUT；带 baseUpdatedAt 乐观锁，冲突 409 提示刷新。

### API

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/login` | 免 | `{user,password}` → `{token,expiresAt}`；**限流：同 IP 5 分钟内 10 次失败后 429**（成功清零） |
| POST | `/api/logout` | Bearer | 删 session |
| GET | `/api/sessions` | Bearer | 未过期登录点数 `{count}`（顶部横条用） |
| GET | `/api/memos` | ✅ | 列表（隐藏模式需 X-Memo-Path + X-Hidden-Password） |
| POST | `/api/memos` | ✅ | 新建 `{title?,content,category?,tags?,hidden?,pinned?,favorite?,enc?}` |
| GET/PUT/DELETE | `/api/memos/:id` | ✅ | 读 / 整体更新（baseUpdatedAt 乐观锁，409 冲突）/ 软删除进回收站；隐藏条目需隐藏头 |
| GET | `/api/trash` | ✅ | 回收站列表（`?hidden=1` 需隐藏头，按分类分组） |
| POST | `/api/memos/:id/restore` | ✅ | 从回收站恢复 |
| DELETE | `/api/memos/:id/permanent` | ✅ | 彻底删除 |
| POST | `/api/memos/:id/restore-prev` | ✅ | 恢复上一版 |
| POST | `/api/memos/:id/share` | ✅ | 创建分享 `{ttlDays?}` → `{token,expiresAt,path}`；已有未过期则复用 |
| DELETE | `/api/memos/:id/share` | ✅ | 撤销分享 |
| GET | `/api/share/:token` | 免 | 只读内容（E2E 返回密文，客户端用 #k 解密） |
| POST | `/api/backup` | ✅ | 推送 WebDAV（`?hidden=1` 需隐藏头，分文件） |
| POST | `/api/restore-backup` | ✅ | 从 WebDAV 恢复（追加；`?hidden=1` 同上） |

写入边界：正文 20 MiB、标题 300 字、分类 64 字、标签 20 个×40 字；`hidden`/`pinned`/`favorite` 必须布尔，否则 400（防 `index:memos` 被撑爆）。

页面：`/` 主应用；`/<HIDDEN_PATH>` 隐藏模式；`/s/{token}` 分享只读页；`/manifest.webmanifest`、`/sw.js`、`/icon.svg`、`/icon-{180,192,512}.png`、`/icon-maskable.png`、`/favicon.ico` PWA 与图标。

### 安全基线（2026-12-12 全面审计）

- HTML 响应带 `Content-Security-Policy`（脚本仅 self + Cloudflare Insights，**无第三方 CDN**；`img-src` 仅 self/data，禁外链图片防渲染时向第三方发请求；`base-uri`/`form-action` 锁 self；connect-src 仅 Insights）、`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy`（关定位/摄像头/麦克风等）、`Cross-Origin-Opener-Policy`/`Cross-Origin-Resource-Policy: same-origin`、页面与 API 均 `Cache-Control: no-store`。
- 密码/隐藏密码/隐藏路径比较为常量时间（防时序侧信道）。
- 登录限流（见上）；session token 为双 UUID（≈244 bit 熵）。
- 类型与长度校验（`LIMITS`）：标题/分类/标签/正文超限或 `hidden`/`pinned`/`favorite` 非布尔一律 400，避免 `"true"` 之类的值把条目写进"两个列表都查不到"的状态，也避免索引撑爆。
- id 与分享 token 一律先过 UUID 正则再拼 KV 键，且不做 URL 解码（避开 `URIError` 与键污染）。
- 备份/恢复按分类分文件，隐藏分类那份需隐藏门槛——普通登录无法导出或写入隐藏条目。
- 恢复备份限制 500 条 / 单条 28 MiB（base64），`data` 非字符串或 base64 非法时跳过该条而不是整体失败。
- URL fragment（#k 密钥）不进 HTTP 请求 → 服务端/Cloudflare 日志不见密钥；浏览器 Referer 默认不带 fragment。
- 渲染路径：列表/toast 用 textContent；Markdown 经 marked + DOMPurify（自托管，加载失败只渲染纯文本——无未消毒 HTML 缺口）；注入的 `HIDDEN_PATH` 转义 `<` 防 `</script>` 逃逸。
- 回收站过期清理在列表与回收站两个入口都会执行。

### 部署步骤

```bash
npm install
node scripts/setup.mjs   # 生成/补全 .env 机密变量并推送线上 secret
npm run dev              # 本地开发（读 .env）
npm run check            # API 安全边界回归（37 项）
npm run e2e              # UI 回归（真实 Chromium，24 项）
npm run icons            # 从 ICON_SVG 重生成 src/icons.ts（favicon + PWA 位图）
npm run deploy           # 部署
```

- KV 命名空间 `MEMO`（id `7598867d41e64e0493d7ebcfb1659256`）。
- 已部署：自定义域名见 `wrangler.jsonc` routes（按项目规则不写入本文档）；workers.dev 本机直连被 DNS 污染。

## 2. 参考的开源项目（2026-12-11 社区调研）

| 项目 | 借鉴点 |
|---|---|
| [love-ztm/cf-edge-notes](https://github.com/love-ztm/cf-edge-notes) | E2E（密码=仓库密钥）、分享+过期+撤销、回收站、标签、WebDAV 定时备份 —— 功能面主要参照 |
| [ml4den/gonenote](https://github.com/ml4den/gonenote) | KV 零知识加密：密钥进 URL fragment —— 分享链接 #k 方案来源 |
| [homielab/noteflare](https://github.com/homielab/noteflare) | KEK/DEK 分层、恢复码概念 |
| [taoyadev/protected-text](https://github.com/taoyadev/protected-text) | 版本历史（本项目简化为单版 prev） |
| [azu/memory-note](https://github.com/azu/memory-note) | token 鉴权模式 |
| [linaut/Cloudflare-notepad](https://github.com/linaut/Cloudflare-notepad) | 自动保存 |
| [bestK/anynote](https://github.com/bestK/anynote) | marked+DOMPurify+国内镜像 CDN |
| [souvenp/memos-worker](https://github.com/souvenp/memos-worker) | 分享链接+过期设计 |

## 3. 已知限制与风险

- **KV 免费档**：10 万读/天、1000 写（不同键）/天、同键 1 写/秒。个人使用够用；自动保存频繁 PUT 会增加写次数。
- **KV 最终一致性**：list 可能短暂滞后；写后 UI 直接用返回 meta 更新（已缓解）。索引键读改写无锁，多端并发写可能丢更新（单用户可接受）。
- **E2E 的代价**：服务端看不到明文 → 正文全文检索未做（只有标题/分类/标签搜索）；MEMO_KEY 丢失不影响新数据（密钥来自登录密码），但**忘记登录密码 = 全部旧条目无法解密**（固定 salt 派生，无恢复码——P4 不做）。
- **换登录密码 = 换密钥**：旧条目需带旧密码重新保存才能解密（无轮换工具——P4 不做）。
- **分享链接含 #k 密钥**：拿到链接即拿到内容（fragment 不进服务器日志，但会随浏览器历史存在）。有效期默认 7 天。
- **版本历史仅一版**：>20 MiB 的备忘录不快照。
- **PUT 乐观锁**：冲突时 409 要求手动刷新，无自动合并。
- **WebDAV 备份为手动触发**：Cron 定时备份未做（P3 列表内，按最小实现只做了按钮）。

## 4. 功能规划状态

### P1 — 全部完成 ✅
- [x] 鉴权（单用户登录 + session）
- [x] 列表索引键（index:memos，含重建逻辑）
- [x] HTTPS/自定义域

### P2 — 全部完成 ✅
- [x] 分享（快照、过期、撤销、免登录只读页、E2E #k fragment）
- [x] E2E 零知识加密（客户端 WebCrypto，服务端存密文）
- [x] Markdown 渲染
- [~] 搜索：标题/分类/标签已做；正文全文检索受 E2E 限制未做

### P3 — 完成 ✅
- [x] 回收站（30 天懒清理、恢复、彻底删除）
- [x] 置顶/收藏/标签（多标签字段 + 过滤排序）
- [x] 版本历史（单版 prev + 恢复）
- [x] 导出/导入 JSON
- [x] WebDAV 备份/恢复（手动触发）
- [x] PWA（manifest + SW 离线应用壳）
- [x] 自动保存（2s 防抖 + 乐观锁冲突提示）
- [x] 多设备同步冲突（baseUpdatedAt → 409）
- ~~附件/图片（R2）~~ 不做（用户决定）

### P4 — 不做（用户决定）
密钥轮换、恢复码、多用户/多 vault、AI 摘要/语义搜索、OpenAPI/API key。

## 5. 文件结构

```
memoV2-cf-worker/
├── AGENTS.md              # 项目规则
├── plan/PLAN.md           # 本文件
├── package.json
├── wrangler.jsonc         # Worker 配置 + KV 绑定 + secrets.required
├── .env                   # 全部变量与机密（gitignore；.env.example 为模板）
├── scripts/
│   ├── setup.mjs          # 生成/补全 .env + 推送线上 secret
│   └── icons.mjs          # ICON_SVG → src/icons.ts（favicon 与 PWA 位图）
└── src/
    ├── index.ts           # Worker：路由、索引、分片读写、E2E 兼容、分享、回收站、版本、备份
    ├── ui.ts              # UI_HTML / SHARE_HTML / SW_JS / MANIFEST_JSON / ICON_SVG
    └── icons.ts           # 生成物：favicon.ico 与各尺寸 PNG（base64）
```