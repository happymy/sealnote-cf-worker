export const UI_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>备忘录</title>
<style>
  :root { --bg:#f6f7f9; --fg:#1c1f23; --muted:#6b7280; --card:#fff; --border:#e5e7eb; --accent:#2563eb; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f1115; --fg:#e5e7eb; --muted:#9ca3af; --card:#171a21; --border:#272b33; --accent:#3b82f6; }
  }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--fg); }
  header { display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--border); position:sticky; top:0; background:var(--bg); }
  header h1 { font-size:18px; margin:0; }
  header select { background:var(--card); color:var(--fg); border:1px solid var(--border); border-radius:8px; padding:7px 10px; font-size:14px; }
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
  .preview { border:1px solid var(--border); border-radius:8px; padding:12px; min-height:320px; overflow:auto; line-height:1.6; }
  .preview pre { background:rgba(127,127,127,.12); padding:10px; border-radius:6px; overflow:auto; }
  .preview code { font-family:ui-monospace, monospace; }
  .preview blockquote { border-left:3px solid var(--border); margin:8px 0; padding:4px 12px; color:var(--muted); }
  .preview img { max-width:100%; }
  .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  button.btn { border:1px solid var(--border); background:transparent; color:var(--fg); border-radius:8px; padding:9px 14px; cursor:pointer; font-size:14px; }
  button.btn.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
  button.btn.danger { color:#dc2626; border-color:#dc2626; }
  .meta { font-size:12px; color:var(--muted); }
  .empty { padding:24px; color:var(--muted); text-align:center; }
  #login { display:flex; align-items:center; justify-content:center; min-height:70vh; }
  #hiddenPw { display:flex; align-items:center; justify-content:center; min-height:70vh; }
  .login-card { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:24px; width:320px; display:flex; flex-direction:column; gap:10px; }
  .login-card h2 { margin:0 0 6px; font-size:18px; }
  .login-card input { width:100%; background:transparent; color:var(--fg); border:1px solid var(--border); border-radius:8px; padding:10px; font-size:14px; }
</style>
</head>
<body>
<div id="login" style="display:none">
  <div class="login-card">
    <h2>备忘录登录</h2>
    <input id="loginUser" placeholder="账号" autocomplete="username" />
    <input id="loginPass" type="password" placeholder="密码" autocomplete="current-password" />
    <button class="btn primary" id="loginBtn">登录</button>
    <div class="meta" id="loginErr"></div>
  </div>
</div>

<div id="hiddenPw" style="display:none">
  <div class="login-card">
    <h2>隐藏分类</h2>
    <input id="hiddenPwInput" type="password" placeholder="隐藏分类密码" autocomplete="current-password" />
    <button class="btn primary" id="hiddenPwBtn">进入</button>
    <div class="meta" id="hiddenPwErr"></div>
  </div>
</div>

<header id="hdr" style="display:none">
  <h1 id="appTitle">备忘录</h1>
  <button class="btn" id="newBtn">＋ 新建</button>
  <select id="catFilter" style="display:none"></select>
  <span class="meta" id="status" style="margin-left:auto"></span>
</header>

<div class="wrap" id="wrap" style="display:none">
  <div class="list" id="list"><div class="empty">加载中…</div></div>
  <div class="editor">
    <input id="title" placeholder="标题" />
    <input id="category" placeholder="分类（可留空）" />
    <div class="row">
      <button class="btn" id="previewBtn">预览 MD</button>
    </div>
    <textarea id="content" placeholder="写点什么…（支持 Markdown，点「预览 MD」查看渲染效果）"></textarea>
    <div id="preview" class="preview" style="display:none"></div>
    <div class="row">
      <button class="btn primary" id="saveBtn">保存</button>
      <button class="btn danger" id="delBtn">删除</button>
      <span class="meta" id="info"></span>
    </div>
  </div>
</div>

<script>
/*__MODE__*/
var currentId = null;
var allMetas = [];
var previewing = false;
var libsLoaded = false;
var token = localStorage.getItem("memoToken") || "";
var hiddenPw = sessionStorage.getItem("memoHiddenPw") || "";

function $(id) { return document.getElementById(id); }
function setStatus(msg) { $("status").textContent = msg; }
function fmt(iso) { try { return new Date(iso).toLocaleString(); } catch (e) { return iso; } }
function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

if (HIDDEN) {
  $("appTitle").textContent = "备忘录 · 隐藏分类";
  document.title = "备忘录（隐藏）";
}

function showLogin() {
  $("login").style.display = "flex";
  $("hiddenPw").style.display = "none";
  $("hdr").style.display = "none";
  $("wrap").style.display = "none";
}
function showHiddenPw() {
  $("login").style.display = "none";
  $("hiddenPw").style.display = "flex";
  $("hdr").style.display = "none";
  $("wrap").style.display = "none";
}
function showApp() {
  $("login").style.display = "none";
  $("hiddenPw").style.display = "none";
  if (HIDDEN && !hiddenPw) { showHiddenPw(); return; }
  $("hdr").style.display = "";
  $("wrap").style.display = "";
  loadList();
}

async function doLogin() {
  try {
    var res = await api("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: $("loginUser").value, password: $("loginPass").value }),
    });
    token = res.token;
    localStorage.setItem("memoToken", token);
    $("loginErr").textContent = "";
    showApp();
  } catch (e) { $("loginErr").textContent = e.message; }
}

