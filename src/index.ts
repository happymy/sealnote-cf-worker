import { UI_HTML } from "./ui";

export interface Env {
  MEMO_KV: KVNamespace;
  MEMO_KEY?: string; // base64url 32 字节 AES-256 密钥，部署时生成，只存 secret，不入库
  HIDDEN_PATH?: string; // 隐藏分类入口路径段，部署时生成，只存 secret，不入库
  AUTH_USER?: string; // 登录账号（vars）
  AUTH_PASSWORD?: string; // 登录密码（secret）
  HIDDEN_PASSWORD?: string; // 隐藏分类密码（secret），参与隐藏分类加密
}

// KV 单值上限 25 MiB（官方文档）。分片是为了存储更长的文档：
// 每片 1 MiB，控制单次调用 KV 操作数（免费档 1000 次），大文档可并行读写。
const CHUNK_SIZE = 1 << 20;

interface MemoMeta {
  id: string;
  title: string;
  category: string;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
  encrypted: boolean;
  chunks: number;
  iv?: string; // base64，仅加密时（密钥本身不入库）
}

const metaKey = (id: string) => `memo:${id}/meta`;
const chunkKey = (id: string, n: number) => `memo:${id}/${n}`;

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

// base64url → bytes（补齐 padding）
function b64urlToBytes(s: string): Uint8Array {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b + "=".repeat((4 - (b.length % 4)) % 4);
  return unb64(padded);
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

// 隐藏分类密钥：HIDDEN_PASSWORD 经 PBKDF2-SHA256 派生（固定 salt，isolate 内缓存）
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

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const SESSION_TTL_MS = 30 * 24 * 3600 * 1000; // 30 天
const sessionKey = (token: string) => `session:${token}`;

async function checkAuth(request: Request, kv: KVNamespace): Promise<boolean> {
  const auth = request.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return false;
  const session = await kv.get(sessionKey(auth.slice(7)), "json") as { expiresAt?: string } | null;
  return !!session && new Date(session.expiresAt as string).getTime() > Date.now();
}

async function readMeta(kv: KVNamespace, id: string): Promise<MemoMeta | null> {
  return kv.get(metaKey(id), "json") as Promise<MemoMeta | null>;
}

async function writeChunks(kv: KVNamespace, id: string, bytes: Uint8Array, oldChunks: number): Promise<number> {
  const count = Math.ceil(bytes.length / CHUNK_SIZE);
  await Promise.all(
    Array.from({ length: count }, (_, n) =>
      kv.put(chunkKey(id, n), bytes.subarray(n * CHUNK_SIZE, (n + 1) * CHUNK_SIZE) as unknown as ArrayBuffer),
    ),
  );
  for (let n = count; n < oldChunks; n++) await kv.delete(chunkKey(id, n));
  return count;
}

async function saveMemo(
  kv: KVNamespace,
  id: string,
  body: { title?: string; content?: string; category?: string; hidden?: boolean },
  keys: { normal: CryptoKey | null; hidden: CryptoKey | null },
): Promise<MemoMeta> {
  const old = await readMeta(kv, id);
  const now = new Date().toISOString();
  const hidden = body.hidden ?? old?.hidden ?? false;
  const aesKey = hidden ? keys.hidden : keys.normal;
  const meta: MemoMeta = {
    id,
    title: body.title ?? old?.title ?? "",
    category: body.category ?? old?.category ?? "",
    hidden,
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    encrypted: !!aesKey,
    chunks: 0,
  };
  let bytes = new TextEncoder().encode(body.content as string);
  if (aesKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    bytes = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, bytes));
    meta.iv = b64(iv);
  }
  meta.chunks = await writeChunks(kv, id, bytes, old?.chunks ?? 0);
  await kv.put(metaKey(id), JSON.stringify(meta));
  return meta;
}

async function readMemo(kv: KVNamespace, id: string, keys: { normal: CryptoKey | null; hidden: CryptoKey | null }): Promise<Record<string, unknown> | null> {
  const meta = await readMeta(kv, id);
  if (!meta) return null;
  const aesKey = meta.hidden ? keys.hidden : keys.normal;
  if (meta.encrypted && !aesKey) return { ...meta, content: null, needKey: true };
  const parts = await Promise.all(
    Array.from({ length: meta.chunks }, (_, n) => kv.get(chunkKey(id, n), "arrayBuffer")),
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
  let content: string;
  if (meta.encrypted) {
    content = new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(meta.iv as string) }, aesKey as CryptoKey, bytes),
    );
  } else {
    content = new TextDecoder().decode(bytes);
  }
  return { ...meta, content };
}

