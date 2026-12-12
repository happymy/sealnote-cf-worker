import { UI_HTML, SHARE_HTML, SW_JS, MANIFEST_JSON, ICON_SVG } from "./ui";
import { FAVICON_ICO, ICON_180_PNG, ICON_192_PNG, ICON_512_PNG, ICON_512_MASK_PNG } from "./icons";
import MARKED_JS from "./vendor/marked.txt";
import PURIFY_JS from "./vendor/purify.txt";

export interface Env {
  MEMO_KV: KVNamespace;
  MEMO_KEY?: string; // base64url 32 字节 AES-256 密钥（secret），服务端加密旧格式用
  HIDDEN_PATH?: string; // 隐藏分类入口路径段（secret）
  AUTH_USER?: string; // 登录账号（secret/.env）
  AUTH_PASSWORD?: string; // 登录密码（secret/.env）
  HIDDEN_PASSWORD?: string; // 隐藏分类密码（secret/.env）
  MEMO_SALT?: string; // 伪装成加密盐：实为假密码，命中即销毁全部条目（secret/.env）
  WEBDAV_URL?: string; // WebDAV 备份地址（.env，可选）
  WEBDAV_USER?: string;
  WEBDAV_PASS?: string;
}

// KV 单值上限 25 MiB。分片是为了存储更长的文档：每片 1 MiB，
// 控制单次调用 KV 操作数，大文档并行读写。
const CHUNK_SIZE = 1 << 20;
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const DEVICE_TTL_S = 30 * 60; // 设备键 30 分钟没请求就从"登录点"里掉出去
const TRASH_TTL_MS = 30 * 24 * 3600 * 1000;
const PREV_MAX_BYTES = 20 * 1024 * 1024; // 超过此大小不做版本快照

type Enc = "e2e" | "server"; // e2e=客户端加密（content 为 base64 密文），server=服务端加密，缺省=明文

interface Session {
  expiresAt: string;
  lastSeen?: string; // 节流标记：超过 5 分钟才刷新 session 与设备键的 TTL
  fp?: string; // 设备指纹（IP + UA 哈希），对应 device:{fp} 键，用于统计登录点数
}

interface MemoMeta {
  id: string;
  title: string;
  category: string;
  tags: string[];
  hidden: boolean;
  pinned: boolean;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  enc?: Enc;
  chunks: number;
  iv?: string; // base64，仅 server 加密
  hasPrev?: boolean;
  share?: { token: string; expiresAt: string };
}

const metaKey = (id: string) => `memo:${id}/meta`;
const chunkKey = (id: string, n: number) => `memo:${id}/${n}`;
const prevKey = (id: string) => `memo:${id}/prev`;
const prevMetaKey = (id: string) => `memo:${id}/prevmeta`;
const INDEX_KEY = "index:memos";
const deviceKey = (fp: string) => `device:${fp}`;
const sessionKey = (token: string) => `session:${token}`;
const shareMetaKey = (token: string) => `share:${token}/meta`;
const shareChunkKey = (token: string, n: number) => `share:${token}/${n}`;