function listUrl() { return HIDDEN ? "/api/memos?hidden=1" : "/api/memos"; }
function listHeaders() {
  var h = { "Content-Type": "application/json" };
  if (HIDDEN) { h["X-Memo-Path"] = HIDDEN_PATH; h["X-Hidden-Password"] = hiddenPw; }
  return h;
}

async function api(path, opts) {
  opts = opts || {};
  opts.headers = Object.assign({}, opts.headers);
  if (token) opts.headers["Authorization"] = "Bearer " + token;
  var res = await fetch(path, opts);
  var data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) throw Object.assign(new Error((data && data.error) || ("HTTP " + res.status)), { status: res.status });
  return data;
}

function renderList() {
  var filter = $("catFilter").value;
  var list = $("list");
  list.innerHTML = "";
  var shown = allMetas.filter(function (m) { return !filter || m.category === filter; });
  if (!shown.length) {
    list.innerHTML = '<div class="empty">' + (allMetas.length ? "该分类下没有备忘录" : "还没有备忘录，点「＋ 新建」") + "</div>";
    return;
  }
  shown.forEach(function (m) {
    var b = document.createElement("button");
    b.className = "item" + (m.id === currentId ? " active" : "");
    var t = document.createElement("div");
    t.className = "t";
    t.textContent = m.title || "（无标题）";
    var d = document.createElement("div");
    d.className = "d";
    d.textContent = (m.category ? "[" + m.category + "] " : "") + fmt(m.updatedAt);
    b.appendChild(t); b.appendChild(d);
    b.onclick = function () { openMemo(m.id); };
    list.appendChild(b);
  });
}

function rebuildCatFilter() {
  var sel = $("catFilter");
  var cur = sel.value;
  var cats = [];
  allMetas.forEach(function (m) { if (m.category && cats.indexOf(m.category) < 0) cats.push(m.category); });
  sel.innerHTML = "";
  if (!cats.length) { sel.style.display = "none"; return; }
  sel.style.display = "";
  var o0 = document.createElement("option");
  o0.value = ""; o0.textContent = "全部分类";
  sel.appendChild(o0);
  cats.forEach(function (c) {
    var o = document.createElement("option");
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  });
  sel.value = cur === "" || cats.indexOf(cur) >= 0 ? cur : "";
}

async function loadList() {
  try {
    allMetas = await api(listUrl(), { headers: listHeaders() });
    rebuildCatFilter();
    renderList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    if (HIDDEN && e.status === 403) {
      hiddenPw = "";
      sessionStorage.removeItem("memoHiddenPw");
      $("hiddenPwErr").textContent = e.message;
      showHiddenPw();
      return;
    }
    setStatus("加载失败：" + e.message);
  }
}