async function deleteMemo(kv: KVNamespace, id: string): Promise<boolean> {
  const meta = await readMeta(kv, id);
  if (!meta) return false;
  await kv.delete(metaKey(id));
  await Promise.all(Array.from({ length: meta.chunks }, (_, n) => kv.delete(chunkKey(id, n))));
  return true;
}

async function listMemos(kv: KVNamespace, hidden: boolean): Promise<MemoMeta[]> {
  const listed = await kv.list({ prefix: "memo:" });
  const ids = listed.keys.map((k) => k.name).filter((n) => n.endsWith("/meta")).map((n) => n.slice(5, -5));
  const metas = (await Promise.all(ids.map((id) => readMeta(kv, id)))).filter((m): m is MemoMeta => !!m);
  const shown = metas.filter((m) => m.hidden === hidden);
  shown.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return shown;
}

function renderUi(env: Env, hidden: boolean): Response {
  const inject = hidden
    ? `const HIDDEN=true;const HIDDEN_PATH=${JSON.stringify(env.HIDDEN_PATH)};`
    : "const HIDDEN=false;const HIDDEN_PATH='';";
  return new Response(UI_HTML.replace("/*__MODE__*/", inject), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    const hiddenEntry = !!env.HIDDEN_PATH && path === "/" + env.HIDDEN_PATH;
    if (path === "/" || hiddenEntry) return renderUi(env, hiddenEntry);

    if (!path.startsWith("/api/")) return json({ error: "Not Found" }, 404);

    const kv = env.MEMO_KV;

    if (path === "/api/login" && request.method === "POST") {
      const body = await request.json<{ user?: string; password?: string }>().catch(() => null);
      if (!body || body.user !== env.AUTH_USER || body.password !== env.AUTH_PASSWORD) {
        return json({ error: "账号或密码错误" }, 401);
      }
      const token = crypto.randomUUID() + crypto.randomUUID();
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      await kv.put(sessionKey(token), JSON.stringify({ expiresAt }), {
        expirationTtl: Math.floor(SESSION_TTL_MS / 1000),
      });
      return json({ token, expiresAt });
    }

    if (!(await checkAuth(request, kv))) return json({ error: "未登录" }, 401);

    const keys = { normal: await getAesKey(env.MEMO_KEY), hidden: await getHiddenKey(env.HIDDEN_PASSWORD) };

    if (path === "/api/memos") {
      if (request.method === "GET") {
        const hidden = url.searchParams.get("hidden") === "1";
        if (hidden) {
          if (request.headers.get("X-Memo-Path") !== env.HIDDEN_PATH) return json({ error: "Forbidden" }, 403);
          if (request.headers.get("X-Hidden-Password") !== env.HIDDEN_PASSWORD) return json({ error: "隐藏分类密码错误" }, 403);
        }
        return json(await listMemos(kv, hidden));
      }
      if (request.method === "POST") {
        const body = await request.json<{ title?: string; content?: string; category?: string; hidden?: boolean }>().catch(() => null);
        if (!body || typeof body.content !== "string") return json({ error: "content 必填" }, 400);
        const id = crypto.randomUUID();
        return json(await saveMemo(kv, id, body, keys), 201);
      }
      return json({ error: "Method Not Allowed" }, 405);
    }

    const m = path.match(/^\/api\/memos\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);

      if (request.method === "GET") {
        const memo = await readMemo(kv, id, keys);
        return memo ? json(memo) : json({ error: "Not Found" }, 404);
      }
      if (request.method === "PUT") {
        const old = await readMeta(kv, id);
        if (!old) return json({ error: "Not Found" }, 404);
        const body = await request.json<{ title?: string; content?: string; category?: string; hidden?: boolean }>().catch(() => null);
        if (!body || typeof body.content !== "string") return json({ error: "content 必填" }, 400);
        return json(await saveMemo(kv, id, body, keys));
      }
      if (request.method === "DELETE") {
        const ok = await deleteMemo(kv, id);
        return ok ? json({ ok: true }) : json({ error: "Not Found" }, 404);
      }
      return json({ error: "Method Not Allowed" }, 405);
    }

    return json({ error: "Not Found" }, 404);
  },
};