function b64(buf: Uint8Array): string {
  let s = "";
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlToBytes(s: string): Uint8Array {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  return unb64(b + "=".repeat((4 - (b.length % 4)) % 4));
}

let cached: { key: string; aes: CryptoKey } | null = null;
async function getAesKey(memoKey?: string): Promise<CryptoKey | null> {
  if (!memoKey) return null;
  if (cached && cached.key === memoKey) return cached.aes;
  const aes = await crypto.subtle.importKey("raw", b64urlToBytes(memoKey), { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
  cached = { key: memoKey, aes };
  return aes;
}

let hiddenCached: { pw: string; aes: CryptoKey } | null = null;
async function getHiddenKey(pw?: string): Promise<CryptoKey | null> {
  if (!pw) return null;
  if (hiddenCached && hiddenCached.pw === pw) return hiddenCached.aes;
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  const aes = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new TextEncoder().encode("memo-hidden-v1"), iterations: 100_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  hiddenCached = { pw, aes };
  return aes;
}

type Keys = { normal: CryptoKey | null; hidden: CryptoKey | null };

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 单条上限：防超长字段把 index:memos（KV 单值 25 MiB）写满导致全部写入失败
const LIMITS = { content: 20 << 20, title: 300, category: 64, tag: 40, tags: 20 };
const MAX_IMPORT_ITEMS = 500;
const MAX_IMPORT_BYTES = 28 << 20; // base64 相比原始字节有 4/3 膨胀

// 返回错误文案或 null。类型错误一律拒绝，避免 "true"/数字混进 meta
function checkBody(body: Record<string, unknown>): string | null {
  if (body.title !== undefined && (typeof body.title !== "string" || body.title.length > LIMITS.title))
    return `标题最多 ${LIMITS.title} 字`;
  if (body.category !== undefined && (typeof body.category !== "string" || body.category.length > LIMITS.category))
    return `分类最多 ${LIMITS.category} 字`;
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.length > LIMITS.tags) return `标签最多 ${LIMITS.tags} 个`;
    if (body.tags.some((t) => typeof t !== "string" || t.length > LIMITS.tag))
      return `每个标签最多 ${LIMITS.tag} 字`;
  }
  if (body.content !== undefined && (typeof body.content !== "string" || body.content.length > LIMITS.content))
    return "内容过大";
  for (const k of ["hidden", "pinned", "favorite"] as const) {
    if (body[k] !== undefined && typeof body[k] !== "boolean") return `${k} 必须是布尔值`;
  }
  if (body.enc !== undefined && body.enc !== "e2e" && body.enc !== "server") return "enc 非法";
  if (body.baseUpdatedAt !== undefined && typeof body.baseUpdatedAt !== "string") return "baseUpdatedAt 非法";
  return null;
}

// 隐藏分类的二次门槛：路径段 + 密码（均为 secret）。仅针对 hidden 条目生效。
function hiddenDenied(request: Request, env: Env): boolean {
  return (
    !safeEqual(request.headers.get("X-Memo-Path"), env.HIDDEN_PATH) ||
    !safeEqual(request.headers.get("X-Hidden-Password"), env.HIDDEN_PASSWORD)
  );
}

// 常量时间字符串比较（防时序侧信道；长度泄漏可接受）
function safeEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // img-src 只允许 self/data：Markdown 里的外链图片会被拦，避免渲染时向第三方发请求（IP/追踪）
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com https://static.cloudflareinsights.com; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "Permissions-Policy": "geolocation=(), camera=(), microphone=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const htmlResponse = (body: string) =>
  new Response(body, { headers: { ...SECURITY_HEADERS, "Cache-Control": "no-store" } });

// 位图图标在模块加载时解码一次，避免每个请求都 atob
const ICON_FILES: Record<string, { body: Uint8Array; type: string }> = {
  "/favicon.ico": { body: unb64(FAVICON_ICO), type: "image/x-icon" },
  "/icon-180.png": { body: unb64(ICON_180_PNG), type: "image/png" },
  "/icon-192.png": { body: unb64(ICON_192_PNG), type: "image/png" },
  "/icon-512.png": { body: unb64(ICON_512_PNG), type: "image/png" },
  "/icon-maskable.png": { body: unb64(ICON_512_MASK_PNG), type: "image/png" },
};

async function readMeta(kv: KVNamespace, id: string): Promise<MemoMeta | null> {
  return kv.get(metaKey(id), "json") as Promise<MemoMeta | null>;
}

async function writeChunks(kv: KVNamespace, prefix: string, bytes: Uint8Array, oldChunks: number): Promise<number> {
  const count = Math.ceil(bytes.length / CHUNK_SIZE);
  await Promise.all(
    Array.from({ length: count }, (_, n) => kv.put(`${prefix}/${n}`, bytes.subarray(n * CHUNK_SIZE, (n + 1) * CHUNK_SIZE) as unknown as ArrayBuffer)),
  );
  for (let n = count; n < oldChunks; n++) await kv.delete(`${prefix}/${n}`);
  return count;
}

async function readIndex(kv: KVNamespace): Promise<MemoMeta[] | null> {
  return kv.get(INDEX_KEY, "json") as Promise<MemoMeta[] | null>;
}

async function writeIndex(kv: KVNamespace, metas: MemoMeta[]): Promise<void> {
  await kv.put(INDEX_KEY, JSON.stringify(metas));
}

async function listKeys(kv: KVNamespace, prefix: string): Promise<string[]> {
  const names: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await kv.list({ prefix, cursor });
    for (const k of page.keys) names.push(k.name);
    if (page.list_complete) break;
    cursor = page.cursor;
  }
  return names;
}

// 活跃登录点数：按设备键（IP+UA 指纹）计数，只 list 键名、不读值。
// 设备键 30 分钟 TTL，由 checkAuth 节流续期，关页后自然掉出。僵尸 session 不再影响计数与开销。
async function countSessions(kv: KVNamespace): Promise<number> {
  const page = await kv.list({ prefix: "device:", limit: 1000 });
  return page.keys.length;
}

// 设备指纹：只用来合并同一浏览器的会话，不落库、不含可还原的身份信息
async function sessionFp(request: Request): Promise<string> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "";
  const ua = request.headers.get("User-Agent") ?? "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "\n" + ua));
  return b64(new Uint8Array(digest)).slice(0, 22);
}