function showEditor() {
  previewing = false;
  $("preview").style.display = "none";
  $("content").style.display = "";
  $("previewBtn").textContent = "预览 MD";
}

async function openMemo(id) {
  try {
    var memo = await api("/api/memos/" + encodeURIComponent(id));
    currentId = memo.id;
    $("title").value = memo.title || "";
    $("category").value = memo.category || "";
    if (memo.needKey) {
      $("content").value = "";
      $("info").textContent = "已加密，但服务端缺少 MEMO_KEY，无法解密";
    } else {
      $("content").value = memo.content || "";
      $("info").textContent = "更新于 " + fmt(memo.updatedAt);
    }
    showEditor();
    setStatus("");
    renderList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    setStatus("打开失败：" + e.message);
  }
}

function loadScript(url, cb) {
  var s = document.createElement("script");
  s.src = url;
  s.onload = function () { cb(true); };
  s.onerror = function () { cb(false); };
  document.head.appendChild(s);
}

function loadMdLibs(cb) {
  if (libsLoaded) return cb(!!window.marked);
  loadScript("https://cdn.jsdelivr.net/npm/marked@12/marked.min.js", function (ok) {
    if (!ok) loadScript("https://cdn.jsdmirror.com/npm/marked@12/marked.min.js", function (ok2) { loadPurify(cb, ok2); });
    else loadPurify(cb, true);
  });
}

function loadPurify(cb, markedOk) {
  loadScript("https://cdn.jsdelivr.net/npm/dompurify@3/dist/purify.min.js", function (ok) {
    if (!ok) loadScript("https://cdn.jsdmirror.com/npm/dompurify@3/dist/purify.min.js", function () { libsLoaded = true; cb(markedOk); });
    else { libsLoaded = true; cb(markedOk); }
  });
}

$("previewBtn").onclick = function () {
  if (previewing) { showEditor(); return; }
  loadMdLibs(function (ok) {
    var raw = $("content").value;
    var html;
    if (ok && window.marked) {
      html = marked.parse(raw);
      if (window.DOMPurify) html = DOMPurify.sanitize(html);
    } else {
      html = "<pre>" + esc(raw) + "</pre>";
    }
    $("preview").innerHTML = html;
    $("preview").style.display = "block";
    $("content").style.display = "none";
    $("previewBtn").textContent = "编辑";
    previewing = true;
  });
};

async function save() {
  var body = { title: $("title").value, content: $("content").value, category: $("category").value, hidden: HIDDEN };
  var url = currentId ? "/api/memos/" + encodeURIComponent(currentId) : "/api/memos";
  try {
    var meta = await api(url, { method: currentId ? "PUT" : "POST", headers: listHeaders(), body: JSON.stringify(body) });
    currentId = meta.id;
    showEditor();
    $("info").textContent = "已保存 · " + fmt(meta.updatedAt);
    setStatus("已保存");
    loadList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    setStatus("保存失败：" + e.message);
  }
}

async function remove() {
  if (!currentId) return;
  if (!confirm("删除这条备忘录？")) return;
  try {
    await api("/api/memos/" + encodeURIComponent(currentId), { method: "DELETE" });
    newMemo();
    setStatus("已删除");
    loadList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    setStatus("删除失败：" + e.message);
  }
}

function newMemo() {
  currentId = null;
  $("title").value = ""; $("content").value = ""; $("category").value = "";
  $("info").textContent = "";
  showEditor();
  setStatus("新建");
  renderList();
}

$("loginBtn").onclick = doLogin;
$("loginPass").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
$("hiddenPwBtn").onclick = function () {
  hiddenPw = $("hiddenPwInput").value;
  sessionStorage.setItem("memoHiddenPw", hiddenPw);
  showApp();
};
$("hiddenPwInput").addEventListener("keydown", function (e) { if (e.key === "Enter") $("hiddenPwBtn").click(); });
$("newBtn").onclick = newMemo;
$("saveBtn").onclick = save;
$("delBtn").onclick = remove;
$("catFilter").onchange = renderList;
$("content").addEventListener("keydown", function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); }
});

if (token) showApp(); else showLogin();
</script>
</body>
</html>`;