export const UI_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon.ico" sizes="32x32" />
<link rel="apple-touch-icon" href="/icon-180.png" />
<meta name="theme-color" content="#0d1117" />
<title>备忘录</title>
<style>
:root{--bg:#0d1117;--panel:#161b22;--input:#010409;--border:#21262d;--border2:#30363d;--fg:#e6edf3;--muted:#8b949e;--green:#3fb950;--blue:#58a6ff;--amber:#d29922;--red:#f85149;}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);font-size:14px;--mlh:0px}
body.ml-on{--mlh:26px;padding-top:var(--mlh)}
#mlBar{position:fixed;top:0;left:0;right:0;height:26px;z-index:60;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;font-family:ui-monospace,Consolas,monospace;color:#0d1117;letter-spacing:.01em}
#mlBar.ok{background:var(--green)}
#mlBar.warn{background:var(--red)}
.mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
::selection{background:rgba(63,185,80,.3)}
*{scrollbar-width:thin;scrollbar-color:var(--border2) transparent}
::-webkit-scrollbar{width:8px;height:8px}
::-webkit-scrollbar-thumb{background:var(--border2);border-radius:4px}
input,textarea{caret-color:var(--green)}
input:-webkit-autofill{-webkit-box-shadow:0 0 0 30px var(--input) inset;-webkit-text-fill-color:var(--fg);caret-color:var(--fg);transition:background-color 9999s}
:focus-visible{outline:1px solid var(--green);outline-offset:1px}
header{display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;background:var(--panel);border-bottom:1px solid var(--border);position:sticky;top:var(--mlh);z-index:20}
.dot{width:8px;height:8px;border-radius:50%;background:var(--green);flex:none}
header h1{font-size:15px;margin:0;font-weight:600}
.badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--amber);border:1px solid rgba(210,153,34,.45);border-radius:3px;padding:2px 7px}
.spacer{flex:1}
.iconbtn{display:inline-flex;align-items:center;justify-content:center;background:transparent;border:1px solid transparent;color:var(--muted);border-radius:3px;padding:6px;cursor:pointer;transition:background .12s,color .12s;flex:none}
.iconbtn:hover{color:var(--fg);background:var(--border)}
.iconbtn.on{color:var(--green);background:rgba(63,185,80,.12)}
.iconbtn.danger:hover{color:var(--red);background:rgba(248,81,73,.1)}
.btn{border:1px solid var(--border2);background:transparent;color:var(--fg);border-radius:3px;padding:7px 14px;font-size:13px;cursor:pointer;transition:background .12s;display:inline-flex;align-items:center;gap:6px}
.btn:hover{background:var(--border)}
.btn.primary{background:var(--green);border-color:var(--green);color:#0d1117;font-weight:600}
.btn.primary:hover{filter:brightness(1.1);background:var(--green)}
.btn.danger{color:var(--red);border-color:rgba(248,81,73,.45)}
.btn.danger:hover{background:rgba(248,81,73,.1)}
.btn:disabled{opacity:.5;cursor:default}
.app{display:grid;grid-template-columns:300px 1fr;height:calc(100vh - 48px - var(--mlh))}
#sidebar{background:var(--panel);border-right:1px solid var(--border);display:flex;flex-direction:column;min-height:0}
.searchwrap{display:flex;align-items:center;gap:7px;padding:10px;border-bottom:1px solid var(--border);color:var(--muted)}
.searchwrap input{flex:1;background:var(--input);border:1px solid var(--border);border-radius:3px;color:var(--fg);padding:7px 9px;font-size:13px;min-width:0}
.segrow{display:flex;gap:6px;padding:8px 10px;border-bottom:1px solid var(--border);align-items:center}
.segrow select{flex:1;background:var(--input);border:1px solid var(--border);border-radius:3px;color:var(--fg);padding:6px 8px;font-size:12px;min-width:0}
.list{flex:1;overflow-y:auto;min-height:0}
.item{display:block;width:100%;text-align:left;padding:10px 12px;border:0;border-bottom:1px solid var(--border);background:transparent;color:var(--fg);cursor:pointer;position:relative}
.item:hover{background:#1c2129}
.item.active{background:rgba(63,185,80,.07)}
.item.active::before{content:"";position:absolute;left:0;top:0;bottom:0;width:2px;background:var(--green)}
.item .t{font-weight:600;font-size:13.5px;display:flex;align-items:center;gap:6px}
.item .t svg{color:var(--green);flex:none}
.item .t .fav svg{color:var(--amber)}
.item .d{font-size:11px;color:var(--muted);margin-top:3px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.item .rowbtns{display:flex;gap:4px;margin-top:7px}
.sidefoot{border-top:1px solid var(--border);padding:10px;display:flex;flex-direction:column;gap:8px}
.datarow{display:flex;gap:2px;justify-content:space-around}
.empty{padding:28px 16px;color:var(--muted);text-align:center;font-size:12.5px;font-family:ui-monospace,Consolas,monospace;line-height:1.8}
#editorPane{display:flex;flex-direction:column;padding:18px 22px;min-width:0;overflow:hidden}
#title{background:transparent;border:0;color:var(--fg);font-size:20px;font-weight:600;padding:4px 0;width:100%}
#title::placeholder{color:var(--muted)}
.metarow{display:flex;gap:10px;margin:10px 0 4px}
.field{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
.flabel{font-size:11px;color:var(--muted);font-family:ui-monospace,Consolas,monospace}
.field input,.field input[type=number]{background:var(--input);border:1px solid var(--border);border-radius:3px;color:var(--fg);padding:7px 9px;font-size:13px;width:100%}
.toolrow{display:flex;gap:4px;align-items:center;margin-bottom:10px}
#content{flex:1;background:var(--input);border:1px solid var(--border);border-radius:3px;color:var(--fg);padding:12px;font-size:14px;line-height:1.7;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;resize:none;min-height:180px}
.preview{flex:1;border:1px solid var(--border);border-radius:3px;padding:14px 16px;overflow:auto;line-height:1.7;min-height:180px}
.md h1,.md h2{border-bottom:1px solid var(--border);padding-bottom:.3em;font-size:1.3em}
.md h3{font-size:1.1em}
.md pre{background:#161b22;border:1px solid var(--border);padding:10px;border-radius:4px;overflow:auto}
.md code{background:rgba(110,118,129,.35);padding:2px 5px;border-radius:3px;font-size:12px}
.md pre code{background:none;padding:0}
.md blockquote{border-left:2px solid var(--border2);margin:8px 0;padding:2px 12px;color:var(--muted)}
.md a{color:var(--blue)}
.md img{max-width:100%}
.md table{border-collapse:collapse}
.md th,.md td{border:1px solid var(--border);padding:4px 8px}
.actionbar{display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap}
#saveState{font-size:11.5px;color:var(--muted);font-family:ui-monospace,Consolas,monospace}
.center{display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}
.card{background:var(--panel);border:1px solid var(--border2);border-radius:6px;padding:26px;width:min(340px,92vw);display:flex;flex-direction:column;gap:12px}
.card h2{margin:0;font-size:17px;display:flex;align-items:center;gap:8px}
.card input{width:100%;background:var(--input);border:1px solid var(--border);border-radius:3px;color:var(--fg);padding:10px;font-size:14px}
.err{color:var(--red);font-size:12px;min-height:15px;font-family:ui-monospace,Consolas,monospace}
#toasts{position:fixed;right:16px;bottom:16px;display:flex;flex-direction:column;gap:8px;z-index:50}
.toast{display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--border2);border-radius:4px;padding:9px 13px;font-size:13px;max-width:340px;animation:tin .18s ease-out;cursor:pointer}
.toast.out{opacity:0;transition:opacity .2s}
.toast.success svg{color:var(--green)}
.toast.error svg{color:var(--red)}
.toast.info svg{color:var(--blue)}
@keyframes tin{from{transform:translateY(8px);opacity:0}}
.modal{position:fixed;inset:0;background:rgba(1,4,9,.72);display:flex;align-items:center;justify-content:center;z-index:40;padding:16px}
.modal-card{background:var(--panel);border:1px solid var(--border2);border-radius:6px;padding:18px;width:min(420px,94vw);display:flex;flex-direction:column;gap:12px}
.modal-head{display:flex;align-items:center;justify-content:space-between;font-weight:600}
#shareLink{width:100%;background:var(--input);border:1px solid var(--border);border-radius:3px;color:var(--fg);padding:8px;font-size:12px;font-family:ui-monospace,Consolas,monospace}
@media(max-width:720px){
  .app{grid-template-columns:1fr;height:auto;min-height:calc(100vh - 48px - var(--mlh))}
  body:not(.editing) #editorPane{display:none}
  body.editing #sidebar{display:none}
  #backBtn{display:none}
  body.editing #backBtn{display:inline-flex}
  #editorPane{min-height:calc(100vh - 48px - var(--mlh))}
}
</style>
</head>
<body>

<div id="mlBar" style="display:none"></div>

<div id="login" class="center" style="display:none">
  <div class="card">
    <h2><span class="dot"></span>备忘录</h2>
    <input id="loginUser" placeholder="账号" autocomplete="username" />
    <input id="loginPass" type="password" placeholder="密码" autocomplete="current-password" />
    <button class="btn primary" id="loginBtn">登录</button>
    <div class="err" id="loginErr"></div>
  </div>
</div>

<div id="hiddenPw" class="center" style="display:none">
  <div class="card">
    <h2><span class="badge" id="hpBadge">隐藏分类</span></h2>
    <input id="hiddenPwInput" type="password" placeholder="隐藏分类密码" autocomplete="current-password" />
    <button class="btn primary" id="hiddenPwBtn">进入</button>
    <div class="err" id="hiddenPwErr"></div>
  </div>
</div>

<header id="hdr" style="display:none">
  <button id="backBtn" class="iconbtn" title="返回列表"></button>
  <span class="dot"></span>
  <h1 id="appTitle">备忘录</h1>
  <span class="badge" id="hiddenBadge" style="display:none"></span>
  <span class="spacer"></span>
  <button id="logoutBtn" class="iconbtn" title="注销"></button>
</header>

<div class="app" id="app" style="display:none">
  <aside id="sidebar">
    <div class="searchwrap"><span id="searchIcon"></span><input id="searchBox" placeholder="搜索标题/分类/标签（按 /）" /></div>
    <div class="segrow">
      <select id="catFilter" style="display:none"></select>
      <button id="trashBtn" class="iconbtn" title="回收站"></button>
    </div>
    <div class="list" id="list"><div class="empty">加载中…</div></div>
    <div class="sidefoot">
      <button class="btn primary" id="newBtn" style="justify-content:center"><span id="plusIcon"></span>新建</button>
      <div class="datarow">
        <button id="exportBtn" class="iconbtn" title="导出 JSON"></button>
        <button id="importBtn" class="iconbtn" title="导入 JSON"></button>
        <button id="backupBtn" class="iconbtn" title="备份到 WebDAV"></button>
        <button id="restoreBackupBtn" class="iconbtn" title="从 WebDAV 恢复"></button>
      </div>
    </div>
  </aside>

  <main id="editorPane">
    <input id="title" placeholder="标题" maxlength="300" />
    <div class="metarow">
      <label class="field"><span class="flabel">分类</span><input id="category" maxlength="64" /></label>
      <label class="field"><span class="flabel">标签</span><input id="tags" placeholder="逗号分隔" maxlength="800" /></label>
    </div>
    <div class="toolrow">
      <button id="pinBtn" class="iconbtn" title="置顶" aria-pressed="false"></button>
      <button id="favBtn" class="iconbtn" title="收藏" aria-pressed="false"></button>
      <button id="previewBtn" class="iconbtn" title="预览 Markdown（Ctrl+Enter）"></button>
      <button id="restorePrevBtn" class="iconbtn" title="恢复上一版" style="display:none"></button>
      <span class="spacer"></span>
      <span class="mono" id="info" style="font-size:11px;color:var(--muted)"></span>
    </div>
    <textarea id="content" placeholder="写点什么…（支持 Markdown，Ctrl+S 保存）"></textarea>
    <div id="preview" class="preview md" style="display:none"></div>
    <div class="actionbar">
      <button class="btn primary" id="saveBtn">保存</button>
      <button class="btn danger" id="delBtn">删除</button>
      <span class="spacer"></span>
      <button class="btn" id="shareBtn">分享</button>
      <span id="saveState"></span>
    </div>
  </main>
</div>

<div id="shareModal" class="modal" style="display:none">
  <div class="modal-card">
    <div class="modal-head"><span>分享备忘录</span><button id="shareClose" class="iconbtn" title="关闭"></button></div>
    <label class="field"><span class="flabel">有效期（天）</span><input type="number" id="ttlDays" value="7" min="1" max="365" /></label>
    <div style="display:flex;gap:8px">
      <button class="btn primary" id="shareCreate">生成链接</button>
      <button class="btn danger" id="shareRevoke" style="display:none">撤销分享</button>
    </div>
    <div id="shareResult" style="display:none;flex-direction:column;gap:8px">
      <input id="shareLink" readonly />
      <div style="display:flex;gap:8px;align-items:center">
        <button class="btn" id="shareCopy">复制链接</button>
        <span class="mono" id="shareExp" style="font-size:11px;color:var(--muted)"></span>
      </div>
    </div>
    <div class="err" id="shareErr"></div>
  </div>
</div>

<div id="toasts"></div>

<script>
/*__MODE__*/
var ICONS = {
  back:'<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
  logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>',
  trash:'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>',
  pin:'<path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3H7l3-3z"/>',
  star:'<path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.2-5.6-3.1-5.6 3.1 1.2-6.2L4 9.6l6.3-.8z"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  history:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  download:'<path d="M12 3v12m-5-5l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  upload:'<path d="M12 15V3m-5 5l5-5 5 5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  cloud:'<path d="M7 18a5 5 0 0 1-.6-9.96 6 6 0 0 1 11.3 1.96A4.5 4.5 0 0 1 17 18z"/>',
  restore:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v3"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  check:'<path d="M4 12l5 5L20 6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
};
function icon(name, size) {
  return '<svg width="' + (size || 16) + '" height="' + (size || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';
}

var currentId = null;
var currentMeta = null;
var baseline = null;
var allMetas = [];
var previewing = false;
var libsLoaded = false;
// 会话只活在这个页面的内存里：刷新、恢复标签页、重开浏览器都要重新登录
var token = "";
var normalKey = null;
var hiddenKey = null;
var hiddenPwRaw = "";
var shareKeys = {};
var pendingPinned = false;
var pendingFavorite = false;
var autosaveOff = false;
var autosaveTimer = null;
var saving = false;
var trashView = false;

function $(id) { return document.getElementById(id); }
function pad(n) { return n < 10 ? "0" + n : "" + n; }
function hhmmss() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
function relTime(iso) {
  if (!iso) return "";
  var d = new Date(iso), diff = Date.now() - d.getTime();
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return Math.floor(diff / 60000) + " 分钟前";
  if (diff < 86400000 && d.getDate() === new Date().getDate()) return Math.floor(diff / 3600000) + " 小时前";
  if (diff < 172800000) return "昨天 " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  return (d.getMonth() + 1) + "-" + d.getDate();
}

function toast(msg, type) {
  var t = document.createElement("div");
  t.className = "toast " + (type || "info");
  t.innerHTML = icon(type === "success" ? "check" : type === "error" ? "x" : "info", 14);
  var s = document.createElement("span");
  s.textContent = msg;
  t.appendChild(s);
  var rm = function () { t.classList.add("out"); setTimeout(function () { t.remove(); }, 200); };
  t.onclick = rm;
  $("toasts").appendChild(t);
  setTimeout(rm, 3400);
}

function setSaveState(text, color) {
  $("saveState").textContent = text;
  $("saveState").style.color = color || "var(--muted)";
}

/* ---------- 图标注入 ---------- */
$("backBtn").innerHTML = icon("back", 16);
$("logoutBtn").innerHTML = icon("logout", 16);
$("plusIcon").innerHTML = icon("plus", 14);
$("searchIcon").innerHTML = icon("search", 14);
$("trashBtn").innerHTML = icon("trash", 15);
$("pinBtn").innerHTML = icon("pin", 15);
$("favBtn").innerHTML = icon("star", 15);
$("previewBtn").innerHTML = icon("eye", 15);
$("restorePrevBtn").innerHTML = icon("history", 15);
$("shareBtn") && ($("shareBtn").innerHTML = icon("share", 13) + "分享");
$("exportBtn").innerHTML = icon("download", 15);
$("importBtn").innerHTML = icon("upload", 15);
$("backupBtn").innerHTML = icon("cloud", 15);
$("restoreBackupBtn").innerHTML = icon("restore", 15);
$("shareClose").innerHTML = icon("x", 14);
if (HIDDEN) {
  $("hiddenBadge").style.display = "";
  $("hiddenBadge").innerHTML = icon("lock", 11) + "隐藏";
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

/* ---------- 视图 ---------- */
function hideAll() {
  $("login").style.display = "none";
  $("hiddenPw").style.display = "none";
  $("hdr").style.display = "none";
  $("app").style.display = "none";
}
function showLogin() { stopSessions(); hideAll(); $("login").style.display = "flex"; }
function showHiddenPw(errMsg) {
  hideAll();
  $("hiddenPw").style.display = "flex";
  if (errMsg) $("hiddenPwErr").textContent = errMsg;
}
function showApp() {
  hideAll();
  if (HIDDEN && !hiddenKey) { showHiddenPw(""); return; }
  $("hdr").style.display = "flex";
  $("app").style.display = "grid";
  loadList();
}

/* ---------- 登录点横条（不可关闭） ---------- */
var sessionsTimer = null;
async function refreshSessions() {
  if (!token) return;
  try {
    var r = await api("/api/sessions", { headers: listHeaders() });
    var n = (r && r.count) || 1;
    var bar = $("mlBar");
    bar.textContent = n > 1 ? "⚠ 当前 " + n + " 个登录点（非本人操作请立即注销）" : "当前 1 个登录点";
    bar.className = n > 1 ? "warn" : "ok";
    bar.style.display = "";
    document.body.classList.add("ml-on");
  } catch (e) {
    if (e.status === 401) showLogin();
  }
}
function startSessions() {
  stopSessions();
  refreshSessions();
  sessionsTimer = setInterval(refreshSessions, 30000);
}
function stopSessions() {
  if (sessionsTimer) { clearInterval(sessionsTimer); sessionsTimer = null; }
  var bar = $("mlBar");
  if (bar) bar.style.display = "none";
  document.body.classList.remove("ml-on");
}
document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshSessions(); });

async function doLogin() {
  var btn = $("loginBtn");
  btn.disabled = true; btn.textContent = "登录中…";
  try {
    var res = await api("/api/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: $("loginUser").value, password: $("loginPass").value }),
    });
    token = res.token;
    var k = await deriveKeyFromPassword($("loginPass").value, "memo-normal-v1");
    normalKey = k;
    $("loginErr").textContent = "";
    showApp();
    startSessions();
  } catch (e) { $("loginErr").textContent = e.message; }
  btn.disabled = false; btn.textContent = "登录";
}

async function doLogout() {
  // 注销前尽量落盘，避免未保存内容随密钥一起被清掉
  if (dirty()) await save(true);
  try { await api("/api/logout", { method: "POST" }); } catch (e) {}
  token = ""; normalKey = null; hiddenKey = null; hiddenPwRaw = ""; shareKeys = {}; currentId = null; currentMeta = null; baseline = null;
  document.body.classList.remove("editing");
  showLogin();
}

/* ---------- API ---------- */
function listUrl() {
  if (trashView) return HIDDEN ? "/api/trash?hidden=1" : "/api/trash";
  return HIDDEN ? "/api/memos?hidden=1" : "/api/memos";
}
function listHeaders() {
  var h = { "Content-Type": "application/json" };
  // 隐藏模式：所有请求都带路径+密码（服务端只对 hidden 条目校验）
  if (HIDDEN) { h["X-Memo-Path"] = HIDDEN_PATH; h["X-Hidden-Password"] = hiddenPwRaw; }
  return h;
}
async function api(path, opts) {
  opts = opts || {};
  opts.headers = Object.assign({}, opts.headers);
  if (token) opts.headers["Authorization"] = "Bearer " + token;
  var res = await fetch(path, opts);
  var data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) throw Object.assign(new Error((data && data.error) || ("HTTP " + res.status)), { status: res.status, current: data && data.current });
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
    var e = document.createElement("div");
    e.className = "empty";
    e.textContent = trashView ? "回收站是空的" : (allMetas.length ? "没有匹配项" : "还没有备忘录\\n点「新建」开始第一条");
    e.style.whiteSpace = "pre-line";
    list.appendChild(e);
    return;
  }
  shown.forEach(function (m) {
    var b = document.createElement("button");
    b.className = "item" + (m.id === currentId ? " active" : "");
    var t = document.createElement("div");
    t.className = "t";
    if (m.pinned) { var p = document.createElement("span"); p.innerHTML = icon("pin", 13); t.appendChild(p); }
    if (m.favorite) { var f = document.createElement("span"); f.className = "fav"; f.innerHTML = icon("star", 13); t.appendChild(f); }
    var tt = document.createElement("span");
    tt.textContent = m.title || "（无标题）";
    t.appendChild(tt);
    var d = document.createElement("div");
    d.className = "d";
    d.textContent = trashView
      ? "删除于 " + relTime(m.deletedAt)
      : ((m.category ? "[" + m.category + "] " : "") + (m.tags && m.tags.length ? "{" + m.tags.join(",") + "} " : "") + relTime(m.updatedAt));
    b.appendChild(t); b.appendChild(d);
    if (trashView) {
      var rb = document.createElement("div");
      rb.className = "rowbtns";
      var r1 = document.createElement("button");
      r1.className = "iconbtn"; r1.title = "恢复"; r1.innerHTML = icon("restore", 14);
      r1.onclick = function (ev) { ev.stopPropagation(); restoreFromTrash(m.id); };
      var r2 = document.createElement("button");
      r2.className = "iconbtn danger"; r2.title = "彻底删除"; r2.innerHTML = icon("x", 14);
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
    allMetas = metas;
    if (!trashView) rebuildCatFilter();
    renderList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    if (HIDDEN && e.status === 403) {
      hiddenKey = null;
      hiddenPwRaw = "";
      showHiddenPw(e.message);
      return;
    }
    toast("加载失败：" + e.message, "error");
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
  $("previewBtn").classList.remove("on");
  setToggle($("pinBtn"), pendingPinned);
  setToggle($("favBtn"), pendingFavorite);
}
function snap() {
  return { title: $("title").value, category: $("category").value, tags: $("tags").value, content: $("content").value, pinned: pendingPinned, favorite: pendingFavorite };
}
function metaDirty(s) {
  var b = baseline;
  return !b || s.title !== b.title || s.category !== b.category || s.tags !== b.tags || s.pinned !== b.pinned || s.favorite !== b.favorite;
}
function dirty() {
  var s = snap();
  return !!baseline && (s.content !== baseline.content || metaDirty(s));
}

async function openMemo(id) {
  try {
    // 切换条目前落盘未保存的改动；失败则留在原条目，避免丢内容
    if ((currentId && currentId !== id) || dirty()) {
      if (!(await save(true))) { toast("正在保存，请稍候再切换", "info"); return; }
    }
    var memo = await api("/api/memos/" + encodeURIComponent(id), { headers: listHeaders() });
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
      toast("旧版服务端加密但缺少密钥，无法解密", "error");
    } else if (memo.enc === "e2e") {
      var key = keyFor(memo.hidden);
      if (key) {
        $("content").value = await decryptContent(memo.content, key);
      } else {
        $("content").value = "";
        toast("本会话缺少对应密钥，无法解密", "error");
      }
    } else {
      $("content").value = memo.content || "";
    }
    $("restorePrevBtn").style.display = memo.hasPrev ? "" : "none";
    $("info").textContent = "更新于 " + relTime(memo.updatedAt);
    baseline = snap();
    showEditor();
    setSaveState("");
    document.body.classList.add("editing");
    renderList();
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    toast("打开失败：" + e.message, "error");
  }
}

function parseTags(s) {
  // 与服务端 LIMITS 对齐：最多 20 个、每个 40 字
  return s.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean).slice(0, 20).map(function (t) { return t.slice(0, 40); });
}

async function save(silent) {
  if (saving) return false;
  var s = snap();
  var key = HIDDEN ? hiddenKey : normalKey;
  var contentChanged = !baseline || s.content !== baseline.content;
  if (currentId && !contentChanged && !metaDirty(s)) {
    if (!silent) toast("没有改动", "info");
    return true;
  }
  saving = true;
  setSaveState("保存中…");
  try {
    var body = { title: s.title, category: s.category, tags: parseTags(s.tags), pinned: s.pinned, favorite: s.favorite, hidden: HIDDEN };
    if (!currentId || contentChanged) {
      if (key) { body.content = await encryptContent(s.content, key); body.enc = "e2e"; }
      else body.content = s.content;
    }
    if (currentId) {
      body.baseUpdatedAt = currentMeta ? currentMeta.updatedAt : undefined;
      var meta = await api("/api/memos/" + encodeURIComponent(currentId), { method: "PUT", headers: listHeaders(), body: JSON.stringify(body) });
      currentMeta = meta;
      $("restorePrevBtn").style.display = "";
      $("info").textContent = "更新于 " + relTime(meta.updatedAt);
      baseline = snap();
      setSaveState((silent ? "自动保存 " : "已保存 ") + hhmmss());
      if (!silent) toast("已保存", "success");
      autosaveOff = false;
    } else {
      var meta2 = await api("/api/memos", { method: "POST", headers: listHeaders(), body: JSON.stringify(body) });
      currentId = meta2.id;
      currentMeta = meta2;
      baseline = snap();
      $("info").textContent = "创建于 " + relTime(meta2.createdAt);
      setSaveState("已保存 " + hhmmss());
      if (!silent) toast("已创建", "success");
      document.body.classList.add("editing");
    }
    loadList();
    return true;
  } catch (e) {
    if (e.status === 401) { showLogin(); return; }
    if (e.status === 409) {
      autosaveOff = true;
      if (e.current) currentMeta = e.current;
      setSaveState("冲突：已在别处修改", "var(--amber)");
      toast("已在别处修改——再次保存将覆盖", "error");
      loadList();
      return;
    }
    setSaveState("保存失败", "var(--red)");
    if (!silent) toast("保存失败：" + e.message, "error");
  } finally { saving = false; }
}

function scheduleAutosave() {
  if (!currentId || autosaveOff || previewing) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(function () { save(true); }, 1500);
}

async function remove() {
  if (!currentId) return;
  if (!confirm("删除这条备忘录？（进回收站，30 天后自动清理）")) return;
  try {
    await api("/api/memos/" + encodeURIComponent(currentId), { method: "DELETE", headers: listHeaders() });
    newMemo();
    toast("已删除，可在回收站恢复", "success");
    loadList();
  } catch (e) { toast("删除失败：" + e.message, "error"); }
}

async function restoreFromTrash(id) {
  try { await api("/api/memos/" + encodeURIComponent(id) + "/restore", { method: "POST", headers: listHeaders() }); toast("已恢复", "success"); loadList(); }
  catch (e) { toast("恢复失败：" + e.message, "error"); }
}
async function permanentDelete(id) {
  if (!confirm("彻底删除？不可恢复")) return;
  try { await api("/api/memos/" + encodeURIComponent(id) + "/permanent", { method: "DELETE", headers: listHeaders() }); toast("已彻底删除", "success"); loadList(); }
  catch (e) { toast("删除失败：" + e.message, "error"); }
}

async function restorePrev() {
  if (!currentId) return;
  if (!confirm("用上一版覆盖当前内容？")) return;
  try {
    await openMemoRaw(currentId);
    toast("已恢复上一版", "success");
  } catch (e) { toast("恢复失败：" + e.message, "error"); }
}
async function openMemoRaw(id) {
  var meta = await api("/api/memos/" + encodeURIComponent(id) + "/restore-prev", { method: "POST", headers: listHeaders() });
  currentMeta = meta;
  await reloadCurrent();
}
async function reloadCurrent() {
  if (!currentId) return;
  var memo = await api("/api/memos/" + encodeURIComponent(currentId), { headers: listHeaders() });
  pendingPinned = !!memo.pinned; pendingFavorite = !!memo.favorite;
  $("title").value = memo.title || ""; $("category").value = memo.category || ""; $("tags").value = (memo.tags || []).join(",");
  if (memo.enc === "e2e") { var key = keyFor(memo.hidden); $("content").value = key ? await decryptContent(memo.content, key) : ""; }
  else $("content").value = (typeof memo.content === "string") ? memo.content : "";
  baseline = snap();
  $("restorePrevBtn").style.display = memo.hasPrev ? "" : "none";
  showEditor();
}

function newMemo() {
  currentId = null; currentMeta = null; autosaveOff = false;
  pendingPinned = false; pendingFavorite = false;
  $("title").value = ""; $("content").value = ""; $("category").value = ""; $("tags").value = "";
  $("info").textContent = "";
  $("restorePrevBtn").style.display = "none";
  baseline = snap();
  showEditor();
  setSaveState("");
  document.body.classList.add("editing");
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
  if (libsLoaded) return cb(!!window.marked && !!window.DOMPurify);
  // 两个库都由 Worker 自托管（/vendor/*），不依赖任何 CDN
  loadScript("/vendor/marked.js", function (ok1) {
    loadScript("/vendor/purify.js", function (ok2) {
      libsLoaded = true;
      cb(ok1 && ok2);
    });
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
    $("previewBtn").classList.add("on");
    previewing = true;
  });
};

/* ---------- 分享弹窗（单次密钥：#k 只解这一条，不暴露仓库主密钥） ---------- */
function shareLinkFor(tokenStr, rawKey) {
  var link = location.origin + "/s/" + tokenStr;
  if (rawKey) link += "#k=" + rawKey;
  return link;
}
function showShareResult(tokenStr, expiresAt, rawKey) {
  $("shareResult").style.display = "flex";
  $("shareLink").value = shareLinkFor(tokenStr, rawKey);
  $("shareExp").textContent = "有效期至 " + new Date(expiresAt).toLocaleString();
  $("shareRevoke").style.display = "";
}
$("shareBtn").onclick = function () {
  if (!currentId) { toast("先保存再分享", "info"); return; }
  $("shareErr").textContent = "";
  var shared = currentMeta && currentMeta.share && new Date(currentMeta.share.expiresAt).getTime() > Date.now();
  if (shared) {
    var k = shareKeys[currentMeta.share.token];
    showShareResult(currentMeta.share.token, currentMeta.share.expiresAt, k || "");
    if (!k) $("shareErr").textContent = "本机没有该链接的密钥（在别的设备生成），点「生成链接」重新生成";
  } else {
    $("shareResult").style.display = "none";
    $("shareRevoke").style.display = "none";
  }
  $("shareModal").style.display = "flex";
};
$("shareClose").onclick = function () { $("shareModal").style.display = "none"; };
$("shareModal").addEventListener("click", function (e) { if (e.target === $("shareModal")) $("shareModal").style.display = "none"; });
$("shareCreate").onclick = async function () {
  try {
    if (!currentId) { toast("先保存再分享", "info"); return; }
    if (dirty()) await save(true);
    var active = currentMeta && currentMeta.share && new Date(currentMeta.share.expiresAt).getTime() > Date.now();
    var haveKey = active && shareKeys[currentMeta.share.token];
    if (active && haveKey) {
      showShareResult(currentMeta.share.token, currentMeta.share.expiresAt, shareKeys[currentMeta.share.token]);
      return;
    }
    // 随机一次性密钥重新加密当前内容作为快照；服务端只见这份密文
    var rawKey = bytesToB64url(crypto.getRandomValues(new Uint8Array(32)));
    var k = await crypto.subtle.importKey("raw", b64urlToBytes(rawKey), { name: "AES-GCM" }, false, ["encrypt"]);
    var body = { ttlDays: Number($("ttlDays").value) || 7, content: await encryptContent($("content").value, k), enc: "e2e" };
    var res = await api("/api/memos/" + encodeURIComponent(currentId) + "/share", { method: "POST", headers: listHeaders(), body: JSON.stringify(body) });
    shareKeys[res.token] = rawKey;
    currentMeta.share = { token: res.token, expiresAt: res.expiresAt };
    showShareResult(res.token, res.expiresAt, rawKey);
    try { await navigator.clipboard.writeText($("shareLink").value); toast("链接已复制（单次密钥，仅解此条）", "success"); }
    catch (e) { toast("链接已生成", "info"); }
  } catch (e) { $("shareErr").textContent = e.message; }
};
$("shareRevoke").onclick = async function () {
  try {
    await api("/api/memos/" + encodeURIComponent(currentId) + "/share", { method: "DELETE", headers: listHeaders() });
    if (currentMeta) delete currentMeta.share;
    $("shareResult").style.display = "none";
    $("shareRevoke").style.display = "none";
    toast("已撤销分享", "success");
  } catch (e) { $("shareErr").textContent = e.message; }
};
$("shareCopy").onclick = async function () {
  var text = $("shareLink").value;
  try { await navigator.clipboard.writeText(text); toast("已复制", "success"); }
  catch (e) {
    $("shareLink").select();
    try { document.execCommand("copy"); toast("已复制", "success"); } catch (e2) { toast("复制失败，请手动选择", "error"); }
  }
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
    toast("导出中…", "info");
    var metas = await api(listUrl(), { headers: listHeaders() });
    var out = [];
    for (var i = 0; i < metas.length; i++) {
      var memo = await api("/api/memos/" + encodeURIComponent(memo_id(metas[i])), { headers: listHeaders() });
      var text = "";
      if (memo.enc === "e2e") {
        var key = keyFor(memo.hidden);
        if (key) text = await decryptContent(memo.content, key);
      } else if (typeof memo.content === "string") text = memo.content;
      out.push({ title: memo.title, category: memo.category, tags: memo.tags || [], pinned: !!memo.pinned, favorite: !!memo.favorite, hidden: !!memo.hidden, content: text });
    }
    download("memos-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify({ memos: out }, null, 2));
    toast("已导出 " + out.length + " 条", "success");
  } catch (e) { toast("导出失败：" + e.message, "error"); }
};
function memo_id(m) { return m.id; }
$("importBtn").onclick = function () { importInput.click(); };
var importInput = document.createElement("input");
importInput.type = "file"; importInput.accept = ".json"; importInput.style.display = "none";
document.body.appendChild(importInput);
importInput.onchange = async function () {
  var f = importInput.files[0];
  if (!f) return;
  try {
    var data = JSON.parse(await f.text());
    var list = data.memos || [];
    if (!list.length) { toast("文件为空", "error"); return; }
    if (!confirm("导入 " + list.length + " 条备忘录？（追加，不覆盖）")) return;
    var key = HIDDEN ? hiddenKey : normalKey;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var body = { title: item.title || "", content: item.content || "", category: item.category || "", tags: item.tags || [], pinned: !!item.pinned, favorite: !!item.favorite, hidden: HIDDEN };
      if (key) { body.content = await encryptContent(item.content || "", key); body.enc = "e2e"; }
      await api("/api/memos", { method: "POST", headers: listHeaders(), body: JSON.stringify(body) });
    }
    toast("已导入 " + list.length + " 条", "success");
    loadList();
  } catch (e) { toast("导入失败：" + e.message, "error"); }
  importInput.value = "";
};
$("backupBtn").onclick = async function () {
  setSaveState("备份中…");
  try { var r = await api(HIDDEN ? "/api/backup?hidden=1" : "/api/backup", { method: "POST" }); toast("已备份 " + r.count + " 条到 WebDAV", "success"); setSaveState(""); }
  catch (e) { toast("备份失败：" + e.message, "error"); setSaveState(""); }
};
$("restoreBackupBtn").onclick = async function () {
  if (!confirm("从 WebDAV 备份恢复？（追加导入，不删除现有）")) return;
  try { var r = await api(HIDDEN ? "/api/restore-backup?hidden=1" : "/api/restore-backup", { method: "POST" }); toast("已从备份导入 " + r.imported + " 条", "success"); loadList(); }
  catch (e) { toast("恢复失败：" + e.message, "error"); }
};

/* ---------- 事件 ---------- */
$("loginBtn").onclick = doLogin;
$("loginPass").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
$("hiddenPwBtn").onclick = async function () {
  var pw = $("hiddenPwInput").value;
  try {
    var k = await deriveKeyFromPassword(pw, "memo-hidden-v1");
    hiddenKey = k;
    hiddenPwRaw = pw;
    showApp();
  } catch (e) { $("hiddenPwErr").textContent = e.message; }
};
$("hiddenPwInput").addEventListener("keydown", function (e) { if (e.key === "Enter") $("hiddenPwBtn").click(); });
$("logoutBtn").onclick = doLogout;
$("backBtn").onclick = function () { document.body.classList.remove("editing"); };
$("newBtn").onclick = newMemo;
$("saveBtn").onclick = function () { save(false); };
$("delBtn").onclick = remove;
$("pinBtn").onclick = function () { pendingPinned = !pendingPinned; setToggle($("pinBtn"), pendingPinned); scheduleAutosave(); };
$("favBtn").onclick = function () { pendingFavorite = !pendingFavorite; setToggle($("favBtn"), pendingFavorite); scheduleAutosave(); };
$("restorePrevBtn").onclick = restorePrev;
$("catFilter").onchange = renderList;
$("searchBox").addEventListener("input", renderList);
$("trashBtn").onclick = function () {
  trashView = !trashView;
  $("trashBtn").classList.toggle("on", trashView);
  $("trashBtn").title = trashView ? "返回列表" : "回收站";
  newMemo();
  loadList();
};
["title", "content", "category", "tags"].forEach(function (id) { $(id).addEventListener("input", scheduleAutosave); });
$("content").addEventListener("keydown", function (e) {
  if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(false); }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); $("previewBtn").click(); }
});
document.addEventListener("keydown", function (e) {
  var tag = (e.target.tagName || "").toLowerCase();
  var typing = tag === "input" || tag === "textarea";
  if (e.key === "/" && !typing) { e.preventDefault(); $("searchBox").focus(); }
  if (e.key === "Escape") {
    if ($("shareModal").style.display !== "none") $("shareModal").style.display = "none";
    else if (previewing) showEditor();
  }
});