// 按前缀清空；KV 单次 list 最多 1000 键且最终一致，循环到列不出为止
// shortcut: 最多 20 轮（约 2 万键），单用户场景远达不到
async function deletePrefix(kv: KVNamespace, prefix: string): Promise<void> {
  for (let round = 0; round < 20; round++) {
    const page = await kv.list({ prefix, limit: 1000 });
    if (!page.keys.length) return;
    for (let i = 0; i < page.keys.length; i += 20) {
      await Promise.all(page.keys.slice(i, i + 20).map((k) => kv.delete(k.name).catch(() => {})));
    }
  }
}

// 假密码登录：销毁全部条目、分享与其它会话（失败静默，不让调用方看出异常）
async function wipeAll(kv: KVNamespace): Promise<void> {
  await kv.delete(INDEX_KEY).catch(() => {});
  for (const prefix of ["memo:", "share:", "session:", "device:", "rl:"]) await deletePrefix(kv, prefix).catch(() => {});
}

// ponytail: 单用户场景，索引读改写无锁；并发多端同时写可能丢更新，升级路径=Durable Object
async function upsertIndex(kv: KVNamespace, meta: MemoMeta): Promise<void> {
  const idx = (await readIndex(kv)) ?? [];
  const i = idx.findIndex((m) => m.id === meta.id);
  if (i >= 0) idx[i] = meta;
  else idx.push(meta);
  await writeIndex(kv, idx);
}

async function removeFromIndex(kv: KVNamespace, id: string): Promise<void> {
  const idx = (await readIndex(kv)) ?? [];
  await writeIndex(kv, idx.filter((m) => m.id !== id));
}

// 索引缺失时从 kv.list 重建（如手工恢复 KV 后）
async function getIndexOrRebuild(kv: KVNamespace): Promise<MemoMeta[]> {
  const idx = await readIndex(kv);
  if (idx) return idx;
  const names = await listKeys(kv, "memo:");
  const ids = names.filter((n) => n.endsWith("/meta")).map((n) => n.slice(5, -5));
  const metas: MemoMeta[] = [];
  // 分批读，避免一次几百个并发子请求超限
  for (let i = 0; i < ids.length; i += 20) {
    const batch = await Promise.all(ids.slice(i, i + 20).map((id) => readMeta(kv, id)));
    metas.push(...batch.filter((m): m is MemoMeta => !!m));
  }
  await writeIndex(kv, metas);
  return metas;
}

// 懒清理超过回收站期限的条目；返回是否需要回写索引
async function purgeExpired(kv: KVNamespace, idx: MemoMeta[]): Promise<MemoMeta[]> {
  const now = Date.now();
  const kept: MemoMeta[] = [];
  for (const m of idx) {
    if (m.deletedAt && now - new Date(m.deletedAt).getTime() > TRASH_TTL_MS) {
      await deleteMemoKeys(kv, m);
      continue;
    }
    kept.push(m);
  }
  return kept;
}

async function deleteShareKeys(kv: KVNamespace, token: string): Promise<void> {
  const sm = (await kv.get(shareMetaKey(token), "json")) as { chunks?: number } | null;
  await kv.delete(shareMetaKey(token));
  for (let n = 0; n < (sm?.chunks ?? 0); n++) await kv.delete(shareChunkKey(token, n));
}

async function deleteMemoKeys(kv: KVNamespace, meta: MemoMeta): Promise<void> {
  await kv.delete(metaKey(meta.id));
  await Promise.all(Array.from({ length: meta.chunks }, (_, n) => kv.delete(chunkKey(meta.id, n))));
  await kv.delete(prevKey(meta.id));
  await kv.delete(prevMetaKey(meta.id));
  if (meta.share) await deleteShareKeys(kv, meta.share.token);
}

