export const UI_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="manifest" href="/manifest.webmanifest" />
<title>备忘录</title>
<style>
  :root { --bg:#f6f7f9; --fg:#1c1f23; --muted:#6b7280; --card:#fff; --border:#e5e7eb; --accent:#2563eb; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f1115; --fg:#e5e7eb; --muted:#9ca3af; --card:#171a21; --border:#272b33; --accent:#3b82f6; }
  }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--fg); }
  header { display:flex; align-items:center; gap:10px; padding:10px 14px; border-bottom:1px solid var(--border); position:sticky; top:0; background:var(--bg); z-index:5; flex-wrap:wrap; }
  header h1 { font-size:17px; margin:0; white-space:nowrap; }
  header select, .toolbar input { background:var(--card); color:var(--fg); border:1px solid var(--border); border-radius:8px; padding:7px 10px; font-size:13px; }
  .toolbar { display:flex; gap:8px; padding:8px 14px; flex-wrap:wrap; align-items:center; border-bottom:1px solid var(--border); }
  .toolbar input[type="search"] { flex:1; min-width:140px; }
  .wrap { display:grid; grid-template-columns: 280px 1fr; gap:14px; padding:14px; max-width:1100px; margin:0 auto; }
  @media (max-width:720px){ .wrap{ grid-template-columns:1fr; } }
  .list { background:var(--card); border:1px solid var(--border); border-radius:10px; overflow:hidden; align-self:start; }
  .list button.item { display:block; width:100%; text-align:left; padding:9px 12px; border:0; border-bottom:1px solid var(--border); background:transparent; color:var(--fg); cursor:pointer; font-size:14px; }
  .list button.item:hover { background:rgba(127,127,127,.08); }
  .list button.item.active { background:rgba(37,99,235,.12); }
  .list .t { font-weight:600; }
  .list .d { font-size:12px; color:var(--muted); }
  .list .row-btns { display:flex; gap:6px; margin-top:6px; }
  .editor { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:8px; }
  .editor input, .editor textarea { width:100%; background:transparent; color:var(--fg); border:1px solid var(--border); border-radius:8px; padding:9px; font-size:14px; }
  .editor textarea { min-height:300px; resize:vertical; font-family:ui-monospace, monospace; }
  .two { display:flex; gap:8px; }
  .preview { border:1px solid var(--border); border-radius:8px; padding:12px; min-height:300px; overflow:auto; line-height:1.6; }
  .preview pre { background:rgba(127,127,127,.12); padding:10px; border-radius:6px; overflow:auto; }
  .preview code { font-family:ui-monospace, monospace; }
  .preview blockquote { border-left:3px solid var(--border); margin:8px 0; padding:4px 12px; color:var(--muted); }
  .preview img { max-width:100%; }
  .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  button.btn { border:1px solid var(--border); background:transparent; color:var(--fg); border-radius:8px; padding:7px 12px; cursor:pointer; font-size:13px; white-space:nowrap; }
  button.btn.primary { background:var(--accent); color:#fff; border-color:var(--accent); }
  button.btn.danger { color:#dc2626; border-color:#dc2626; }
  button.btn.on { background:rgba(37,99,235,.15); border-color:var(--accent); }
  .meta { font-size:12px; color:var(--muted); }
  .empty { padding:24px; color:var(--muted); text-align:center; }
  #login, #hiddenPw { display:flex; align-items:center; justify-content:center; min-height:70vh; }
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
  <button class="btn" id="logoutBtn">注销</button>
</header>

<div class="toolbar" id="toolbar" style="display:none">
  <input type="search" id="searchBox" placeholder="搜索标题/分类/标签…" />
  <button class="btn" id="trashBtn">回收站</button>
  <button class="btn" id="exportBtn">导出 JSON</button>
  <button class="btn" id="importBtn">导入</button>
  <input type="file" id="importFile" accept=".json" style="display:none" />
  <button class="btn" id="backupBtn">备份</button>
  <button class="btn" id="restoreBackupBtn">恢复备份</button>
</div>

<div class="wrap" id="wrap" style="display:none">
  <div class="list" id="list"><div class="empty">加载中…</div></div>
  <div class="editor">
    <input id="title" placeholder="标题" />
    <div class="two">
      <input id="category" placeholder="分类（可留空）" />
      <input id="tags" placeholder="标签（逗号分隔）" />
    </div>
    <div class="row">
      <button class="btn" id="pinBtn" aria-pressed="false">📌 置顶</button>
      <button class="btn" id="favBtn" aria-pressed="false">⭐ 收藏</button>
      <button class="btn" id="previewBtn">预览 MD</button>
      <button class="btn" id="restorePrevBtn" style="display:none">恢复上一版</button>
    </div>
    <textarea id="content" placeholder="写点什么…（支持 Markdown）"></textarea>
    <div id="preview" class="preview" style="display:none"></div>
    <div class="row">
      <button class="btn primary" id="saveBtn">保存</button>
      <button class="btn danger" id="delBtn">删除</button>
      <input type="number" id="ttlDays" value="7" min="1" max="365" style="width:64px" title="分享天数" />
      <button class="btn" id="shareBtn">分享</button>
      <button class="btn" id="unshareBtn" style="display:none">撤销分享</button>
    </div>
    <input id="shareLink" readonly style="display:none" onclick="this.select()" />
    <span class="meta" id="info"></span>
  </div>
</div>

<script>
/*__MODE__*/
var currentId = null;
var currentMeta = null;
var allMetas = [];
var previewing = false;
var libsLoaded = false;
var token = sessionStorage.getItem("memoToken") || "";
var normalKey = null;
var hiddenKey = null;
var pendingPinned = false;
var pendingFavorite = false;
var autosaveOff = false;
var autosaveTimer = null;
var saving = false;
var trashView = false;

function $(id) { return document.getElementById(id); }
function setStatus(msg) { $("status").textContent = msg; }
function fmt(iso) { try { return new Date(iso).toLocaleString(); } catch (e) { return iso; } }
function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }

if (HIDDEN) {
  $("appTitle").textContent = "备忘录 · 隐藏分类";
  document.title = "备忘录（隐藏）";
}

/* ---------- E2E 加密 ---------- */
function bytesToB64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
function b64ToBytes(b) { var bin = atob(b); var out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function bytesToB64url(bytes) { return bytesToB64(bytes).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, ""); }
function b64urlToBytes(s) { var b = s.replace(/-/g, "+").replace(/_/g, "/"); return b64ToBytes(b + "=".repeat((4 - (b.length % 4)) % 4)); }

async function deriveKeyFromPassword(pw, saltStr) {
  var base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: new TextEncoder().encode(saltStr), iterations: 100000, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

async function importStored(rawB64url) {
  return crypto.subtle.importKey("raw", b64urlToBytes(rawB64url), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptContent(text, key) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  var ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  var combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv, 0); combined.set(ct, iv.length);
  return bytesToB64(combined);
}

async function decryptContent(b64str, key) {
  var combined = b64ToBytes(b64str);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: combined.slice(0, 12) }, key, combined.slice(12)));
}

