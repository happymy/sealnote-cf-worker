import { UI_HTML } from "./ui";

export interface Env {
  MEMO_KV: KVNamespace;
}

// KV 单值上限 25 MiB（官方文档），分片按 1 MiB 切：控制单次调用 KV 操作数，
// 大备忘录可并行读写，避免一个超大值。
const CHUNK_SIZE = 1 << 20;
const PBKDF2_ITERATIONS = 100_000;

interface MemoMeta {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  encrypted: boolean;
  chunks: number;
  salt?: string; // base64，仅加密时
  iv?: string; // base64，仅加密时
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

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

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
  title: string | undefined,
  content: string,
  password?: string,
): Promise<MemoMeta> {
  const old = await readMeta(kv, id);
  const now = new Date().toISOString();
  const meta: MemoMeta = {
    id,
    title: title ?? old?.title ?? "",
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    encrypted: !!password,
    chunks: 0,
  };
  let bytes = new TextEncoder().encode(content);
  if (password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    bytes = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
    meta.salt = b64(salt);
    meta.iv = b64(iv);
  }
  meta.chunks = await writeChunks(kv, id, bytes, old?.chunks ?? 0);
  await kv.put(metaKey(id), JSON.stringify(meta));
  return meta;
}

async function readMemo(kv: KVNamespace, id: string, password?: string): Promise<Record<string, unknown> | null> {
  const meta = await readMeta(kv, id);
  if (!meta) return null;
  if (meta.encrypted && !password) return { ...meta, content: null, needPassword: true };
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
    const key = await deriveKey(password as string, unb64(meta.salt as string));
    try {
      content = new TextDecoder().decode(
        await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(meta.iv as string) }, key, bytes),
      );
    } catch {
      throw new Error("密码错误");
    }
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

async function listMemos(kv: KVNamespace): Promise<MemoMeta[]> {
  const listed = await kv.list({ prefix: "memo:" });
  const ids = listed.keys.map((k) => k.name).filter((n) => n.endsWith("/meta")).map((n) => n.slice(5, -5));
  const metas = (await Promise.all(ids.map((id) => readMeta(kv, id)))).filter((m): m is MemoMeta => !!m);
  metas.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return metas;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/") {
      return new Response(UI_HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    if (!path.startsWith("/api/")) return json({ error: "Not Found" }, 404);

    const kv = env.MEMO_KV;

    if (path === "/api/memos") {
      if (request.method === "GET") return json(await listMemos(kv));
      if (request.method === "POST") {
        const body = await request.json<{ title?: string; content?: string; password?: string }>().catch(() => null);
        if (!body || typeof body.content !== "string") return json({ error: "content 必填" }, 400);
        const id = crypto.randomUUID();
        return json(await saveMemo(kv, id, body.title, body.content, body.password), 201);
      }
      return json({ error: "Method Not Allowed" }, 405);
    }

    const m = path.match(/^\/api\/memos\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const password = request.headers.get("X-Memo-Password") ?? url.searchParams.get("password") ?? undefined;

      if (request.method === "GET") {
        try {
          const memo = await readMemo(kv, id, password);
          return memo ? json(memo) : json({ error: "Not Found" }, 404);
        } catch (e) {
          if ((e as Error).message === "密码错误") return json({ error: "密码错误" }, 400);
          throw e;
        }
      }
      if (request.method === "PUT") {
        const old = await readMeta(kv, id);
        if (!old) return json({ error: "Not Found" }, 404);
        const body = await request.json<{ title?: string; content?: string; password?: string }>().catch(() => null);
        if (!body || typeof body.content !== "string") return json({ error: "content 必填" }, 400);
        if (old.encrypted && !body.password && !password) return json({ error: "加密备忘录需要密码" }, 400);
        return json(await saveMemo(kv, id, body.title, body.content, body.password ?? password));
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