// 会话只存内存：刷新、Ctrl+Shift+T 恢复标签页、重开浏览器都会回到登录页。
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function () {});

/* ---------- 启动 ---------- */
(function init() {
  if (HIDDEN) { $("appTitle").textContent = "备忘录"; document.title = "备忘录（隐藏）"; }
  // 清掉旧版本留在 sessionStorage 里的 token/密钥
  sessionStorage.clear();
  showLogin();
})();
</script>
</body>
</html>`;

export const SHARE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#0d1117" />
<link rel="icon" href="/icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/icon-180.png" />
<title>分享的备忘录</title>
<style>
:root{--bg:#0d1117;--panel:#161b22;--border:#21262d;--border2:#30363d;--fg:#e6edf3;--muted:#8b949e;--green:#3fb950;--blue:#58a6ff;--red:#f85149;}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);font-size:14px}
::selection{background:rgba(63,185,80,.3)}
.card{max-width:760px;margin:28px auto;background:var(--panel);border:1px solid var(--border2);border-radius:6px;padding:22px 26px}
h1{font-size:19px;margin:0 0 6px;display:flex;align-items:center;gap:8px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--green);flex:none}
.meta{font-size:12px;color:var(--muted);margin-bottom:14px;font-family:ui-monospace,Consolas,monospace}
.content{line-height:1.7}
.content h1,.content h2{border-bottom:1px solid var(--border);padding-bottom:.3em}
.content pre{background:#0d1117;border:1px solid var(--border);padding:10px;border-radius:4px;overflow:auto}
.content code{background:rgba(110,118,129,.35);padding:2px 5px;border-radius:3px;font-size:12px}
.content pre code{background:none;padding:0}
.content blockquote{border-left:2px solid var(--border2);margin:8px 0;padding:2px 12px;color:var(--muted)}
.content a{color:var(--blue)}
.content img{max-width:100%}
.err{color:var(--red)}
</style>
</head>
<body>
<div class="card">
  <h1><span class="dot"></span><span id="st">加载中…</span></h1>
  <div class="meta" id="sm"></div>
  <div class="content" id="sc"></div>
  <div class="meta" id="sexp" style="margin-top:14px"></div>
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
    if (!res.ok) { $("st").textContent = "无法查看"; $("sm").innerHTML = '<span class="err">' + esc(data.error || ("HTTP " + res.status)) + "</span>"; return; }
    document.title = (data.title || "备忘录") + " · 分享";
    $("st").textContent = data.title || "（无标题）";
    $("sm").textContent = (data.category ? "[" + data.category + "] 创建于 " : "创建于 ") + new Date(data.createdAt).toLocaleString();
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
      $("sc").innerHTML = '<div class="meta err">服务端缺少密钥，无法解密。</div>';
      return;
    } else {
      text = data.content || "";
    }

    loadScript("/vendor/marked.js", function (ok1) {
      loadScript("/vendor/purify.js", function (ok2) {
        // 两者都就绪才渲染 HTML；否则纯文本兜底，绝不注入未消毒内容
        if (ok1 && ok2 && window.marked && window.DOMPurify) {
          $("sc").innerHTML = DOMPurify.sanitize(marked.parse(text));
        } else {
          $("sc").textContent = text;
        }
        // 解密成功后抹掉地址栏里的 #k（避免密钥留在历史记录/地址栏被旁观）
        try { history.replaceState(null, "", location.pathname); } catch (e) {}
      });
    });
  } catch (e) {
    $("st").textContent = "加载失败";
    $("sm").textContent = e.message;
  }
})();
</script>
</body>
</html>`;

export const SW_JS = `var CACHE = "memo-v2-v4";
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(["/", "/icon.svg", "/icon-192.png", "/favicon.ico"]); }).then(function () { return self.skipWaiting(); }));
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
  // 只缓存静态外壳：接口、分享页、隐藏分类入口一律走网络，避免缓存膨胀与串页
  if (!/^\/($|icon\.svg$|favicon\.ico$|icon-(180|192|512)\.png$|icon-maskable\.png$|manifest\.webmanifest$|vendor\/)/.test(url.pathname)) return;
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
  theme_color: "#0d1117",
  background_color: "#0d1117",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
  ],
});

export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#0d1117"/><path d="M18 16h28v32H18z" fill="#161b22" stroke="#3fb950" stroke-width="2"/><path d="M24 26h16M24 34h16M24 42h10" stroke="#3fb950" stroke-width="3" stroke-linecap="round"/></svg>`;