// API 安全边界回归：鉴权、隐藏门槛、类型校验、长度上限、非法 id、分享 token。
//   npm run dev      # 另开一个终端
//   npm run check
// 只允许本地地址（部分用例会创建/删除数据）。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const BASE = process.env.BASE || "http://127.0.0.1:8787";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(BASE) && process.env.E2E_ALLOW_DESTRUCTIVE !== "1") {
  console.error(`拒绝在 ${BASE} 运行：用例会写数据。确认无误请设 E2E_ALLOW_DESTRUCTIVE=1。`);
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }),
);

const results = [];
const check = (name, ok, extra) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  [" + extra + "]" : ""));
};

const req = async (path, { method = "GET", token, hidden = false, body, headers: extra } = {}) => {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (hidden) { headers["X-Memo-Path"] = env.HIDDEN_PATH; headers["X-Hidden-Password"] = env.HIDDEN_PASSWORD; }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  Object.assign(headers, extra || {});
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
};

// 1. 鉴权
check("未登录访问 /api/memos → 401", (await req("/api/memos")).status === 401);
check("错误密码 → 401", (await req("/api/login", { method: "POST", body: { user: env.AUTH_USER, password: "wrong" } })).status === 401);
check("/api/login 用 GET → 405", (await req("/api/login")).status === 405);
check(
  "登录体过大 → 413",
  (await req("/api/login", { method: "POST", body: { user: "a".repeat(5000), password: "x" } })).status === 413,
);

const login = await req("/api/login", { method: "POST", body: { user: env.AUTH_USER, password: env.AUTH_PASSWORD } });
const token = login.data?.token;
check("正确密码 → 拿到 token", login.status === 200 && !!token);

// 2. 类型与长度校验
const mk = async (body, opts = {}) => req("/api/memos", { method: "POST", token, body, ...opts });
check("hidden 传字符串 → 400", (await mk({ content: "x", hidden: "true" })).status === 400);
check("pinned 传数字 → 400", (await mk({ content: "x", pinned: 1 })).status === 400);
check("标题超长 → 400", (await mk({ content: "x", title: "a".repeat(301) })).status === 400);
check("标签超过 20 个 → 400", (await mk({ content: "x", tags: Array(21).fill("t") })).status === 400);
check("标签单条超长 → 400", (await mk({ content: "x", tags: ["a".repeat(41)] })).status === 400);
check("enc 非法值 → 400", (await mk({ content: "x", enc: "plain" })).status === 400);

const ok = await mk({ content: "hello", title: "回归" });
const id = ok.data?.id;
check("正常创建 → 201", ok.status === 201 && !!id);

// 3. 非法 id
check("非 UUID id → 404", (await req("/api/memos/not-a-uuid", { token })).status === 404);
check("非法百分号编码 → 404（不 500）", (await req("/api/memos/%E0%A4%A", { token })).status === 404);

// 4. 隐藏分类门槛
check("创建 hidden 条目不带隐藏头 → 403", (await mk({ content: "x", hidden: true })).status === 403);
const hid = await mk({ content: "secret", hidden: true }, { hidden: true });
check("带隐藏头创建 hidden 条目 → 201", hid.status === 201);
const hidId = hid.data?.id;
check("普通登录读 hidden 条目 → 403", (await req("/api/memos/" + hidId, { token })).status === 403);
check("普通登录 hidden 列表 → 403", (await req("/api/memos?hidden=1", { token })).status === 403);
check("普通登录 hidden 回收站 → 403", (await req("/api/trash?hidden=1", { token })).status === 403);
check("普通登录备份隐藏分类 → 403", (await req("/api/backup?hidden=1", { method: "POST", token })).status === 403);
check("普通登录恢复隐藏分类 → 403", (await req("/api/restore-backup?hidden=1", { method: "POST", token })).status === 403);
check("带隐藏头读 hidden 条目 → 200", (await req("/api/memos/" + hidId, { token, hidden: true })).status === 200);
check("hidden 条目不出现在普通列表", !(await req("/api/memos", { token })).data.some((m) => m.id === hidId));
check(
  "跨分类改 hidden 不带内容 → 400",
  (await req("/api/memos/" + hidId, { method: "PUT", token, hidden: true, body: { hidden: false } })).status === 400,
);

// 5. 分享
const share = await req("/api/memos/" + id + "/share", { method: "POST", token, body: { ttlDays: 1 } });
check("创建分享 → token", share.status === 200 && !!share.data?.token);
check("分享 token 非 UUID → 404", (await req("/api/share/not-a-uuid")).status === 404);
check("分享 token 含非法编码 → 404", (await req("/api/share/%zz")).status === 404);

// 6. 清理
await req("/api/memos/" + id + "/permanent", { method: "DELETE", token });
await req("/api/memos/" + hidId + "/permanent", { method: "DELETE", token, hidden: true });

// 7. 多点登录计数
const s1 = await req("/api/sessions", { token });
check("登录点计数 → count ≥ 1", s1.status === 200 && s1.data?.count >= 1);
const login2 = await req("/api/login", {
  method: "POST",
  body: { user: env.AUTH_USER, password: env.AUTH_PASSWORD },
  headers: { "User-Agent": "MemoTest-Device2/1.0" },
});
check("第二处登录 → 新 token", login2.status === 200 && !!login2.data?.token);
const token2 = login2.data?.token;
check("两处登录 → count ≥ 2", (await req("/api/sessions", { token: token2 })).data?.count >= 2);
// 同一 IP + UA 再登录一次：应合并成同一个点，不增加计数
const before = (await req("/api/sessions", { token: token2 })).data?.count;
const login1b = await req("/api/login", { method: "POST", body: { user: env.AUTH_USER, password: env.AUTH_PASSWORD } });
check("同设备再登录 → 点数不变", (await req("/api/sessions", { token: login1b.data?.token })).data?.count === before);
await req("/api/logout", { method: "POST", token: login1b.data?.token });
await req("/api/logout", { method: "POST", token: token2 });
check("注销后该 token → 401", (await req("/api/memos", { token: token2 })).status === 401);

// 8. 假密码（销毁全部数据，放最后）
check("MEMO_SALT 已配置且不同于真密码", !!env.MEMO_SALT && env.MEMO_SALT !== env.AUTH_PASSWORD);
await mk({ content: "将被销毁", title: "假密码前" });
const decoy = await req("/api/login", { method: "POST", body: { user: env.AUTH_USER, password: env.MEMO_SALT } });
check("假密码登录 → 200 + token", decoy.status === 200 && !!decoy.data?.token);
const decoyToken = decoy.data?.token;
check("假密码后旧会话 → 401", (await req("/api/memos", { token })).status === 401);
check("假密码后列表为空", (await req("/api/memos", { token: decoyToken })).data?.length === 0);
check("假密码后只剩 1 个登录点", (await req("/api/sessions", { token: decoyToken })).data?.count === 1);
await req("/api/logout", { method: "POST", token: decoyToken });

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