function keyFor(hiddenFlag) { return hiddenFlag ? hiddenKey : normalKey; }

/* ---------- 视图切换 ---------- */
function showLogin() {
  $("login").style.display = "flex";
  $("hiddenPw").style.display = "none";
  $("hdr").style.display = "none";
  $("toolbar").style.display = "none";
  $("wrap").style.display = "none";
}
function showHiddenPw() {
  $("login").style.display = "none";
  $("hiddenPw").style.display = "flex";
  $("hdr").style.display = "none";
  $("toolbar").style.display = "none";
  $("wrap").style.display = "none";
}
function showApp() {
  $("login").style.display = "none";
  $("hiddenPw").style.display = "none";
  if (HIDDEN && !hiddenKey) { showHiddenPw(); return; }
  $("hdr").style.display = "";
  $("toolbar").style.display = "";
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
    sessionStorage.setItem("memoToken", token);
    var k = await deriveKeyFromPassword($("loginPass").value, "memo-normal-v1");
    normalKey = k;
    sessionStorage.setItem("memoNormalKey", bytesToB64url(new Uint8Array(await crypto.subtle.exportKey("raw", k))));
    $("loginErr").textContent = "";
    showApp();
  } catch (e) { $("loginErr").textContent = e.message; }
}

async function doLogout() {
  try { await api("/api/logout", { method: "POST" }); } catch (e) {}
  sessionStorage.clear();
  token = ""; normalKey = null; hiddenKey = null; currentId = null; currentMeta = null;
  showLogin();
}