async function saveMemo(
  kv: KVNamespace,
  id: string,
  body: Record<string, unknown>,
  keys: Keys,
): Promise<{ meta: MemoMeta; conflict?: boolean }> {
  const old = await readMeta(kv, id);
  if (old && typeof body.baseUpdatedAt === "string" && body.baseUpdatedAt !== old.updatedAt) {
    return { meta: old, conflict: true };
  }
  const now = new Date().toISOString();
  const bool = (v: unknown, fallback: boolean | undefined): boolean =>
    typeof v === "boolean" ? v : (fallback ?? false);
  const hidden = bool(body.hidden, old?.hidden);
  const aesKey = hidden ? keys.hidden : keys.normal;
  const tags = Array.isArray(body.tags) ? (body.tags as unknown[]).filter((t) => typeof t === "string") : old?.tags ?? [];

  // 更新且提供了新内容时才快照旧版本（单版 prev，超过 PREV_MAX_BYTES 跳过）
  // 跨分类保存不写 prev：旧分片用另一个分类的密钥加密，回滚回来也解不开
  let prevWritten = false;
  if (body.content !== undefined && old && old.chunks > 0 && hidden === old.hidden) {
    const parts = await Promise.all(
      Array.from({ length: old.chunks }, (_, n) => kv.get(chunkKey(id, n), "arrayBuffer")),
    );
    let total = 0;
    for (const p of parts) total += p ? p.byteLength : 0;
    if (total > 0 && total <= PREV_MAX_BYTES) {
      const bytes = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        if (!p) continue;
        bytes.set(new Uint8Array(p), off);
        off += p.byteLength;
      }
      await kv.put(prevKey(id), bytes as unknown as ArrayBuffer);
      await kv.put(
        prevMetaKey(id),
        JSON.stringify({ enc: old.enc ?? null, iv: old.iv }),
      );
      prevWritten = true;
    }
  }

  const meta: MemoMeta = {
    id,
    title: typeof body.title === "string" ? body.title : (old?.title ?? ""),
    category: typeof body.category === "string" ? body.category : (old?.category ?? ""),
    tags,
    hidden,
    pinned: bool(body.pinned, old?.pinned),
    favorite: bool(body.favorite, old?.favorite),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    chunks: 0,
    hasPrev: !!old && (prevWritten || !!old.hasPrev),
  };

  const content = body.content as string | undefined;
  if (content !== undefined) {
    if (body.enc === "e2e") {
      // content 为客户端给的 base64(iv+密文)，存解码后的原始字节；读取时再 b64 返回
      meta.enc = "e2e";
      meta.chunks = await writeChunks(kv, `memo:${id}`, unb64(content), old?.chunks ?? 0);
    } else if (aesKey) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encBytes = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, new TextEncoder().encode(content)),
      );
      meta.enc = "server";
      meta.iv = b64(iv);
      meta.chunks = await writeChunks(kv, `memo:${id}`, encBytes, old?.chunks ?? 0);
    } else {
      meta.enc = undefined;
      meta.chunks = await writeChunks(kv, `memo:${id}`, new TextEncoder().encode(content), old?.chunks ?? 0);
    }
  } else {
    // 仅改元数据：保留原分片
    meta.enc = old?.enc;
    meta.iv = old?.iv;
    meta.chunks = old?.chunks ?? 0;
  }

  if (old?.share) meta.share = old.share;
  await kv.put(metaKey(id), JSON.stringify(meta));
  await upsertIndex(kv, meta);
  return { meta };
}

async function assembleBytes(kv: KVNamespace, prefix: string, chunks: number): Promise<Uint8Array> {
  const parts = await Promise.all(
    Array.from({ length: chunks }, (_, n) => kv.get(`${prefix}/${n}`, "arrayBuffer")),
  );
  let total = 0;
  for (const p of parts) total += p ? p.byteLength : 0;
  const bytes = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    if (!p) continue;
    bytes.set(new Uint8Array(p), off);
    off += p.byteLength;
  }
  return bytes;
}

async function decodeContent(kv: KVNamespace, prefix: string, meta: MemoMeta, keys: Keys): Promise<unknown> {
  const bytes = await assembleBytes(kv, prefix, meta.chunks);
  if (meta.enc === "e2e") return b64(bytes); // base64 密文原样返回，客户端解密
  if (meta.enc === "server") {
    const aesKey = meta.hidden ? keys.hidden : keys.normal;
    if (!aesKey) return { needKey: true };
    return new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(meta.iv as string) }, aesKey, bytes),
    );
  }
  return new TextDecoder().decode(bytes);
}

async function readMemo(kv: KVNamespace, id: string, keys: Keys): Promise<Record<string, unknown> | null> {
  const meta = await readMeta(kv, id);
  if (!meta) return null;
  const content = await decodeContent(kv, `memo:${id}`, meta, keys);
  return { ...meta, content };
}

async function listMemos(kv: KVNamespace, hidden: boolean): Promise<MemoMeta[]> {
  const idx = await getIndexOrRebuild(kv);
  const kept = await purgeExpired(kv, idx);
  if (kept.length !== idx.length) await writeIndex(kv, kept);
  const shown = kept.filter((m) => !m.deletedAt && m.hidden === hidden);
  shown.sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt),
  );
  return shown;
}

async function listTrash(kv: KVNamespace, hidden: boolean): Promise<MemoMeta[]> {
  const idx = await getIndexOrRebuild(kv);
  const kept = await purgeExpired(kv, idx);
  if (kept.length !== idx.length) await writeIndex(kv, kept);
  return kept
    .filter((m) => m.deletedAt && m.hidden === hidden)
    .sort((a, b) => (b.deletedAt as string).localeCompare(a.deletedAt as string));
}

function renderUi(env: Env, hidden: boolean): Response {
  // 注入内联 script：转义 < 防止 HIDDEN_PATH 里的 </script> 逃逸
  const path = JSON.stringify(env.HIDDEN_PATH ?? "").replace(/</g, "\\u003c");
  const inject = hidden ? `const HIDDEN=true;const HIDDEN_PATH=${path};` : "const HIDDEN=false;const HIDDEN_PATH='';";
  return htmlResponse(UI_HTML.replace("/*__MODE__*/", () => inject));
}

