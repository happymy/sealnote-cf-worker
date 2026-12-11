import { UI_HTML, SHARE_HTML, SW_JS, MANIFEST_JSON, ICON_SVG } from "./ui";
import MARKED_JS from "./vendor/marked.txt";
import PURIFY_JS from "./vendor/purify.txt";

export interface Env {
  MEMO_KV: KVNamespace;
  MEMO_KEY?: string; // base64url 32 字节 AES-256 密钥（secret），服务端加密旧格式用
  HIDDEN_PATH?: string; // 隐藏分类入口路径段（secret）
  AUTH_USER?: string; // 登录账号（secret/.env）
  AUTH_PASSWORD?: string; // 登录密码（secret/.env）
  HIDDEN_PASSWORD?: string; // 隐藏分类密码（secret/.env）
  WEBDAV_URL?: string; // WebDAV 备份地址（.env，可选）
  WEBDAV_USER?: string;
  WEBDAV_PASS?: string;
}

// KV 单值上限 25 MiB。分片是为了存储更长的文档：每片 1 MiB，
// 控制单次调用 KV 操作数，大文档并行读写。
const CHUNK_SIZE = 1 << 20;
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const TRASH_TTL_MS = 30 * 24 * 3600 * 1000;
const PREV_MAX_BYTES = 20 * 1024 * 1024; // 超过此大小不做版本快照

type Enc = "e2e" | "server"; // e2e=客户端加密（content 为 base64 密文），server=服务端加密，缺省=明文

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
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 隐藏分类的二次门槛：路径段 + 密码（均为 secret）。仅针对 hidden 条目生效。
function hiddenDenied(request: Request, env: Env): boolean {
  return (
    request.headers.get("X-Memo-Path") !== env.HIDDEN_PATH ||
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
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://cloudflareinsights.com https://static.cloudflareinsights.com; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'",
};

const htmlResponse = (body: string) => new Response(body, { headers: SECURITY_HEADERS });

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
  const listed = await kv.list({ prefix: "memo:" });
  const ids = listed.keys.map((k) => k.name).filter((n) => n.endsWith("/meta")).map((n) => n.slice(5, -5));
  const metas = (await Promise.all(ids.map((id) => readMeta(kv, id)))).filter((m): m is MemoMeta => !!m);
  await writeIndex(kv, metas);
  return metas;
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
  const hidden = (body.hidden as boolean) ?? old?.hidden ?? false;
  const aesKey = hidden ? keys.hidden : keys.normal;
  const tags = Array.isArray(body.tags) ? (body.tags as unknown[]).filter((t) => typeof t === "string") : old?.tags ?? [];

  // 更新且提供了新内容时才快照旧版本（单版 prev，超过 PREV_MAX_BYTES 跳过）
  let prevWritten = false;
  if (body.content !== undefined && old && old.chunks > 0) {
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
    title: (body.title as string) ?? old?.title ?? "",
    category: (body.category as string) ?? old?.category ?? "",
    tags,
    hidden,
    pinned: (body.pinned as boolean) ?? old?.pinned ?? false,
    favorite: (body.favorite as boolean) ?? old?.favorite ?? false,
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
  const now = Date.now();
  const kept: MemoMeta[] = [];
  for (const m of idx) {
    if (m.deletedAt && now - new Date(m.deletedAt).getTime() > TRASH_TTL_MS) {
      await deleteMemoKeys(kv, m); // 懒清理过期回收站
      continue;
    }
    kept.push(m);
  }
  if (kept.length !== idx.length) await writeIndex(kv, kept);
  const shown = kept.filter((m) => !m.deletedAt && m.hidden === hidden);
  shown.sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt),
  );
  return shown;
}

async function listTrash(kv: KVNamespace, hidden: boolean): Promise<MemoMeta[]> {
  const idx = (await readIndex(kv)) ?? [];
  return idx
    .filter((m) => m.deletedAt && m.hidden === hidden)
    .sort((a, b) => (b.deletedAt as string).localeCompare(a.deletedAt as string));
}

function renderUi(env: Env, hidden: boolean): Response {
  const inject = hidden
    ? `const HIDDEN=true;const HIDDEN_PATH=${JSON.stringify(env.HIDDEN_PATH)};`
    : "const HIDDEN=false;const HIDDEN_PATH='';";
  return htmlResponse(UI_HTML.replace("/*__MODE__*/", inject));
}