/* ---------- API ---------- */
function listUrl() { return trashView ? "/api/trash" : (HIDDEN ? "/api/memos?hidden=1" : "/api/memos"); }
function listHeaders() {
  var h = { "Content-Type": "application/json" };
  if (HIDDEN && !trashView) { h["X-Memo-Path"] = HIDDEN_PATH; h["X-Hidden-Password"] = sessionStorage.getItem("memoHiddenPwRaw") || ""; }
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

/* ---------- 列表 ---------- */
function matchQuery(m) {
  var q = $("searchBox").value.trim().toLowerCase();
  if (!q) return true;
  return ((m.title || "") + " " + (m.category || "") + " " + (m.tags || []).join(" ")).toLowerCase().indexOf(q) >= 0;
}

function renderList() {
  var filter = $("catFilter").value;
  var list = $("list");
  list.innerHTML = "";
  var shown = allMetas.filter(function (m) {
    if (trashView) return true;
    return (!filter || m.category === filter) && matchQuery(m);
  });
  if (!shown.length) {
    list.innerHTML = '<div class="empty">' + (trashView ? "回收站是空的" : (allMetas.length ? "没有匹配项" : "还没有备忘录，点「＋ 新建」")) + "</div>";
    return;
  }
  shown.forEach(function (m) {
    var b = document.createElement("button");
    b.className = "item" + (m.id === currentId ? " active" : "");
    var t = document.createElement("div");
    t.className = "t";
    t.textContent = (m.pinned ? "📌 " : "") + (m.favorite ? "⭐ " : "") + (m.title || "（无标题）");
    var d = document.createElement("div");
    d.className = "d";
    d.textContent = trashView
      ? "[回收站 " + fmt(m.deletedAt) + "]"
      : ((m.category ? "[" + m.category + "] " : "") + (m.tags && m.tags.length ? "{" + m.tags.join(",") + "} " : "") + fmt(m.updatedAt));
    b.appendChild(t); b.appendChild(d);
    if (trashView) {
      var rb = document.createElement("div");
      rb.className = "row-btns";
      var r1 = document.createElement("button");
      r1.className = "btn"; r1.textContent = "恢复";
      r1.onclick = function (ev) { ev.stopPropagation(); restoreFromTrash(m.id); };
      var r2 = document.createElement("button");
      r2.className = "btn danger"; r2.textContent = "彻底删除";
      r2.onclick = function (ev) { ev.stopPropagation(); permanentDelete(m.id); };
      rb.appendChild(r1); rb.appendChild(r2);
      b.appendChild(rb);
    } else {
      b.onclick = function () { openMemo(m.id); };
    }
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
    var metas = await api(listUrl(), { headers: listHeaders() });
    if (!trashView && HIDDEN) metas = metas.filter(function (m) { return m.hidden !== false; });
    allMetas = metas;
    if (!trashView) rebuildCatFilter();
    renderList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    if (HIDDEN && e.status === 403) {
      hiddenKey = null;
      sessionStorage.removeItem("memoHiddenPwRaw");
      $("hiddenPwErr").textContent = e.message;
      showHiddenPw();
      return;
    }
    setStatus("加载失败：" + e.message);
  }
}

/* ---------- 编辑器 ---------- */
function setToggle(btn, on) {
  btn.classList.toggle("on", on);
  btn.setAttribute("aria-pressed", on ? "true" : "false");
}

function showEditor() {
  previewing = false;
  $("preview").style.display = "none";
  $("content").style.display = "";
  $("previewBtn").textContent = "预览 MD";
  setToggle($("pinBtn"), pendingPinned);
  setToggle($("favBtn"), pendingFavorite);
  updateShareUi();
}

function updateShareUi() {
  var shared = currentMeta && currentMeta.share && new Date(currentMeta.share.expiresAt).getTime() > Date.now();
  $("unshareBtn").style.display = shared ? "" : "none";
  if (!shared) $("shareLink").style.display = "none";
}

async function openMemo(id) {
  try {
    var memo = await api("/api/memos/" + encodeURIComponent(id));
    currentId = memo.id;
    currentMeta = memo;
    autosaveOff = false;
    pendingPinned = !!memo.pinned;
    pendingFavorite = !!memo.favorite;
    $("title").value = memo.title || "";
    $("category").value = memo.category || "";
    $("tags").value = (memo.tags || []).join(",");
    if (memo.content && typeof memo.content === "object" && memo.content.needKey) {
      $("content").value = "";
      $("info").textContent = "旧版服务端加密但缺少密钥，无法解密";
    } else if (memo.enc === "e2e") {
      var key = keyFor(memo.hidden);
      $("content").value = key ? await decryptContent(memo.content, key) : "";
      if (!key) $("info").textContent = "已 E2E 加密，但本会话缺少对应密钥";
    } else {
      $("content").value = memo.content || "";
    }
    $("restorePrevBtn").style.display = memo.hasPrev ? "" : "none";
    showEditor();
    $("info").textContent = "更新于 " + fmt(memo.updatedAt);
    setStatus("");
    renderList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    setStatus("打开失败：" + e.message);
  }
}

function parseTags(s) {
  return s.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean);
}

async function save(silent) {
  if (saving) return;
  saving = true;
  try {
    var key = HIDDEN ? hiddenKey : normalKey;
    var body = {
      title: $("title").value,
      category: $("category").value,
      tags: parseTags($("tags").value),
      pinned: pendingPinned,
      favorite: pendingFavorite,
      hidden: HIDDEN,
    };
    if (key) {
      body.content = await encryptContent($("content").value, key);
      body.enc = "e2e";
    } else {
      body.content = $("content").value;
    }
    if (currentId) {
      body.baseUpdatedAt = currentMeta ? currentMeta.updatedAt : undefined;
      var meta = await api("/api/memos/" + encodeURIComponent(currentId), {
        method: "PUT", headers: listHeaders(), body: JSON.stringify(body),
      });
      currentMeta = meta;
      $("restorePrevBtn").style.display = "";
      showEditor();
      if (!silent) $("info").textContent = "已保存 · " + fmt(meta.updatedAt);
      setStatus(silent ? "已自动保存" : "已保存");
      loadList();
    } else {
      var meta2 = await api("/api/memos", {
        method: "POST", headers: listHeaders(), body: JSON.stringify(body),
      });
      currentId = meta2.id;
      currentMeta = meta2;
      showEditor();
      $("info").textContent = "已创建 · " + fmt(meta2.updatedAt);
      setStatus("已保存");
      loadList();
    }
    autosaveOff = false;
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    if (e.status === 409) {
      autosaveOff = true;
      setStatus("冲突：已在别处修改，请刷新后再编辑");
      loadList();
      return;
    }
    if (!silent) setStatus("保存失败：" + e.message);
  } finally { saving = false; }
}

function scheduleAutosave() {
  if (!currentId || autosaveOff || previewing) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(function () { save(true); }, 2000);
}

async function remove() {
  if (!currentId) return;
  if (!confirm("删除这条备忘录？（进回收站，30 天后自动清理）")) return;
  try {
    await api("/api/memos/" + encodeURIComponent(currentId), { method: "DELETE" });
    newMemo();
    setStatus("已删除");
    loadList();
  } catch (e) { setStatus("删除失败：" + e.message); }
}

async function restoreFromTrash(id) {
  try { await api("/api/memos/" + encodeURIComponent(id) + "/restore", { method: "POST" }); loadList(); setStatus("已恢复"); }
  catch (e) { setStatus("恢复失败：" + e.message); }
}

async function permanentDelete(id) {
  if (!confirm("彻底删除？不可恢复")) return;
  try { await api("/api/memos/" + encodeURIComponent(id) + "/permanent", { method: "DELETE" }); loadList(); setStatus("已彻底删除"); }
  catch (e) { setStatus("删除失败：" + e.message); }
}

async function restorePrev() {
  if (!currentId) return;
  if (!confirm("用上一版覆盖当前内容？")) return;
  try {
    await api("/api/memos/" + encodeURIComponent(currentId) + "/restore-prev", { method: "POST" });
    await openMemo(currentId);
    setStatus("已恢复上一版");
  } catch (e) { setStatus("恢复失败：" + e.message); }
}

function newMemo() {
  currentId = null; currentMeta = null;
  pendingPinned = false; pendingFavorite = false; autosaveOff = false;
  $("title").value = ""; $("content").value = ""; $("category").value = ""; $("tags").value = "";
  $("info").textContent = "";
  $("restorePrevBtn").style.display = "none";
  showEditor();
  setStatus(trashView ? "" : "新建");
  renderList();
}

/* ---------- Markdown ---------- */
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

/* ---------- 分享 ---------- */
$("shareBtn").onclick = async function () {
  if (!currentId) { setStatus("先保存再分享"); return; }
  try {
    var res = await api("/api/memos/" + encodeURIComponent(currentId) + "/share", {
      method: "POST", headers: listHeaders(), body: JSON.stringify({ ttlDays: Number($("ttlDays").value) || 7 }),
    });
    var link = location.origin + res.path;
    if (currentMeta && currentMeta.enc === "e2e") {
      var rawKey = sessionStorage.getItem(HIDDEN ? "memoHiddenKeyRaw" : "memoNormalKey");
      if (rawKey) link += "#k=" + rawKey;
    }
    $("shareLink").value = link;
    $("shareLink").style.display = "";
    try { await navigator.clipboard.writeText(link); setStatus("分享链接已复制（" + res.expiresAt.slice(0, 10) + " 前有效）"); }
    catch (e) { setStatus("分享链接：" + link); }
    currentMeta.share = { token: res.token, expiresAt: res.expiresAt };
    updateShareUi();
  } catch (e) { setStatus("分享失败：" + e.message); }
};

$("unshareBtn").onclick = async function () {
  if (!currentId) return;
  try {
    await api("/api/memos/" + encodeURIComponent(currentId) + "/share", { method: "DELETE" });
    if (currentMeta) delete currentMeta.share;
    $("shareLink").style.display = "none";
    updateShareUi();
    setStatus("已撤销分享");
  } catch (e) { setStatus("撤销失败：" + e.message); }
};

/* ---------- 导出 / 导入 / 备份 ---------- */
function download(name, text) {
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

$("exportBtn").onclick = async function () {
  try {
    var metas = await api(listUrl(), { headers: listHeaders() });
    var out = [];
    for (var i = 0; i < metas.length; i++) {
      var memo = await api("/api/memos/" + encodeURIComponent(metas[i].id));
      var text = "";
      if (memo.enc === "e2e") {
        var key = keyFor(memo.hidden);
        if (key) text = await decryptContent(memo.content, key);
      } else if (memo.content && typeof memo.content !== "object") {
        text = memo.content;
      }
      out.push({ title: memo.title, category: memo.category, tags: memo.tags || [], pinned: !!memo.pinned, favorite: !!memo.favorite, hidden: !!memo.hidden, content: text });
    }
    download("memos-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify({ memos: out }, null, 2));
    setStatus("已导出 " + out.length + " 条");
  } catch (e) { setStatus("导出失败：" + e.message); }
};

$("importBtn").onclick = function () { $("importFile").click(); };
$("importFile").onchange = async function () {
  var f = $("importFile").files[0];
  if (!f) return;
  try {
    var data = JSON.parse(await f.text());
    var list = data.memos || [];
    if (!list.length) { setStatus("文件为空"); return; }
    if (!confirm("导入 " + list.length + " 条备忘录？（追加，不覆盖）")) return;
    var key = HIDDEN ? hiddenKey : normalKey;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var body = { title: item.title || "", content: item.content || "", category: item.category || "", tags: item.tags || [], pinned: !!item.pinned, favorite: !!item.favorite, hidden: !!item.hidden };
      if (key) { body.content = await encryptContent(item.content || "", key); body.enc = "e2e"; }
      await api("/api/memos", { method: "POST", headers: listHeaders(), body: JSON.stringify(body) });
    }
    setStatus("已导入 " + list.length + " 条");
    loadList();
  } catch (e) { setStatus("导入失败：" + e.message); }
  $("importFile").value = "";
};

$("backupBtn").onclick = async function () {
  try { setStatus("备份中…"); var r = await api("/api/backup", { method: "POST" }); setStatus("已备份 " + r.count + " 条到 WebDAV"); }
  catch (e) { setStatus("备份失败：" + e.message); }
};
$("restoreBackupBtn").onclick = async function () {
  if (!confirm("从 WebDAV 备份恢复？（追加导入，不删除现有）")) return;
  try { var r = await api("/api/restore-backup", { method: "POST" }); setStatus("已从备份导入 " + r.imported + " 条"); loadList(); }
  catch (e) { setStatus("恢复失败：" + e.message); }
};

/* ---------- 事件绑定 ---------- */
$("loginBtn").onclick = doLogin;
$("loginPass").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
$("hiddenPwBtn").onclick = async function () {
  var pw = $("hiddenPwInput").value;
  var k = await deriveKeyFromPassword(pw, "memo-hidden-v1");
  hiddenKey = k;
  sessionStorage.setItem("memoHiddenKeyRaw", bytesToB64url(new Uint8Array(await crypto.subtle.exportKey("raw", k))));
  sessionStorage.setItem("memoHiddenPwRaw", pw);
  showApp();
};
$("hiddenPwInput").addEventListener("keydown", function (e) { if (e.key === "Enter") $("hiddenPwBtn").click(); });
$("logoutBtn").onclick = doLogout;
$("newBtn").onclick = newMemo;
$("saveBtn").onclick = function () { save(false); };
$("delBtn").onclick = remove;
$("pinBtn").onclick = function () { pendingPinned = !pendingPinned; setToggle($("pinBtn"), pendingPinned); };
$("favBtn").onclick = function () { pendingFavorite = !pendingFavorite; setToggle($("favBtn"), pendingFavorite); };
$("restorePrevBtn").onclick = restorePrev;
$("catFilter").onchange = renderList;
$("searchBox").addEventListener("input", renderList);
$("trashBtn").onclick = function () {
  trashView = !trashView;
  $("trashBtn").textContent = trashView ? "返回列表" : "回收站";
  $("trashBtn").classList.toggle("on", trashView);
  newMemo();
  loadList();
};
["title", "content", "category", "tags"].forEach(function (id) {
  $(id).addEventListener("input", scheduleAutosave);
});
$("content").addEventListener("keydown", function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(false); }
});