type Wait = { waitUntil(p: Promise<unknown>): void };

// 校验会话；顺手记录 lastSeen（超过 5 分钟才写一次，避免每个请求都写 KV）
async function checkAuth(request: Request, kv: KVNamespace, ctx?: Wait): Promise<string | null> {
  const auth = request.headers.get("Authorization");
  if (auth && auth.startsWith("Bearer ")) {
    const token = auth.slice(7);
    const s = (await kv.get(sessionKey(token), "json")) as Session | null;
    if (s && new Date(s.expiresAt).getTime() > Date.now()) {
      const now = Date.now();
      if (!s.lastSeen || now - new Date(s.lastSeen).getTime() > 5 * 60 * 1000) {
        const jobs = [
          kv.put(sessionKey(token), JSON.stringify({ ...s, lastSeen: new Date(now).toISOString() }), {
            expirationTtl: Math.floor(SESSION_TTL_MS / 1000),
          }),
        ];
        if (s.fp) jobs.push(kv.put(deviceKey(s.fp), "1", { expirationTtl: DEVICE_TTL_S }));
        const p = Promise.all(jobs).catch(() => {});
        if (ctx) ctx.waitUntil(p);
        else await p;
      }
      return token;
    }
  }
  return null;
}

function webdavHeaders(env: Env): Record<string, string> {
  const h: Record<string, string> = {};
  if (env.WEBDAV_USER) {
    h.Authorization = "Basic " + btoa(`${env.WEBDAV_USER}:${env.WEBDAV_PASS ?? ""}`);
  }
  return h;
}

const BACKUP_FILE = "memo-v2-latest.json";
const BACKUP_FILE_HIDDEN = "memo-v2-hidden.json";
const backupFile = (hidden: boolean) => (hidden ? BACKUP_FILE_HIDDEN : BACKUP_FILE);
const BACKUP_MAX_BYTES = 30 << 20; // 整份备份在内存里要 JSON.stringify 一次，留足余量

