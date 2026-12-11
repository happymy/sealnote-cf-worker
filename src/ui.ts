export const UI_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>备忘录</title>
<style>
  :root { --bg:#f6f7f9; --fg:#1c1f23; --muted:#6b7280; --card:#fff; --border:#e5e7eb; --accent:#2563eb; --enc:#b45309; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f1115; --fg:#e5e7eb; --muted:#9ca3af; --card:#171a21; --border:#272b33; --accent:#3b82f6; --enc:#f59e0b; }
  }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--fg); }
  header { display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--border); position:sticky; top:0; background:var(--bg); }
  header h1 { font-size:18px; margin:0; }
  .wrap { display:grid; grid-template-columns: 280px 1fr; gap:16px; padding:16px; max-width:1100px; margin:0 auto; }
  @media (max-width:720px){ .wrap{ grid-template-columns:1fr; } }
  .list { background:var(--card); border:1px solid var(--border); border-radius:10px; overflow:hidden; align-self:start; }
  .list button.item { display:block; width:100%; text-align:left; padding:10px 12px; border:0; border-bottom:1px solid var(--border); background:transparent; color:var(--fg); cursor:pointer; font-size:14px; }
  .list button.item:hover { background:rgba(127,127,127,.08); }
  .list button.item.active { background:rgba(37,99,235,.12); }
  .list .t { font-weight:600; }
  .list .d { font-size:12px; color:var(--muted); }
  .editor { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px; display:flex; flex-direction:column; gap:10px; }
  .editor input, .editor textarea { width:100%; background:transparent; color:var(--fg); border:1px solid var(--border); border-radius:8px; padding:10px; font-size:14px; }
  .editor textarea { min-height:320px; resize:vertical; font-family:ui-monospace, monospace; }
  .row { display:flex; gap:8px; flex-wrap:wrap; }
  .row input { flex:1; min-width:160px; }
  button.btn { border:1px solid var(--border); background:transparent; color:var(--fg); border-radius:8px; padding:9px 14px; cursor:pointer; font-size:14px; }
  button.btn.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
  button.btn.danger { color:#dc2626; border-color:#dc2626; }
  .meta { font-size:12px; color:var(--muted); }
  .locked { color:var(--enc); font-size:13px; }
  .empty { padding:24px; color:var(--muted); text-align:center; }
</style>
</head>
<body>
<header>
  <h1>备忘录</h1>
  <button class="btn" id="newBtn">＋ 新建</button>
  <span class="meta" id="status" style="margin-left:auto"></span>
</header>

<div class="wrap">
  <div class="list" id="list"><div class="empty">加载中…</div></div>
  <div class="editor">
    <input id="title" placeholder="标题" />
    <div class="row">
      <input id="password" type="password" placeholder="密码（留空 = 不加密）" />
    </div>
    <div id="lockHint" class="locked" style="display:none">🔒 该备忘录已加密，输入密码后可查看 / 保存</div>
    <textarea id="content" placeholder="写点什么…"></textarea>
    <div class="row">
      <button class="btn primary" id="saveBtn">保存</button>
      <button class="btn danger" id="delBtn">删除</button>
      <span class="meta" id="info"></span>
    </div>
  </div>
</div>

<script>
const $ = (id) => document.getElementById(id);
let currentId = null;
let currentEncrypted = false;

function setStatus(msg) { $("status").textContent = msg; }

function fmt(iso) {
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

async function api(path, opts) {
  const res = await fetch(path, opts);
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error((data && data.error) || ("HTTP " + res.status));
  return data;
}

async function loadList() {
  try {
    const metas = await api("/api/memos");
    const list = $("list");
    list.innerHTML = "";
    if (!metas.length) { list.innerHTML = '<div class="empty">还没有备忘录，点「＋ 新建」</div>'; return; }
    for (const m of metas) {
      const b = document.createElement("button");
      b.className = "item" + (m.id === currentId ? " active" : "");
      const t = document.createElement("div");
      t.className = "t";
      t.textContent = (m.encrypted ? "🔒 " : "") + (m.title || "（无标题）");
      const d = document.createElement("div");
      d.className = "d";
      d.textContent = fmt(m.updatedAt);
      b.appendChild(t); b.appendChild(d);
      b.onclick = () => openMemo(m.id);
      list.appendChild(b);
    }
  } catch (e) { setStatus("加载失败：" + e.message); }
}

async function openMemo(id) {
  const pw = $("password").value;
  try {
    const memo = await api("/api/memos/" + encodeURIComponent(id) + (pw ? "?password=" + encodeURIComponent(pw) : ""));
    currentId = memo.id;
    currentEncrypted = !!memo.encrypted;
    $("title").value = memo.title || "";
    $("lockHint").style.display = memo.needPassword ? "block" : "none";
    if (memo.needPassword) {
      $("content").value = "";
      $("info").textContent = "已加密，输入密码后回车或再点一次打开";
      return;
    }
    $("content").value = memo.content || "";
    $("info").textContent = "更新于 " + fmt(memo.updatedAt);
    setStatus("");
    loadList();
  } catch (e) { setStatus("打开失败：" + e.message); }
}

async function save() {
  const body = { title: $("title").value, content: $("content").value };
  const pw = $("password").value;
  if (pw) body.password = pw;
  try {
    if (currentId) {
      const meta = await api("/api/memos/" + encodeURIComponent(currentId), {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      currentEncrypted = !!meta.encrypted;
      $("lockHint").style.display = "none";
      $("info").textContent = "已保存 · " + fmt(meta.updatedAt);
    } else {
      const meta = await api("/api/memos", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      currentId = meta.id;
      currentEncrypted = !!meta.encrypted;
      $("info").textContent = "已创建 · " + fmt(meta.updatedAt);
    }
    setStatus("已保存");
    loadList();
  } catch (e) { setStatus("保存失败：" + e.message); }
}

async function remove() {
  if (!currentId) return;
  if (!confirm("删除这条备忘录？")) return;
  try {
    await api("/api/memos/" + encodeURIComponent(currentId), { method: "DELETE" });
    newMemo();
    setStatus("已删除");
    loadList();
  } catch (e) { setStatus("删除失败：" + e.message); }
}

function newMemo() {
  currentId = null; currentEncrypted = false;
  $("title").value = ""; $("content").value = ""; $("password").value = "";
  $("lockHint").style.display = "none"; $("info").textContent = "";
  setStatus("新建");
  loadList();
}

$("newBtn").onclick = newMemo;
$("saveBtn").onclick = save;
$("delBtn").onclick = remove;
$("content").addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); }
});
$("password").addEventListener("keydown", (e) => { if (e.key === "Enter" && currentId) openMemo(currentId); });

loadList();
</script>
</body>
</html>`;