async function checkAuth(request: Request, kv: KVNamespace): Promise<string | null> {
  const auth = request.headers.get("Authorization");
  if (auth && auth.startsWith("Bearer ")) {
    const s = await kv.get(sessionKey(auth.slice(7)), "json") as { expiresAt?: string } | null;
    if (s && new Date(s.expiresAt as string).getTime() > Date.now()) return auth.slice(7);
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const kv = env.MEMO_KV;
    const url = new URL(request.url);
    const path = url.pathname;

    // 静态资源与页面
    if (path === "/manifest.webmanifest") {
      return new Response(MANIFEST_JSON, { headers: { "Content-Type": "application/manifest+json" } });
    }
    if (path === "/sw.js") return new Response(SW_JS, { headers: { "Content-Type": "text/javascript" } });
    if (path === "/icon.svg") return new Response(ICON_SVG, { headers: { "Content-Type": "image/svg+xml" } });
    // 自托管 Markdown 依赖：不请求第三方 CDN
    if (path === "/vendor/marked.js" || path === "/vendor/purify.js") {
      return new Response(path.endsWith("marked.js") ? MARKED_JS : PURIFY_JS, {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=2592000" },
      });
    }
    const sharePath = path.match(/^\/s\/([^/]+)$/);
    if (sharePath) return htmlResponse(SHARE_HTML);
    const hiddenEntry = !!env.HIDDEN_PATH && path === "/" + env.HIDDEN_PATH;
    if (path === "/" || hiddenEntry) return renderUi(env, hiddenEntry);

    if (!path.startsWith("/api/")) return json({ error: "Not Found" }, 404);

    // 登录（免鉴权）；同 IP 5 分钟内最多 10 次失败尝试
    if (path === "/api/login" && request.method === "POST") {
      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const rlKey = "rl:" + ip;
      const attempts = Number((await kv.get(rlKey)) ?? 0);
      if (attempts >= 10) return json({ error: "尝试过多，请 5 分钟后再试" }, 429);
      const body = await request.json<{ user?: string; password?: string }>().catch(() => null);
      if (!body || !safeEqual(body.user, env.AUTH_USER) || !safeEqual(body.password, env.AUTH_PASSWORD)) {
        await kv.put(rlKey, String(attempts + 1), { expirationTtl: 300 });
        return json({ error: "账号或密码错误" }, 401);
      }
      await kv.delete(rlKey);
      const token = crypto.randomUUID() + crypto.randomUUID();
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      await kv.put(sessionKey(token), JSON.stringify({ expiresAt }), {
        expirationTtl: Math.floor(SESSION_TTL_MS / 1000),
      });
      return json({ token, expiresAt });
    }

    // 注销：需带 Authorization（未带也返回 ok，不泄露 token 是否存在）
    if (path === "/api/logout" && request.method === "POST") {
      const auth = request.headers.get("Authorization");
      if (auth && auth.startsWith("Bearer ")) await kv.delete(sessionKey(auth.slice(7)));
      return json({ ok: true });
    }

    // 分享只读接口（免登录）
    const shareGet = path.match(/^\/api\/share\/([^/]+)$/);
    if (shareGet && request.method === "GET") {
      const token = decodeURIComponent(shareGet[1]);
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
    if (!(await checkAuth(request, kv))) return json({ error: "未登录" }, 401);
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

    if (path === "/api/backup" && request.method === "POST") {
      if (!env.WEBDAV_URL) return json({ error: "未配置 WEBDAV_URL" }, 400);
      const idx = (await readIndex(kv)) ?? [];
      const memos = [];
      for (const m of idx.filter((x) => !x.deletedAt)) {
        const bytes = await assembleBytes(kv, `memo:${m.id}`, m.chunks);
        memos.push({ ...m, data: b64(bytes) });
      }
      const dump = JSON.stringify({ exportedAt: new Date().toISOString(), memos });
      const res = await fetch(env.WEBDAV_URL.replace(/\/$/, "") + "/" + BACKUP_FILE, {
        method: "PUT",
        headers: { ...webdavHeaders(env), "Content-Type": "application/json" },
        body: dump,
      });
      if (!res.ok) return json({ error: "WebDAV PUT 失败: " + res.status }, 502);
      return json({ ok: true, count: memos.length, file: BACKUP_FILE });
    }

    if (path === "/api/restore-backup" && request.method === "POST") {
      if (!env.WEBDAV_URL) return json({ error: "未配置 WEBDAV_URL" }, 400);
      const res = await fetch(env.WEBDAV_URL.replace(/\/$/, "") + "/" + BACKUP_FILE, {
        headers: webdavHeaders(env),
      });
      if (!res.ok) return json({ error: "读取备份失败: " + res.status }, 502);
      const dump = (await res.json()) as { memos: Array<Record<string, unknown>> };
      let imported = 0;
      for (const entry of dump.memos ?? []) {
        const id = crypto.randomUUID();
        const bytes = unb64(entry.data as string);
        const chunks = await writeChunks(kv, `memo:${id}`, bytes, 0);
        const meta: MemoMeta = {
          id,
          title: (entry.title as string) ?? "",
          category: (entry.category as string) ?? "",
          tags: Array.isArray(entry.tags) ? (entry.tags as string[]) : [],
          hidden: !!entry.hidden,
          pinned: !!entry.pinned,
          favorite: !!entry.favorite,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          enc: entry.enc as Enc | undefined,
          iv: entry.iv as string | undefined,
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
      const id = decodeURIComponent(m[1]);
      if (!UUID_RE.test(id)) return json({ error: "Not Found" }, 404);
      const sub = m[2];

      // 隐藏分类条目：读、改、删、分享一律要过路径 + 密码门槛（防普通登录越界）
      const existing = await readMeta(kv, id);
      if (existing?.hidden && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);

      if (!sub) {
        if (request.method === "GET") {
          const memo = await readMemo(kv, id, keys);
          return memo ? json(memo) : json({ error: "Not Found" }, 404);
        }
        if (request.method === "PUT") {
          const old = await readMeta(kv, id);
          if (!old) return json({ error: "Not Found" }, 404);
          const body = await request.json<Record<string, unknown>>().catch(() => null);
          if (!body) return json({ error: "bad json" }, 400);
          // 把条目挪进隐藏分类同样需要隐藏门槛（反向：从隐藏挪出已由上面的 existing 拦住）
          if (body.hidden === true && hiddenDenied(request, env)) return json({ error: "隐藏分类密码错误" }, 403);
          const { meta, conflict } = await saveMemo(kv, id, body, keys);
          if (conflict) return json({ error: "冲突：已在别处修改，请刷新", current: meta }, 409);
          return json(meta);
        }
        if (request.method === "DELETE") {
          const old = await readMeta(kv, id);
          if (!old) return json({ error: "Not Found" }, 404);
          old.deletedAt = new Date().toISOString();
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