window.addEventListener("pagehide", function () {
  if (!token) return;
  try {
    navigator.sendBeacon("/api/logout", new Blob([JSON.stringify({ token: token })], { type: "application/json" }));
  } catch (e) {}
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function () {});

/* ---------- 启动 ---------- */
(async function init() {
  if (token) {
    try {
      var nk = sessionStorage.getItem("memoNormalKey");
      if (nk) normalKey = await importStored(nk);
      var hk = sessionStorage.getItem("memoHiddenKeyRaw");
      if (hk) hiddenKey = await importStored(hk);
      showApp();
    } catch (e) { showLogin(); }
  } else {
    showLogin();
  }
})();
</script>
</body>
</html>`;

export const SHARE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>分享的备忘录</title>
<style>
  :root { --bg:#f6f7f9; --fg:#1c1f23; --muted:#6b7280; --card:#fff; --border:#e5e7eb; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f1115; --fg:#e5e7eb; --muted:#9ca3af; --card:#171a21; --border:#272b33; }
  }
  * { box-sizing:border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--fg); }
  .card { max-width:760px; margin:24px auto; background:var(--card); border:1px solid var(--border); border-radius:10px; padding:20px; }
  h1 { font-size:20px; margin:0 0 6px; }
  .meta { font-size:12px; color:var(--muted); margin-bottom:12px; }
  .content { line-height:1.7; }
  .content pre { background:rgba(127,127,127,.12); padding:10px; border-radius:6px; overflow:auto; }
  .content blockquote { border-left:3px solid var(--border); margin:8px 0; padding:4px 12px; color:var(--muted); }
  .content img { max-width:100%; }
</style>
</head>
<body>
<div class="card">
  <h1 id="st">加载中…</h1>
  <div class="meta" id="sm"></div>
  <div class="content" id="sc"></div>
  <div class="meta" id="sexp" style="margin-top:12px"></div>
</div>
<script>
function $(id) { return document.getElementById(id); }
function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
function b64ToBytes(b) { var bin = atob(b); var out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function loadScript(url, cb) {
  var s = document.createElement("script");
  s.src = url;
  s.onload = function () { cb(true); };
  s.onerror = function () { cb(false); };
  document.head.appendChild(s);
}

(async function () {
  var token = decodeURIComponent(location.pathname.split("/").pop());
  try {
    var res = await fetch("/api/share/" + encodeURIComponent(token));
    var data = await res.json();
    if (!res.ok) { $("st").textContent = "无法查看"; $("sm").textContent = data.error || ("HTTP " + res.status); return; }
    document.title = (data.title || "备忘录") + " · 分享";
    $("st").textContent = data.title || "（无标题）";
    $("sm").textContent = (data.category ? "[" + data.category + "] " : "") + "创建于 " + new Date(data.createdAt).toLocaleString();
    $("sexp").textContent = "有效期至 " + new Date(data.expiresAt).toLocaleString();

    var text;
    if (data.enc === "e2e") {
      var m = location.hash.match(/#k=([A-Za-z0-9\\-_]+)/);
      if (!m) { $("sc").innerHTML = '<div class="meta">此分享为端到端加密，链接缺少密钥（#k=…），无法解密。</div>'; return; }
      var kb = m[1].replace(/-/g, "+").replace(/_/g, "/");
      kb += "=".repeat((4 - (kb.length % 4)) % 4);
      var key = await crypto.subtle.importKey("raw", b64ToBytes(kb), { name: "AES-GCM" }, false, ["decrypt"]);
      var combined = b64ToBytes(data.content);
      text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: combined.slice(0, 12) }, key, combined.slice(12)));
    } else if (data.content && typeof data.content === "object") {
      $("sc").innerHTML = '<div class="meta">服务端缺少密钥，无法解密。</div>';
      return;
    } else {
      text = data.content || "";
    }

    loadScript("https://cdn.jsdelivr.net/npm/marked@12/marked.min.js", function (ok) {
      if (!ok) loadScript("https://cdn.jsdmirror.com/npm/marked@12/marked.min.js", function () {});
      var html;
      if (window.marked) html = marked.parse(text);
      else html = "<pre>" + esc(text) + "</pre>";
      loadScript("https://cdn.jsdelivr.net/npm/dompurify@3/dist/purify.min.js", function (ok2) {
        if (!ok2) loadScript("https://cdn.jsdmirror.com/npm/dompurify@3/dist/purify.min.js", function () { finish(html); });
        else finish(html);
      });
    });
    function finish(html) { $("sc").innerHTML = window.DOMPurify ? DOMPurify.sanitize(html) : html; }
  } catch (e) {
    $("st").textContent = "加载失败";
    $("sm").textContent = e.message;
  }
})();
</script>
</body>
</html>`;

export const SW_JS = `var CACHE = "memo-v2-v1";
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(["/", "/icon.svg"]); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  e.respondWith(
    fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () {
      return caches.match(req).then(function (m) { return m || caches.match("/"); });
    })
  );
});`;

export const MANIFEST_JSON = JSON.stringify({
  name: "备忘录",
  short_name: "备忘录",
  start_url: "/",
  display: "standalone",
  icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
});

export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#2563eb"/><path d="M18 16h28v32H18z" fill="#fff" rx="3"/><path d="M24 26h16M24 34h16M24 42h10" stroke="#2563eb" stroke-width="3" stroke-linecap="round"/></svg>`;