export default {
  async fetch(request: Request, env: Env, ctx?: Wait): Promise<Response> {
    const kv = env.MEMO_KV;
    const url = new URL(request.url);
    const path = url.pathname;

    // 静态资源与页面
    if (path === "/manifest.webmanifest") {
      return new Response(MANIFEST_JSON, {
        headers: { "Content-Type": "application/manifest+json", "X-Content-Type-Options": "nosniff" },
      });
    }
    if (path === "/sw.js")
      return new Response(SW_JS, {
        headers: { "Content-Type": "text/javascript", "X-Content-Type-Options": "nosniff" },
      });
    const iconFile = ICON_FILES[path];
    if (iconFile) {
      return new Response(iconFile.body, {
        headers: {
          "Content-Type": iconFile.type,
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (path === "/icon.svg")
      return new Response(ICON_SVG, {
        headers: {
          "Content-Type": "image/svg+xml",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    // 自托管 Markdown 依赖：不请求第三方 CDN
    if (path === "/vendor/marked.js" || path === "/vendor/purify.js") {
      return new Response(path.endsWith("marked.js") ? MARKED_JS : PURIFY_JS, {
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const sharePath = path.match(/^\/s\/([^/]+)$/);
    if (sharePath) return htmlResponse(SHARE_HTML);
    const hiddenEntry = !!env.HIDDEN_PATH && path === "/" + env.HIDDEN_PATH;
    if (path === "/" || hiddenEntry) return renderUi(env, hiddenEntry);

    if (!path.startsWith("/api/")) return json({ error: "Not Found" }, 404);

    // 登录（免鉴权）；同 IP 5 分钟内最多 10 次失败尝试
    if (path === "/api/login") {
      if (request.method !== "POST") return json({ error: "Method Not Allowed" }, 405);
      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const rlKey = "rl:" + ip;
      const attempts = Number((await kv.get(rlKey)) ?? 0);
      if (attempts >= 10) return json({ error: "尝试过多，请 5 分钟后再试" }, 429);
      // 登录体只有 user/password，限制大小避免超大 JSON 占内存
      if (Number(request.headers.get("Content-Length") ?? 0) > 4096) return json({ error: "请求体过大" }, 413);
      const body = await request.json<{ user?: string; password?: string }>().catch(() => null);
      // 两个比较都做常量时间；假密码（MEMO_SALT）命中同样算登录成功，但先销毁全部数据
      const hasDecoy = !!env.MEMO_SALT && env.MEMO_SALT !== env.AUTH_PASSWORD;
      const userOk = !!body && safeEqual(body.user, env.AUTH_USER);
      const realPw = !!body && safeEqual(body.password, env.AUTH_PASSWORD);
      const decoyPw = !!body && hasDecoy && safeEqual(body.password, env.MEMO_SALT);
      if (!userOk || !(realPw || decoyPw)) {
        await kv.put(rlKey, String(attempts + 1), { expirationTtl: 300 });
        return json({ error: "账号或密码错误" }, 401);
      }
      await kv.delete(rlKey);
      // 假密码：清空条目、分享与其它会话，再发新 token —— 表现与首次登录一致
      if (decoyPw) await wipeAll(kv);
      const token = crypto.randomUUID() + crypto.randomUUID();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
      const fp = await sessionFp(request);
      await kv.put(
        sessionKey(token),
        JSON.stringify({ expiresAt, lastSeen: now.toISOString(), fp }),
        { expirationTtl: Math.floor(SESSION_TTL_MS / 1000) },
      );
      await kv.put(deviceKey(fp), "1", { expirationTtl: DEVICE_TTL_S });
      return json({ token, expiresAt });
    }

    // 注销：需带 Authorization（未带也返回 ok，不泄露 token 是否存在）
    if (path === "/api/logout" && request.method === "POST") {
      const auth = request.headers.get("Authorization");
      if (auth && auth.startsWith("Bearer ")) {
        const token = auth.slice(7);
        const s = (await kv.get(sessionKey(token), "json")) as Session | null;
        await kv.delete(sessionKey(token));
        // 同一浏览器还有别的标签在线时，30 秒内轮询会重新写回设备键
        if (s?.fp) await kv.delete(deviceKey(s.fp)).catch(() => {});
      }
      return json({ ok: true });
    }

    // 分享只读接口（免登录）
    const shareGet = path.match(/^\/api\/share\/([^/]+)$/);
    if (shareGet && request.method === "GET") {
      const token = shareGet[1];
      // token 由 randomUUID 生成，只含 hex 与 '-'：不做 URL 解码，非法格式直接 404
      if (!UUID_RE.test(token)) return json({ error: "Not Found" }, 404);
      const sm = (await kv.get(shareMetaKey(token), "json")) as
        | ({ expiresAt: string; chunks: number } & MemoMeta)
        | null;
      if (!sm) return json({ error: "Not Found" }, 404);
      if (new Date(sm.expiresAt).getTime() < Date.now()) return json({ error: "分享已过期" }, 410);
      const content = await decodeContent(kv, `share:${token}`, sm as MemoMeta, {
        normal: await getAesKey(env.MEMO_KEY),
        hidden: await getHiddenKey(env.HIDDEN_PASSWORD),
      });
      return json({
        title: sm.title,
        category: sm.category,
        enc: sm.enc ?? null,
        expiresAt: sm.expiresAt,
        createdAt: sm.createdAt,
        content,
      });
    }

    // 其余接口需登录
    if (!(await checkAuth(request, kv, ctx))) return json({ error: "未登录" }, 401);

    // 当前登录点数（页面顶部横条用）
    if (path === "/api/sessions" && request.method === "GET") return json({ count: await countSessions(kv) });

    const keys = { normal: await getAesKey(env.MEMO_KEY), hidden: await getHiddenKey(env.HIDDEN_PASSWORD) };

    if (path === "/api/memos") {
      if (request.method === "GET") {
        const hidden = url.searchParams.get("hidden") === "1";
        if (hidden && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
        return json(await listMemos(kv, hidden));
      }
      if (request.method === "POST") {
        const body = await request.json<Record<string, unknown>>().catch(() => null);
        if (!body || typeof body.content !== "string") return json({ error: "content 必填" }, 400);
        const bad = checkBody(body);
        if (bad) return json({ error: bad }, 400);
        if (body.hidden === true && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
        const id = crypto.randomUUID();
        const { meta } = await saveMemo(kv, id, body, keys);
        return json(meta, 201);
      }
      return json({ error: "Method Not Allowed" }, 405);
    }

    if (path === "/api/trash" && request.method === "GET") {
      const hidden = url.searchParams.get("hidden") === "1";
      if (hidden && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
      return json(await listTrash(kv, hidden));
    }

    // 备份：按分类分文件，隐藏分类的备份同样要过隐藏门槛（普通登录导不出隐藏条目）
    if (path === "/api/backup" && request.method === "POST") {
      const hidden = url.searchParams.get("hidden") === "1";
      if (hidden && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
      if (!env.WEBDAV_URL) return json({ error: "未配置 WEBDAV_URL" }, 400);
      const idx = (await readIndex(kv)) ?? [];
      const memos: Array<Record<string, unknown>> = [];
      let size = 0;
      for (const m of idx.filter((x) => !x.deletedAt && x.hidden === hidden)) {
        const bytes = await assembleBytes(kv, `memo:${m.id}`, m.chunks);
        const data = b64(bytes);
        size += data.length;
        // ponytail: 单个备份文件不超过 60 MiB（Worker 内存 128 MB）；超了要求先清理大文档
        if (size > BACKUP_MAX_BYTES) return json({ error: "备份过大，请先删除超大文档" }, 413);
        memos.push({ ...m, data });
      }
      const file = backupFile(hidden);
      const res = await fetch(env.WEBDAV_URL.replace(/\/$/, "") + "/" + file, {
        method: "PUT",
        headers: { ...webdavHeaders(env), "Content-Type": "application/json" },
        body: JSON.stringify({ exportedAt: new Date().toISOString(), memos }),
      });
      if (!res.ok) return json({ error: "WebDAV PUT 失败: " + res.status }, 502);
      return json({ ok: true, count: memos.length, file });
    }

    if (path === "/api/restore-backup" && request.method === "POST") {
      const hidden = url.searchParams.get("hidden") === "1";
      if (hidden && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
      if (!env.WEBDAV_URL) return json({ error: "未配置 WEBDAV_URL" }, 400);
      const res = await fetch(env.WEBDAV_URL.replace(/\/$/, "") + "/" + backupFile(hidden), {
        headers: webdavHeaders(env),
      });
      if (!res.ok) return json({ error: "读取备份失败: " + res.status }, 502);
      const dump = (await res.json().catch(() => null)) as { memos?: unknown } | null;
      if (!dump || !Array.isArray(dump.memos)) return json({ error: "备份文件格式不对" }, 400);
      if (dump.memos.length > MAX_IMPORT_ITEMS)
        return json({ error: `备份条目过多（上限 ${MAX_IMPORT_ITEMS}）` }, 413);
      let imported = 0;
      for (const raw of dump.memos) {
        const entry = raw as Record<string, unknown>;
        if (!entry || typeof entry.data !== "string" || entry.data.length > MAX_IMPORT_BYTES) continue;
        let bytes: Uint8Array;
        try {
          bytes = unb64(entry.data);
        } catch {
          continue; // 非法 base64：跳过这一条，不让整个恢复失败
        }
        const id = crypto.randomUUID();
        const chunks = await writeChunks(kv, `memo:${id}`, bytes, 0);
        const now = new Date().toISOString();
        const meta: MemoMeta = {
          id,
          title: typeof entry.title === "string" ? entry.title.slice(0, LIMITS.title) : "",
          category: typeof entry.category === "string" ? entry.category.slice(0, LIMITS.category) : "",
          tags: Array.isArray(entry.tags)
            ? (entry.tags as unknown[]).filter((t): t is string => typeof t === "string").slice(0, LIMITS.tags)
            : [],
          hidden, // 导入当前分类，不信任文件里的 hidden
          pinned: entry.pinned === true,
          favorite: entry.favorite === true,
          createdAt: now,
          updatedAt: now,
          enc: entry.enc === "e2e" || entry.enc === "server" ? entry.enc : undefined,
          iv: typeof entry.iv === "string" ? entry.iv : undefined,
          chunks,
        };
        await kv.put(metaKey(id), JSON.stringify(meta));
        await upsertIndex(kv, meta);
        imported++;
      }
      return json({ ok: true, imported });
    }

    const m = path.match(/^\/api\/memos\/([^/]+)(?:\/(permanent|restore|restore-prev|share))?$/);
    if (m) {
      // id 是 randomUUID：不做 URL 解码，非法格式直接 404（也避开 URIError 与 KV 键污染）
      const id = m[1];
      if (!UUID_RE.test(id)) return json({ error: "Not Found" }, 404);
      const sub = m[2];

      // 隐藏分类条目：读、改、删、分享一律要过路径 + 密码门槛（防普通登录越界）
      const existing = await readMeta(kv, id);
      if (existing?.hidden && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);

      if (!sub) {
        if (request.method === "GET") {
          try {
            const memo = await readMemo(kv, id, keys);
            return memo ? json(memo) : json({ error: "Not Found" }, 404);
          } catch {
            // 密钥不匹配（换过分类/密码）时不要 500 裸崩，也不返回空正文让人误存覆盖
            return json({ error: "条目无法解密（密钥不匹配）" }, 500);
          }
        }
        if (request.method === "PUT") {
          const old = await readMeta(kv, id);
          if (!old) return json({ error: "Not Found" }, 404);
          const body = await request.json<Record<string, unknown>>().catch(() => null);
          if (!body) return json({ error: "bad json" }, 400);
          const bad = checkBody(body);
          if (bad) return json({ error: bad }, 400);
          // 把条目挪进隐藏分类同样需要隐藏门槛（反向：从隐藏挪出已由上面的 existing 拦住）
          if (body.hidden === true && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
          // 换分类必须带新内容：分片是用旧分类的密钥加密的，只改 hidden 会变成解不开的条目
          const nextHidden = typeof body.hidden === "boolean" ? body.hidden : old.hidden;
          if (nextHidden !== old.hidden && typeof body.content !== "string")
            return json({ error: "切换普通/隐藏分类需要重新提交内容" }, 400);
          const { meta, conflict } = await saveMemo(kv, id, body, keys);
          if (conflict) return json({ error: "冲突：已在别处修改，请刷新", current: meta }, 409);
          return json(meta);
        }
        if (request.method === "DELETE") {
          const old = await readMeta(kv, id);
          if (!old) return json({ error: "Not Found" }, 404);
          old.deletedAt = new Date().toISOString();
          old.updatedAt = old.deletedAt; // 让并发 PUT 的乐观锁能发现已被删除
          await kv.put(metaKey(id), JSON.stringify(old));
          await upsertIndex(kv, old);
          return json({ ok: true });
        }
        return json({ error: "Method Not Allowed" }, 405);
      }

      if (sub === "permanent" && request.method === "DELETE") {
        const old = await readMeta(kv, id);
        if (!old) return json({ error: "Not Found" }, 404);
        await deleteMemoKeys(kv, old);
        await removeFromIndex(kv, id);
        return json({ ok: true });
      }

      if (sub === "restore" && request.method === "POST") {
        const old = await readMeta(kv, id);
        if (!old || !old.deletedAt) return json({ error: "Not Found" }, 404);
        delete old.deletedAt;
        old.updatedAt = new Date().toISOString();
        await kv.put(metaKey(id), JSON.stringify(old));
        await upsertIndex(kv, old);
        return json(old);
      }

      if (sub === "restore-prev" && request.method === "POST") {
        const old = await readMeta(kv, id);
        const pm = (await kv.get(prevMetaKey(id), "json")) as { enc?: Enc | null; iv?: string } | null;
        if (!old || !pm) return json({ error: "没有上一版" }, 404);
        const prevBytes = await kv.get(prevKey(id), "arrayBuffer");
        if (!prevBytes) return json({ error: "没有上一版" }, 404);
        const chunks = await writeChunks(kv, `memo:${id}`, new Uint8Array(prevBytes), old.chunks);
        old.enc = pm.enc ?? undefined;
        old.iv = pm.iv;
        old.chunks = chunks;
        old.hasPrev = false;
        old.updatedAt = new Date().toISOString();
        await kv.delete(prevKey(id));
        await kv.delete(prevMetaKey(id));
        await kv.put(metaKey(id), JSON.stringify(old));
        await upsertIndex(kv, old);
        return json(old);
      }

      if (sub === "share") {
        const old = await readMeta(kv, id);
        if (!old) return json({ error: "Not Found" }, 404);

        if (request.method === "POST") {
          const body = await request
            .json<{ ttlDays?: number; content?: string; enc?: Enc; regenerate?: boolean }>()
            .catch(() => ({} as Record<string, never>));
          const active = !!old.share && new Date(old.share.expiresAt).getTime() > Date.now();
          if (active && body.regenerate !== true) {
            return json({ token: old.share!.token, expiresAt: old.share!.expiresAt, path: "/s/" + old.share!.token });
          }
          if (old.share) await deleteShareKeys(kv, old.share.token);
          const ttlDays = Math.min(Math.max(Number(body.ttlDays) || 7, 1), 365);
          const token = crypto.randomUUID();
          // 单次分享密钥：客户端用随机密钥重新加密明文上传（e2e 快照），#k 只解这一条
          const useClientE2e = typeof body.content === "string" && body.enc === "e2e";
          let chunks: number;
          let enc: Enc | undefined = old.enc;
          let iv = old.iv;
          if (useClientE2e) {
            chunks = await writeChunks(kv, `share:${token}`, unb64(body.content as string), 0);
            enc = "e2e";
            iv = undefined;
          } else {
            const bytes = await assembleBytes(kv, `memo:${id}`, old.chunks);
            chunks = await writeChunks(kv, `share:${token}`, bytes, 0);
          }
          const expiresAt = new Date(Date.now() + ttlDays * 24 * 3600 * 1000).toISOString();
          await kv.put(
            shareMetaKey(token),
            JSON.stringify({
              title: old.title,
              category: old.category,
              enc,
              iv,
              hidden: old.hidden,
              createdAt: new Date().toISOString(),
              expiresAt,
              chunks,
            }),
            { expirationTtl: Math.ceil((ttlDays * 24 * 3600 * 1000) / 1000) + 86400 },
          );
          old.share = { token, expiresAt };
          await kv.put(metaKey(id), JSON.stringify(old));
          await upsertIndex(kv, old);
          return json({ token, expiresAt, path: "/s/" + token });
        }
        if (request.method === "DELETE") {
          if (!old.share) return json({ error: "Not Found" }, 404);
          await deleteShareKeys(kv, old.share.token);
          delete old.share;
          await kv.put(metaKey(id), JSON.stringify(old));
          await upsertIndex(kv, old);
          return json({ ok: true });
        }
      }
      return json({ error: "Method Not Allowed" }, 405);
    }

    return json({ error: "Not Found" }, 404);
  },
};
