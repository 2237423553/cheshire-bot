// ═══════════════════════════════════════════════════════════════════════
//  API 面板页面 —— 纯 HTML/CSS/JS 单文件（无框架），由 api-panel.mjs 注入 token 后下发
//  视觉规格：方案 B「晨光瓷白 · 轻盈工作台」+ 档位 1（固定毛玻璃侧栏 / 4 格 KPI /
//  内联实时开关 / 四件套 shimmer 探测 / Ctrl+K 命令面板 / 完整生图编辑与搜索字段）
//  ⚠️ PAGE_HTML 外层是模板字面量：内部 JS 严禁使用反引号与美元花括号插值，一律用字符串拼接
// ═══════════════════════════════════════════════════════════════════════

export const PAGE_HTML = `<!doctype html>
<html lang="zh-CN" data-theme="light"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>柴郡 API 面板</title>
<style>
  :root, [data-theme="light"] {
    --bg: #f4f7fb;
    --bg-grad: radial-gradient(900px 420px at 85% -12%, rgba(37, 99, 235, .08), transparent 60%),
               radial-gradient(700px 400px at 12% 105%, rgba(14, 165, 233, .08), transparent 60%);
    --sidebar-bg: rgba(255, 255, 255, .82);
    --surface: #ffffff;
    --surface-2: #f8fafc;
    --surface-hover: #f1f5f9;
    --input-bg: #f8fafc;
    --line: rgba(15, 23, 42, .09);
    --line-strong: rgba(15, 23, 42, .18);
    --tx: #0f172a;
    --tx-sub: #475569;
    --tx-dim: #94a3b8;
    --acc: #2563eb;
    --acc-2: #0ea5e9;
    --acc-soft: rgba(37, 99, 235, .10);
    --ok: #059669;
    --ok-soft: rgba(5, 150, 105, .10);
    --warn: #d97706;
    --warn-soft: rgba(217, 119, 6, .12);
    --bad: #e11d48;
    --bad-soft: rgba(225, 29, 72, .10);
    --shadow-sm: 0 2px 10px rgba(15, 23, 42, .05);
    --shadow-md: 0 12px 28px rgba(15, 23, 42, .10);
    --radius: 14px;
    --radius-sm: 9px;
    --ease: cubic-bezier(.22, 1, .36, 1);
  }
  [data-theme="dark"] {
    --bg: #0b0f17;
    --bg-grad: radial-gradient(900px 420px at 82% -10%, rgba(56, 189, 248, .12), transparent 60%),
               radial-gradient(700px 400px at 18% 105%, rgba(129, 140, 248, .10), transparent 60%);
    --sidebar-bg: rgba(15, 21, 33, .76);
    --surface: #121927;
    --surface-2: #172033;
    --surface-hover: #1b263b;
    --input-bg: #0c121d;
    --line: rgba(148, 163, 184, .14);
    --line-strong: rgba(148, 163, 184, .26);
    --tx: #e6edf7;
    --tx-sub: #94a3b8;
    --tx-dim: #64748b;
    --acc: #38bdf8;
    --acc-2: #818cf8;
    --acc-soft: rgba(56, 189, 248, .14);
    --ok: #34d399;
    --ok-soft: rgba(52, 211, 153, .14);
    --warn: #fbbf24;
    --warn-soft: rgba(251, 191, 36, .14);
    --bad: #fb7185;
    --bad-soft: rgba(251, 113, 133, .14);
    --shadow-sm: 0 2px 10px rgba(0, 0, 0, .28);
    --shadow-md: 0 12px 30px rgba(0, 0, 0, .42);
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { height: 100%; }
  body {
    background: var(--bg);
    background-image: var(--bg-grad);
    background-attachment: fixed;
    color: var(--tx);
    font: 14px/1.6 "Segoe UI", "Microsoft YaHei", system-ui, -apple-system, sans-serif;
    transition: background-color .28s var(--ease), color .28s var(--ease);
  }

  .sidebar {
    position: fixed; top: 0; left: 0; bottom: 0; width: 244px; z-index: 50;
    background: var(--sidebar-bg);
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    border-right: 1px solid var(--line);
    display: flex; flex-direction: column; padding: 18px 14px;
  }
  .brand {
    display: flex; align-items: center; gap: 11px; padding: 4px 8px 16px;
    border-bottom: 1px solid var(--line); margin-bottom: 14px;
  }
  .brand-logo {
    width: 36px; height: 36px; border-radius: 11px; flex-shrink: 0;
    background: linear-gradient(135deg, var(--acc), var(--acc-2));
    display: grid; place-items: center; color: #fff; font-weight: 800; font-size: 16px;
    box-shadow: 0 6px 16px rgba(37, 99, 235, .24);
  }
  .brand h1 { font-size: 15px; font-weight: 700; letter-spacing: .2px; }
  .brand small { display: block; font-size: 11px; color: var(--tx-dim); }

  .nav-group { font-size: 11px; color: var(--tx-dim); padding: 8px 10px 4px; letter-spacing: .8px; text-transform: uppercase; }
  .nav-item {
    display: flex; align-items: center; gap: 9px; padding: 9px 11px; border-radius: 10px;
    color: var(--tx-sub); text-decoration: none; cursor: pointer; font-size: 13.5px;
    transition: background .18s var(--ease), color .18s var(--ease), transform .18s var(--ease);
    margin-bottom: 2px; border: 1px solid transparent; user-select: none;
  }
  .nav-item:hover { background: var(--surface-hover); color: var(--tx); transform: translateX(2px); }
  .nav-item.active {
    background: var(--acc-soft); color: var(--acc); font-weight: 600;
    border-color: rgba(37, 99, 235, .18);
  }
  .nav-item .badge {
    margin-left: auto; font-size: 11px; padding: 1px 7px; border-radius: 999px;
    background: var(--ok-soft); color: var(--ok); font-weight: 600;
  }
  .nav-item .badge.warn { background: var(--warn-soft); color: var(--warn); }

  .sidebar-foot {
    margin-top: auto; padding-top: 12px; border-top: 1px solid var(--line);
    display: flex; flex-direction: column; gap: 8px;
  }
  .status-pill {
    display: flex; align-items: center; gap: 9px; padding: 9px 11px; border-radius: 10px;
    background: var(--surface-2); border: 1px solid var(--line); font-size: 12px;
  }
  .pulse {
    width: 8px; height: 8px; border-radius: 50%; background: var(--ok); flex-shrink: 0;
    box-shadow: 0 0 0 0 rgba(5, 150, 105, .5);
    animation: pulse 2.2s infinite;
  }
  .pulse.off { background: var(--bad); animation: none; box-shadow: none; }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(5, 150, 105, .45); }
    70% { box-shadow: 0 0 0 8px rgba(5, 150, 105, 0); }
    100% { box-shadow: 0 0 0 0 rgba(5, 150, 105, 0); }
  }

  .content { padding: 24px 28px 80px 274px; max-width: 1260px; }
  .topbar {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin-bottom: 18px; flex-wrap: wrap;
  }
  .topbar-title h2 { font-size: 20px; font-weight: 700; }
  .topbar-title p { font-size: 12.5px; color: var(--tx-sub); margin-top: 2px; }
  .topbar-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }
  .kpi {
    background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
    padding: 14px 16px; box-shadow: var(--shadow-sm);
    transition: transform .22s var(--ease), border-color .22s var(--ease), box-shadow .22s var(--ease);
    animation: xrUp .42s var(--ease) backwards;
  }
  .kpi:nth-child(2) { animation-delay: .05s; }
  .kpi:nth-child(3) { animation-delay: .10s; }
  .kpi:nth-child(4) { animation-delay: .15s; }
  .kpi:hover { transform: translateY(-2px); border-color: var(--line-strong); box-shadow: var(--shadow-md); }
  .kpi .k-label { font-size: 12px; color: var(--tx-dim); display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  .kpi .k-val { font-size: 16px; font-weight: 700; margin-top: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kpi .k-sub { font-size: 11.5px; color: var(--tx-sub); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .tag { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; padding: 2px 8px; border-radius: 999px; font-weight: 600; white-space: nowrap; }
  .tag.ok { background: var(--ok-soft); color: var(--ok); }
  .tag.warn { background: var(--warn-soft); color: var(--warn); }
  .tag.bad { background: var(--bad-soft); color: var(--bad); }

  @keyframes xrUp {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .section { display: none; }
  .section.active { display: block; animation: xrUp .32s var(--ease) backwards; }
  .grid-2 { display: grid; grid-template-columns: 1.15fr .85fr; gap: 16px; align-items: start; }
  .card {
    background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
    padding: 18px 20px; box-shadow: var(--shadow-sm); margin-bottom: 16px;
    transition: border-color .2s var(--ease), box-shadow .2s var(--ease);
  }
  .card:hover { border-color: var(--line-strong); }
  .card-head {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid var(--line); flex-wrap: wrap;
  }
  .card-head h3 { font-size: 14.5px; font-weight: 700; display: flex; align-items: center; gap: 8px; }
  .card-head .sub { font-size: 12px; color: var(--tx-dim); }

  .kv-list { display: grid; grid-template-columns: 104px 1fr; gap: 8px 12px; font-size: 13px; }
  .kv-list .k { color: var(--tx-dim); font-weight: 600; }
  .kv-list .v { word-break: break-all; }

  .field { margin-bottom: 12px; }
  .field label { display: block; font-size: 12px; color: var(--tx-sub); margin-bottom: 5px; font-weight: 600; }
  .field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .input-group { display: flex; gap: 8px; align-items: center; position: relative; }
  .input-wrap { position: relative; flex: 1; }
  input[type=text], input[type=password], input[type=number], textarea, select {
    width: 100%; background: var(--input-bg); color: var(--tx);
    border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 8px 11px;
    font: inherit; font-size: 13.5px; transition: border-color .18s var(--ease), box-shadow .18s var(--ease);
  }
  textarea { font-family: Consolas, "Cascadia Code", monospace; font-size: 12.5px; resize: vertical; }
  input:focus, textarea:focus, select:focus {
    outline: none; border-color: var(--acc); box-shadow: 0 0 0 3px var(--acc-soft);
  }
  .hint { font-size: 12px; color: var(--tx-dim); margin-top: 4px; }

  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 8px 14px; border-radius: var(--radius-sm); font: inherit; font-size: 13px; font-weight: 600;
    border: 1px solid var(--line-strong); background: var(--surface-2); color: var(--tx);
    cursor: pointer; white-space: nowrap; position: relative; overflow: hidden;
    transition: transform .16s var(--ease), border-color .16s var(--ease), background .16s var(--ease);
  }
  .btn:hover { border-color: var(--acc); background: var(--surface-hover); transform: translateY(-1px); }
  .btn:active { transform: translateY(0); }
  .btn:disabled { opacity: .5; cursor: default; transform: none; }
  .btn.pri {
    background: linear-gradient(135deg, var(--acc), var(--acc-2)); color: #fff; border-color: transparent;
    box-shadow: 0 4px 14px rgba(37, 99, 235, .24);
  }
  .btn.pri::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(110deg, transparent 25%, rgba(255,255,255,.28) 50%, transparent 75%);
    transform: translateX(-120%); transition: transform .55s var(--ease);
  }
  .btn.pri:hover::after { transform: translateX(120%); }
  .btn.dan { color: var(--bad); border-color: rgba(225, 29, 72, .25); background: var(--bad-soft); }
  .btn.sm { padding: 5px 10px; font-size: 12px; }
  .btn.eye { width: 36px; padding: 7px 0; flex-shrink: 0; }
  .btn-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }

  .pill-radio {
    display: inline-flex; background: var(--input-bg); border: 1px solid var(--line);
    border-radius: var(--radius-sm); padding: 3px; gap: 3px; flex-wrap: wrap;
  }
  .pill-radio label { margin: 0; cursor: pointer; }
  .pill-radio input { display: none; }
  .pill-radio span {
    display: inline-block; padding: 5px 11px; border-radius: 6px; font-size: 12.5px;
    color: var(--tx-sub); transition: all .18s var(--ease); font-weight: 500;
  }
  .pill-radio input:checked + span { background: var(--acc-soft); color: var(--acc); font-weight: 700; }

  .sw-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .sw-item {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 12px 14px; border-radius: 11px; background: var(--surface-2); border: 1px solid var(--line);
    transition: border-color .18s var(--ease), transform .18s var(--ease);
  }
  .sw-item:hover { border-color: var(--line-strong); transform: translateY(-1px); }
  .sw-meta b { display: block; font-size: 13.5px; }
  .sw-meta span { font-size: 11.5px; color: var(--tx-dim); }
  .toggle {
    width: 44px; height: 24px; border-radius: 999px; background: var(--line-strong); border: none;
    position: relative; cursor: pointer; flex-shrink: 0; transition: background .22s var(--ease);
  }
  .toggle::after {
    content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%;
    background: #fff; box-shadow: 0 2px 5px rgba(0,0,0,.22); transition: transform .22s var(--ease);
  }
  .toggle.on { background: var(--ok); }
  .toggle.on::after { transform: translateX(20px); }

  .probe-list { display: flex; flex-direction: column; gap: 8px; }
  .probe-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 10px 12px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line);
    font-size: 13px;
  }
  .probe-row .detail { flex: 1; text-align: right; color: var(--tx-sub); font-size: 12.5px; word-break: break-word; }
  .shimmer {
    height: 14px; width: 160px; border-radius: 6px;
    background: linear-gradient(90deg, var(--surface-hover) 25%, var(--line-strong) 50%, var(--surface-hover) 75%);
    background-size: 200% 100%; animation: shimmer 1.2s infinite;
  }
  @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }

  .prof-list { display: flex; flex-direction: column; gap: 8px; }
  .prof-item {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 10px 12px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line);
  }
  .prof-item .meta { min-width: 0; flex: 1; }
  .prof-item .meta b { font-size: 13.5px; }
  .prof-item .acts { display: flex; gap: 6px; flex-shrink: 0; }

  .drop {
    position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 40;
    background: var(--surface); border: 1px solid var(--line-strong); border-radius: 10px;
    max-height: 220px; overflow-y: auto; box-shadow: var(--shadow-md); display: none;
  }
  .drop.open { display: block; animation: xrUp .18s var(--ease) backwards; }
  .drop .opt { padding: 8px 12px; cursor: pointer; font-size: 13px; display: flex; justify-content: space-between; }
  .drop .opt:hover { background: var(--acc-soft); color: var(--acc); }
  .drop .empty { padding: 10px 12px; font-size: 12px; color: var(--tx-dim); cursor: default; }

  .toast-wrap { position: fixed; right: 22px; bottom: 52px; z-index: 300; display: flex; flex-direction: column; gap: 8px; max-width: 420px; }
  .toast {
    padding: 11px 16px; border-radius: 11px; background: var(--surface); border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-md); font-size: 13px; line-height: 1.45;
    animation: toastIn .26s var(--ease) backwards;
  }
  .toast.ok { border-left: 3px solid var(--ok); }
  .toast.bad { border-left: 3px solid var(--bad); }
  .toast.busy { border-left: 3px solid var(--warn); }
  @keyframes toastIn { from { opacity: 0; transform: translateY(12px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }

  #bar {
    position: fixed; left: 244px; right: 0; bottom: 0; z-index: 40;
    background: var(--sidebar-bg); backdrop-filter: blur(12px);
    border-top: 1px solid var(--line); padding: 7px 24px; font-size: 12.5px; color: var(--tx-sub);
    display: flex; justify-content: space-between; align-items: center; gap: 12px;
  }
  #bar.ok { color: var(--ok); } #bar.bad { color: var(--bad); } #bar.busy { color: var(--warn); }
  .foot-note { font-size: 11px; color: var(--tx-dim); }

  .cmd-mask {
    position: fixed; inset: 0; background: rgba(15, 23, 42, .45); backdrop-filter: blur(4px);
    z-index: 250; display: none; place-items: start center; padding-top: 110px;
  }
  .cmd-mask.open { display: grid; }
  .cmd-box {
    width: min(480px, 92vw); background: var(--surface); border: 1px solid var(--line-strong);
    border-radius: 14px; box-shadow: var(--shadow-md); overflow: hidden; animation: xrUp .2s var(--ease) backwards;
  }
  .cmd-box input { border: none; border-bottom: 1px solid var(--line); border-radius: 0; padding: 13px 16px; background: transparent; }
  .cmd-box input:focus { box-shadow: none; }
  .cmd-item { padding: 10px 16px; cursor: pointer; display: flex; justify-content: space-between; font-size: 13px; }
  .cmd-item:hover { background: var(--acc-soft); color: var(--acc); }

  @media (max-width: 960px) {
    .sidebar { position: static; width: 100%; height: auto; border-right: none; border-bottom: 1px solid var(--line); }
    .content { padding: 18px 16px 70px; }
    #bar { left: 0; }
    .kpi-grid, .grid-2, .sw-grid, .field-row { grid-template-columns: 1fr; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
</style></head><body>

<aside class="sidebar">
  <div class="brand">
    <div class="brand-logo">柴</div>
    <div>
      <h1>柴郡 API 面板</h1>
      <small id="panel_port_txt">127.0.0.1 · 仅本机可访问</small>
    </div>
  </div>

  <div class="nav-group">控制台</div>
  <a class="nav-item active" data-sec="overview" onclick="go('overview')">⚡ 总览与功能开关 <span class="badge" id="nav_sw_badge">…</span></a>
  <a class="nav-item" data-sec="llm" onclick="go('llm')">🧠 LLM 模型与档案</a>
  <a class="nav-item" data-sec="imggen" onclick="go('imggen')">🎨 生图与编辑 API</a>
  <a class="nav-item" data-sec="media" onclick="go('media')">🎬 视频 / 语音 / 搜索</a>
  <a class="nav-item" data-sec="prompt" onclick="go('prompt')">📝 人设与提示词</a>

  <div class="sidebar-foot">
    <div class="status-pill">
      <span class="pulse off" id="bot_dot"></span>
      <div><b id="bot_txt">检测中…</b><div style="font-size:11px;color:var(--tx-dim)">OneBot 3000/3001</div></div>
    </div>
    <button class="btn sm" onclick="doRestart(true)">↻ 重启机器人</button>
    <div style="display:flex;gap:6px">
      <button class="btn sm" style="flex:1" onclick="openCmd()">⌘ 跳转 (Ctrl+K)</button>
      <button class="btn sm" id="theme_btn" onclick="toggleTheme()" title="切换浅色/深色">🌙</button>
    </div>
  </div>
</aside>

<main class="content">
  <div class="topbar">
    <div class="topbar-title">
      <h2 id="page_title">总览与功能开关</h2>
      <p id="page_sub">集中查看主力模型、媒体通道与功能开关；开关点切即刻生效，无需重启</p>
    </div>
    <div class="topbar-actions">
      <span class="tag ok" id="top_src_tag">读取中…</span>
      <button class="btn" onclick="refreshAll()">↻ 刷新状态</button>
      <button class="btn pri" onclick="go('llm'); probeAndSwitch()">⚡ 四件套探测并切换</button>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="k-label"><span>主力对话模型</span><span class="tag ok" id="kpi_llm_src">…</span></div>
      <div class="k-val" id="kpi_model">…</div>
      <div class="k-sub" id="kpi_think">思考档：…</div>
    </div>
    <div class="kpi">
      <div class="k-label"><span>生图 / 改图通道</span><span class="tag ok" id="kpi_img_tag">…</span></div>
      <div class="k-val" id="kpi_img_model">…</div>
      <div class="k-sub" id="kpi_img_sub">…</div>
    </div>
    <div class="kpi">
      <div class="k-label"><span>语音与唱歌</span><span class="tag ok" id="kpi_tts_tag">…</span></div>
      <div class="k-val" id="kpi_tts_model">…</div>
      <div class="k-sub" id="kpi_tts_sub">…</div>
    </div>
    <div class="kpi">
      <div class="k-label"><span>实时功能开关</span><span class="tag ok" id="kpi_sw_tag">…</span></div>
      <div class="k-val" id="kpi_sw_val">读取中…</div>
      <div class="k-sub">switches.json 每条消息热加载</div>
    </div>
  </div>

  <!-- 分区 1：总览与功能开关 -->
  <section id="sec-overview" class="section active">
    <div class="card">
      <div class="card-head">
        <h3>🎛️ 功能总闸（热更新，点切即刻生效）</h3>
        <span class="sub" id="sw_txt">正在同步 switches.json…</span>
      </div>
      <div class="sw-grid" id="sw_grid"></div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>📌 当前生效 LLM 配置</h3>
        <span class="sub" id="cur_src">…</span>
      </div>
      <div class="kv-list">
        <div class="k">模型</div><div class="v"><b id="cur_model">…</b></div>
        <div class="k">端点 URL</div><div class="v" id="cur_url">…</div>
        <div class="k">API Key</div><div class="v" id="cur_key">…</div>
        <div class="k">思考档</div><div class="v" id="cur_think">…</div>
        <div class="k">自定义头</div><div class="v" id="cur_hdr">…</div>
      </div>
    </div>
  </section>

  <!-- 分区 2：LLM 模型与档案 -->
  <section id="sec-llm" class="section">
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <h3>🧠 切换 LLM 模型</h3>
          <span class="sub">空 Key / 空自定义头均自动沿用当前配置</span>
        </div>
        <div class="field"><label>档案名（选填，切换或另存档案时记录）</label><input id="f_name" type="text" placeholder="如：MiMo Token Plan / DeepSeek 官方"></div>
        <div class="field"><label>API 端点 URL</label><input id="f_url" type="text" placeholder="API 端点 / /v1 结尾 / 官网控制台页（DeepSeek、Kimi、智谱、SiliconFlow、OpenRouter、Ollama 均识别）"></div>
        <div class="field">
          <label>API Key（留空 = 沿用当前 Key）</label>
          <div class="input-group"><input id="f_key" type="password" placeholder="留空 = 沿用当前 Key"><button class="btn eye" onclick="toggleEye('f_key')">👁</button></div>
        </div>
        <div class="field">
          <label>思考档</label>
          <div class="pill-radio">
            <label><input type="radio" name="tk" value="keep" checked><span>保持现状</span></label>
            <label><input type="radio" name="tk" value="default"><span>不传</span></label>
            <label><input type="radio" name="tk" value="auto"><span>auto</span></label>
            <label><input type="radio" name="tk" value="enabled"><span>enabled</span></label>
            <label><input type="radio" name="tk" value="disabled"><span>disabled</span></label>
          </div>
        </div>
        <div class="field">
          <label>模型 ID</label>
          <div class="input-group">
            <div class="input-wrap">
              <input id="f_model" type="text" autocomplete="off" placeholder="先拉列表，或直接输模型 ID">
              <div id="mdl_drop" class="drop"></div>
            </div>
            <button class="btn" onclick="loadModels()">拉取列表</button>
          </div>
          <div class="hint" id="mdl_hint"></div>
        </div>
        <div class="field">
          <label>自定义头（Name: Value，多行分隔；留空 = 沿用当前）</label>
          <textarea id="f_hdr" rows="2" placeholder="Name: Value，多行分隔；留空沿用当前头"></textarea>
          <div class="hint"><label style="display:inline-flex;align-items:center;gap:5px;font-weight:normal;cursor:pointer"><input id="f_hdr_clear" type="checkbox" style="width:auto"> 本次保存显式清空全部自定义头</label></div>
        </div>
        <div class="btn-row">
          <button class="btn pri" onclick="probeAndSwitch()">⚡ 探测四件套并切换</button>
          <button class="btn" onclick="saveOnly(false)">跳过探测直接切换</button>
          <button class="btn" onclick="saveOnly(true)">只存档案不切换</button>
        </div>
      </div>

      <div>
        <div class="card" id="probe_card">
          <div class="card-head">
            <h3>🧪 四件套探测结果</h3>
            <span class="sub" id="probe_status">基础 / 思考三档 / 工具 / 视觉</span>
          </div>
          <div class="probe-list" id="probe_list">
            <div class="hint">点击左侧「探测四件套并切换」运行串行探测（消耗 &lt;3K token/次）</div>
          </div>
          <div class="btn-row" id="probe_btns"></div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>📂 配置档案</h3>
            <span class="sub">llm-profiles.json</span>
          </div>
          <div class="prof-list" id="prof_tbl"><div class="hint">还没有存过档案</div></div>
          <div class="hint" style="margin-top:8px">档案含真 Key（已 gitignore）；请勿与 CLI 同时写配置。</div>
        </div>
      </div>
    </div>
  </section>

  <!-- 分区 3：生图与编辑 API -->
  <section id="sec-imggen" class="section">
    <div class="card">
      <div class="card-head">
        <h3>🎨 生图与编辑通道（imggen*）</h3>
        <span class="sub" id="img_hdr_hint">改完重启 bot 生效</span>
      </div>
      <div class="field-row">
        <div class="field"><label>文生图端点 (imggenUrl)</label><input id="m_url" type="text" placeholder="https://.../v1/images/generations"></div>
        <div class="field"><label>图生图编辑端点 (imggenEditUrl)</label><input id="m_edit_url" type="text" placeholder="https://.../v1/images/edits"></div>
      </div>
      <div class="field-row">
        <div class="field">
          <label>API Key（留空 = 沿用当前）</label>
          <div class="input-group"><input id="m_key" type="password" placeholder="留空 = 沿用当前 Key"><button class="btn eye" onclick="toggleEye('m_key')">👁</button></div>
        </div>
        <div class="field">
          <label>模型 ID (imggenModel)</label>
          <div class="input-group">
            <div class="input-wrap">
              <input id="m_model" type="text" autocomplete="off" placeholder="先拉列表，或直接输模型 ID">
              <div id="m_drop" class="drop"></div>
            </div>
            <button class="btn" onclick="pullMediaModels('imggen')">拉列表</button>
          </div>
        </div>
      </div>
      <div class="field-row">
        <div class="field"><label>画幅尺寸 (imggenSize)</label><input id="m_size" type="text" placeholder="auto / 1024x1024"></div>
        <div class="field"><label>质量档位 (imggenQuality)</label><input id="m_qual" type="text" placeholder="auto / low / medium / high"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>构图算力 (imggenComplexity)</label><input id="m_comp" type="text" placeholder="low / medium / high（gpt-image-2.6）"></div>
        <div class="field"><label>审核强度 (imggenModeration)</label><input id="m_mod" type="text" placeholder="low / auto（宽松档治误拒）"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Grok 比例 (imggenAspectRatio)</label><input id="m_ar" type="text" placeholder="auto / 16:9 / 1:1 / 21:9"></div>
        <div class="field"><label>Grok 分辨率 (imggenResolution)</label><input id="m_res" type="text" placeholder="1k / 2k"></div>
      </div>
      <div class="field">
        <label>生图自定义头 (imggenHeaders，如 APP-Code: xxx；留空 = 沿用当前)</label>
        <textarea id="m_hdr" rows="2" placeholder="Name: Value，多行分隔；留空沿用当前头"></textarea>
        <div class="hint"><label style="display:inline-flex;align-items:center;gap:5px;font-weight:normal;cursor:pointer"><input id="m_hdr_clear" type="checkbox" style="width:auto"> 更换中转商时清空旧自定义头（imggenHeaders）</label></div>
      </div>
      <div class="btn-row">
        <button class="btn pri" onclick="saveMedia('imggen')">保存生图配置</button>
        <button class="btn" onclick="testImggen()">花一张图的钱实测</button>
      </div>
      <div class="hint">实测 = 真生成一张最小红圆图（结果不进群直接丢弃）；面板保存后已即时刷新内存，点击实测即打最新配置。</div>
    </div>
  </section>

  <!-- 分区 4：视频 / 语音 / 搜索 -->
  <section id="sec-media" class="section">
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <h3>🔊 语音与唱歌 API（TTS）</h3>
          <span class="sub">说话与唱歌独立端点 / 独立 Key</span>
        </div>
        <div class="field"><label>说话端点 (ttsUrl)</label><input id="t_url" type="text"></div>
        <div class="field">
          <label>说话 Key（留空 = 沿用当前）</label>
          <div class="input-group"><input id="t_key" type="password" placeholder="留空 = 沿用当前"><button class="btn eye" onclick="toggleEye('t_key')">👁</button></div>
        </div>
        <div class="field-row">
          <div class="field"><label>说话模型 / 资源 ID (ttsModel)</label><input id="t_model" type="text" placeholder="seed-tts-2.0 / mimo-v2.5-tts-voicedesign"></div>
          <div class="field"><label>自动语音阈值（字）</label><input id="t_chars" type="number" min="1" placeholder="50"></div>
        </div>
        <div class="field"><label>豆包音色 ID (ttsVoice)</label><input id="t_voice" type="text" placeholder="端点指向 bytedance 时使用"></div>
        <div class="field"><label>声线描述 (ttsVoiceDesign)</label><textarea id="t_design" rows="3" placeholder="自然语言捏音色：只写「是什么」，少写否定句"></textarea></div>
        <div class="field"><label>唱歌端点 (ttsSingUrl)</label><input id="t_sing_url" type="text" placeholder="独立唱歌端点（支持豆包或 MiMo）"></div>
        <div class="field">
          <label>唱歌 Key（ttsSingKey，留空 = 沿用当前）</label>
          <div class="input-group"><input id="t_sing_key" type="password" placeholder="留空 = 沿用当前"><button class="btn eye" onclick="toggleEye('t_sing_key')">👁</button></div>
        </div>
        <div class="field-row">
          <div class="field"><label>唱歌模型 (ttsSingModel)</label><input id="t_sing_model" type="text" placeholder="seed-audio-1.0 / mimo-v2.5-tts"></div>
          <div class="field"><label>唱歌预置音色 (ttsSingVoice)</label><input id="t_sing" type="text" placeholder="茉莉 / 冰糖 / 苏打…"></div>
        </div>
        <div class="btn-row"><button class="btn pri" onclick="saveMedia('tts')">保存语音配置</button></div>
      </div>

      <div>
        <div class="card">
          <div class="card-head">
            <h3>🎬 生视频 API（vidgen*）</h3>
            <span class="sub">总闸在「功能开关」控制</span>
          </div>
          <div class="field"><label>端点 (vidgenUrl)</label><input id="v_url" type="text"></div>
          <div class="field">
            <label>Key（留空 = 沿用当前）</label>
            <div class="input-group"><input id="v_key" type="password" placeholder="留空 = 沿用当前"><button class="btn eye" onclick="toggleEye('v_key')">👁</button></div>
          </div>
          <div class="field">
            <label>模型 (vidgenModel)</label>
            <div class="input-group">
              <div class="input-wrap">
                <input id="v_model" type="text" autocomplete="off" placeholder="先拉列表，或直接输模型 ID">
                <div id="v_drop" class="drop"></div>
              </div>
              <button class="btn" onclick="pullMediaModels('vidgen')">拉列表</button>
            </div>
          </div>
          <div class="field"><label>成片时长上限（秒，超出弃用不发）</label><input id="v_max" type="number" min="1" max="60"></div>
          <div class="btn-row"><button class="btn pri" onclick="saveMedia('vidgen')">保存生视频配置</button></div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>🔍 Exa / Grok 搜索通道</h3>
            <span class="sub" id="search_status_txt">读取中…</span>
          </div>
          <div class="field">
            <label>Exa MCP 端点（exaMcpUrl，含 exaApiKey；留空 = 沿用当前）</label>
            <div class="input-group"><input id="s_exa_url" type="password" placeholder="https://mcp.exa.ai/mcp?exaApiKey=..."><button class="btn eye" onclick="toggleEye('s_exa_url')">👁</button></div>
            <div class="hint" id="s_exa_hint"></div>
          </div>
          <div class="field">
            <label>Grok 搜索专用 Key（grokKey，留空 = 沿用当前）</label>
            <div class="input-group"><input id="s_grok_key" type="password" placeholder="有 Grok Search 分组权限的 Key"><button class="btn eye" onclick="toggleEye('s_grok_key')">👁</button></div>
            <div class="hint" id="s_grok_hint"></div>
          </div>
          <div class="btn-row"><button class="btn pri" onclick="saveMedia('search')">保存搜索通道</button></div>
        </div>
      </div>
    </div>
  </section>

  <!-- 分区 5：人设与提示词 -->
  <section id="sec-prompt" class="section">
    <div class="card">
      <div class="card-head">
        <h3>📝 自定义提示词（prompt.json）</h3>
        <span class="sub">留空存盘 = 恢复 config.mjs 默认；保存后重启 bot 生效</span>
      </div>
      <div class="field">
        <label>角色人设 (systemPrompt) · <span id="p_sys_meta" style="color:var(--acc);font-weight:normal"></span></label>
        <textarea id="p_sys" rows="8" maxlength="8000"></textarea>
      </div>
      <div class="field">
        <label>#吃什么 推荐语模板 (eatPrompt) · <span id="p_eat_meta" style="color:var(--acc);font-weight:normal"></span></label>
        <textarea id="p_eat" rows="5" maxlength="8000"></textarea>
      </div>
      <div class="btn-row">
        <button class="btn pri" onclick="savePrompt()">保存提示词</button>
        <button class="btn dan" onclick="resetPrompt()">清掉自定义（回到 config.mjs 默认）</button>
      </div>
    </div>
  </section>
</main>

<div class="cmd-mask" id="cmd_mask" onclick="if(event.target===this)closeCmd()">
  <div class="cmd-box">
    <input id="cmd_in" type="text" placeholder="输入模块或动作（如：开关 / LLM / 生图 / 搜索 / 提示词 / 重启）…" oninput="filterCmd()">
    <div id="cmd_list"></div>
  </div>
</div>

<div class="toast-wrap" id="toasts"></div>
<div id="bar">
  <span id="bar_msg">就绪</span>
  <span class="foot-note">llmstate.json · switches.json · mediaapi.json · prompt.json</span>
</div>

<script>window.PT = "__PANEL_TOKEN__";</script>
<script>
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
let lastProbe = null, MODELS = [], SW_META = [], SW_STATE = {};

const SW_DESC = {
  search: 'chat 工具调用 Exa web_search / web_fetch',
  grokSearch: '#搜索 / #搜推 实时联网与 X 检索',
  imggen: '文生图 / 图生图编辑 / GIF 动图',
  bilibili: '免 @ 自动识别 BV 号与短链总结',
  vidgenEnabled: 'Grok 异步视频生成（按次计费）',
  repeat: '群内连发相同消息自动跟读一次',
  beacon: '喊「柴郡柴郡」秒回「大猪咪」+ 贴图',
  tts: '≤50 字自动语音化 + 朗读 / 唱歌',
};
const TITLES = {
  overview: ['总览与功能开关', '集中查看主力模型、媒体通道与功能开关；开关点切即刻生效，无需重启'],
  llm: ['LLM 模型与档案', '支持大厂控制台 URL 自动识别、四件套串行探测与多套档案一键切换'],
  imggen: ['生图与编辑 API', '统一管理文生图、图生图编辑端点、构图算力、审核档位及自定义请求头'],
  media: ['视频 / 语音 / 搜索', '管理豆包 TTS / 独立唱歌通道、生视频上限与 Exa / Grok 搜索通道'],
  prompt: ['人设与提示词', '在线调整柴郡人设与 #吃什么 推荐语模板，清掉自定义即回 config.mjs 默认'],
};

function applyTheme(t) {
  const mode = t === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', mode);
  $('theme_btn').textContent = mode === 'dark' ? '☀️' : '🌙';
  try { localStorage.setItem('cheshire_panel_theme', mode); } catch (e) {}
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}
try {
  const savedTheme = localStorage.getItem('cheshire_panel_theme');
  if (savedTheme === 'dark' || savedTheme === 'light') applyTheme(savedTheme);
} catch (e) {}

function go(sec) {
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.sec === sec));
  document.querySelectorAll('.section').forEach((s) => s.classList.toggle('active', s.id === 'sec-' + sec));
  if (TITLES[sec]) {
    $('page_title').textContent = TITLES[sec][0];
    $('page_sub').textContent = TITLES[sec][1];
  }
}

function bar(msg, cls) {
  $('bar_msg').textContent = msg;
  $('bar').className = cls || '';
  if (cls === 'ok' || cls === 'bad') toast(msg, cls);
}
function toast(msg, cls) {
  const w = $('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + (cls || 'ok');
  el.textContent = (cls === 'bad' ? '× ' : cls === 'busy' ? '… ' : '✓ ') + msg;
  w.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}
function toggleEye(id) {
  const el = $(id);
  el.type = el.type === 'password' ? 'text' : 'password';
}

async function api(path, opts) {
  opts = opts || {};
  const r = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'X-Panel-Token': window.PT, ...(opts.headers || {}) },
  });
  if (r.status === 403) throw new Error('面板令牌校验失败 —— 请刷新页面重开');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

// ── 下拉选择器（空提示项不可误点覆盖输入框）──
function makeDrop(inpId, dropId, onPick) {
  let list = [];
  const inp = $(inpId), d = $(dropId);
  const hide = () => { d.classList.remove('open'); };
  const render = () => {
    const q = inp.value.trim().toLowerCase();
    const hits = q ? list.filter((m) => m.toLowerCase().includes(q)) : list;
    d.innerHTML = hits.length
      ? hits.map((m) => '<div class="opt" data-v="' + esc(m) + '"><span>' + esc(m) + '</span><span style="color:var(--tx-dim);font-size:11px">选择</span></div>').join('')
      : '<div class="empty">没有匹配项，直接用当前输入值</div>';
    d.classList.add('open');
    d.querySelectorAll('.opt').forEach((el) => {
      el.onmousedown = (ev) => { ev.preventDefault(); inp.value = el.dataset.v; hide(); if (onPick) onPick(el.dataset.v); };
    });
  };
  inp.addEventListener('focus', () => { if (list.length) render(); });
  inp.addEventListener('input', () => { if (list.length) render(); });
  inp.addEventListener('blur', () => setTimeout(hide, 120));
  return { set(arr) { list = arr || []; if (list.length) render(); }, get() { return list; } };
}
const llmDrop = makeDrop('f_model', 'mdl_drop', (v) => { $('mdl_hint').textContent = '已选 ' + v; });
const imgDrop = makeDrop('m_model', 'm_drop');
const vidDrop = makeDrop('v_model', 'v_drop');

function parseHdrText(raw) {
  const out = {};
  const entries = String(raw || '').split(/[\\n\\r]+|[,;]\\s*(?=[A-Za-z0-9_-]+\\s*[:=])/);
  for (const line of entries) {
    const s = line.trim();
    if (!s) continue;
    const m = /^([A-Za-z0-9_-]+)\\s*[:=]\\s*([\\s\\S]*)$/.exec(s);
    if (!m) throw new Error('请求头格式不对：' + s + '（要 Name: Value）');
    out[m[1].trim()] = m[2].trim();
  }
  return out;
}

function formFrom() {
  const hdrTxt = $('f_hdr').value.trim();
  const clearHdr = $('f_hdr_clear').checked;
  const headers = clearHdr ? {} : (hdrTxt ? parseHdrText(hdrTxt) : null);
  return {
    name: $('f_name').value.trim(),
    url: $('f_url').value.trim(),
    key: $('f_key').value,
    model: $('f_model').value.trim(),
    headers: headers,
    thinking: (document.querySelector('input[name=tk]:checked') || {}).value || 'keep',
  };
}
function getForm() {
  try { return formFrom(); } catch (e) { bar(e.message, 'bad'); return null; }
}

async function refresh() {
  try {
    const st = await api('/api/state');
    if (st.panelPort) $('panel_port_txt').textContent = '127.0.0.1:' + st.panelPort + ' · 仅本机';
    $('cur_model').textContent = st.model;
    $('kpi_model').textContent = st.model;
    $('cur_src').textContent = st.stateSource === 'llmstate' ? 'llmstate.json 运行时覆盖' : 'config.mjs 出厂默认';
    $('kpi_llm_src').textContent = st.stateSource === 'llmstate' ? '覆盖生效' : '默认';
    $('top_src_tag').textContent = st.stateSource === 'llmstate' ? '● llmstate.json 生效' : '● config.mjs 默认';
    $('cur_url').textContent = st.llmUrl;
    $('cur_key').textContent = st.hasKey ? st.llmKeyMasked + '（已打码）' : '未设置';
    $('cur_think').textContent = st.thinkingLabel;
    $('kpi_think').textContent = '思考档：' + st.thinkingLabel;
    const hdrKeys = Object.keys(st.llmHeaders || {});
    $('cur_hdr').textContent = hdrKeys.length ? hdrKeys.join(', ') : '—';
    $('bot_txt').textContent = st.botRunning ? 'bot.mjs 运行中' : 'bot.mjs 未运行';
    $('bot_dot').className = 'pulse' + (st.botRunning ? '' : ' off');
    if (Array.isArray(st.modelList) && st.modelList.length) {
      MODELS = st.modelList;
      llmDrop.set(MODELS);
      $('mdl_drop').classList.remove('open');
    }
    loadProfiles();
  } catch (e) { bar('状态刷新失败：' + e.message, 'bad'); }
}

function loadProfiles() {
  api('/api/profiles').then((db) => {
    const rows = [];
    for (const p of (db.profiles || [])) {
      const pb = (p.probe && p.probe.items) ? p.probe.items : {};
      const dots = p.probe ? ['basic', 'thinking', 'tools', 'vision'].map((k) => (pb[k] && pb[k].ok ? '●' : '○')).join('') : '—';
      rows.push('<div class="prof-item"><div class="meta"><b>' + esc(p.name) + '</b>'
        + (p.id === db.activeId ? ' <span class="tag ok">生效中</span>' : '')
        + '<div class="hint">' + esc(p.model || '') + ' · 探测 ' + esc(dots) + ' · ' + esc(p.llmUrl) + '</div></div>'
        + '<div class="acts"><button class="btn sm" onclick="applyProf(\\'' + esc(p.id) + '\\')">启用</button>'
        + '<button class="btn sm dan" onclick="delProf(\\'' + esc(p.id) + '\\')">删除</button></div></div>');
    }
    $('prof_tbl').innerHTML = rows.length ? rows.join('') : '<div class="hint">还没有存过档案</div>';
  }).catch((e) => bar('档案读取失败：' + e.message, 'bad'));
}

async function loadModels() {
  const f = getForm(); if (!f) return;
  if (!f.url) return bar('先填 URL', 'bad');
  bar('正在拉取模型列表…', 'busy');
  try {
    const j = await api('/api/models', { method: 'POST', body: JSON.stringify({ url: f.url, key: f.key, headers: f.headers }) });
    MODELS = j.models || [];
    llmDrop.set(MODELS);
    $('mdl_hint').textContent = '已拉取 ' + MODELS.length + ' 个模型（点击模型框打开，输入可过滤）';
    bar('模型列表拉取成功（' + MODELS.length + ' 个）', 'ok');
  } catch (e) { bar('拉列表失败：' + e.message, 'bad'); $('mdl_hint').textContent = ''; }
}

async function runProbe() {
  const f = getForm(); if (!f) return null;
  if (!f.model) { bar('先选择或输入模型 ID', 'bad'); return null; }
  bar('四件套探测中（基础/思考三档/工具/视觉）… 约半分钟', 'busy');
  $('probe_status').textContent = '串行探测中…';
  $('probe_list').innerHTML = ['基础生成', 'thinking 三档', '工具调用', '图片视觉']
    .map((n) => '<div class="probe-row"><span>' + n + '</span><div class="shimmer"></div></div>').join('');
  $('probe_btns').innerHTML = '';
  try {
    const j = await api('/api/probe', { method: 'POST', body: JSON.stringify({ url: f.url, key: f.key, model: f.model, headers: f.headers }) });
    renderProbe(j);
    bar('探测完成，耗时 ' + Math.round(j.durationMs / 1000) + 's' + (j.allOk ? '（全绿）' : '（有失败项）'), j.allOk ? 'ok' : 'bad');
    return j;
  } catch (e) {
    $('probe_status').textContent = '探测中断';
    $('probe_list').innerHTML = '<div class="probe-row"><span>错误</span><span class="tag bad">' + esc(e.message) + '</span></div>';
    bar('探测失败：' + e.message, 'bad');
    return null;
  }
}

function probeBadge(ok, warn, lat) {
  const cls = ok === true ? (warn ? 'warn' : 'ok') : 'bad';
  const mark = ok === true ? (warn ? '⚠' : '√') : '×';
  return '<span class="tag ' + cls + '">' + mark + (lat ? ' ' + Math.round(lat) + 'ms' : '') + '</span>';
}
function renderProbe(j) {
  lastProbe = j;
  const it = j.items || {};
  const rows = [];
  rows.push('<div class="probe-row"><span>基础生成</span><span class="detail">' + esc(it.basic && it.basic.detail || '') + '</span>' + probeBadge(it.basic && it.basic.ok, false, it.basic && it.basic.latencyMs) + '</div>');
  const tv = (it.thinking && it.thinking.tiers) || {};
  for (const t of ['enabled', 'disabled', 'auto']) {
    const v = tv[t] || {};
    const txt = v.accepted ? (v.reasoningPresent ? '接受（有思考）' : '接受') : ((v.kind || '') + ' ' + (v.detail || ''));
    rows.push('<div class="probe-row"><span>thinking.' + t + '</span><span class="detail">' + esc(txt) + '</span>' + probeBadge(v.accepted, v.kind === 'param-rejected', v.latencyMs) + '</div>');
  }
  rows.push('<div class="probe-row"><span>推荐思考档</span><span class="detail">' + esc(JSON.stringify((it.thinking && it.thinking.recommended) || 'default')) + ' · ' + esc((it.thinking && it.thinking.detail) || '') + '</span></div>');
  rows.push('<div class="probe-row"><span>工具调用</span><span class="detail">' + esc(it.tools && it.tools.detail || '') + '</span>' + probeBadge(it.tools && it.tools.ok, it.tools && it.tools.warning, it.tools && it.tools.latencyMs) + '</div>');
  rows.push('<div class="probe-row"><span>图片视觉</span><span class="detail">' + esc(it.vision && it.vision.detail || '') + '</span>' + probeBadge(it.vision && it.vision.ok, it.vision && it.vision.kindExtra === 'ok-loose', it.vision && it.vision.latencyMs) + '</div>');
  $('probe_list').innerHTML = rows.join('');
  $('probe_status').textContent = '耗时 ' + Math.round((j.durationMs || 0) / 1000) + 's · ' + (j.allOk ? '全绿' : '有失败项');
  const btns = $('probe_btns'); btns.innerHTML = '';
  if (!j.allOk) {
    const b = document.createElement('button'); b.className = 'btn dan'; b.textContent = '⚠ 有失败项，仍然切换';
    b.onclick = () => doSave(false); btns.appendChild(b);
  }
  const b2 = document.createElement('button'); b2.className = 'btn'; b2.textContent = '另存探测结果为档案';
  b2.onclick = () => doSave(true); btns.appendChild(b2);
}

async function doSave(asProfile) {
  const f = getForm(); if (!f) return;
  if (!f.model) return bar('模型 ID 不能为空', 'bad');
  bar('写盘中…', 'busy');
  try {
    const payload = {
      url: f.url, key: f.key, model: f.model, thinking: f.thinking, headers: f.headers,
      name: asProfile ? (f.name || f.model) : (f.name || null),
      switch: !asProfile,
      modelList: MODELS.length ? MODELS : undefined,
      probe: lastProbe || undefined,
    };
    const j = await api('/api/save', { method: 'POST', body: JSON.stringify(payload) });
    if (asProfile) bar('档案已存：' + j.profileName + '（未切换）', 'ok');
    else bar('已切换为 ' + j.model + '，写盘完成', 'ok');
    $('f_hdr_clear').checked = false;
    await refresh();
    if (!asProfile && confirm('写盘成功。现在重启机器人让新模型生效？')) await doRestart(false, true);
  } catch (e) { bar('保存失败：' + e.message, 'bad'); }
}
async function probeAndSwitch() {
  const f = getForm(); if (!f) return;
  if (!f.model) return bar('先填写或选择模型 ID', 'bad');
  const j = await runProbe();
  if (!j) return;
  if (!j.allOk && !confirm('有失败项：\\n' + (j.errors || []).join('\\n') + '\\n' + (j.warnings || []).join('\\n') + '\\n\\n仍然切换吗？')) return;
  await doSave(false);
}
async function saveOnly(asProfile) { await doSave(asProfile); }

async function doRestart(fromCard, afterSwitch) {
  if (!afterSwitch && !confirm('确认重启机器人？（只重启 bot，SnowLuma 不动，约 6 秒）')) return;
  bar('正在重启机器人…', 'busy');
  try {
    await api('/api/restart', { method: 'POST', body: '{}' });
    bar('机器人已重启，约 4 秒后自动恢复', 'ok');
  } catch (e) { bar('重启失败：' + e.message, 'bad'); }
  setTimeout(refresh, 1200);
}

async function applyProf(id) {
  if (!confirm('启用这套配置？会覆盖当前 llmstate.json。')) return;
  bar('正在验证并启用档案…', 'busy');
  try {
    await api('/api/profiles/apply', { method: 'POST', body: JSON.stringify({ id, verify: true }) });
    bar('档案已启用（快速探活通过）', 'ok');
    await refresh();
    if (confirm('现在重启机器人让档案生效？')) await doRestart(false, true);
  } catch (e) { bar('启用失败：' + e.message, 'bad'); }
}
async function delProf(id) {
  if (!confirm('删除这套档案？（不影响当前生效配置）')) return;
  try { await api('/api/profiles?id=' + encodeURIComponent(id), { method: 'DELETE' }); bar('档案已删除', 'ok'); refresh(); }
  catch (e) { bar('删除失败：' + e.message, 'bad'); }
}

// ── 内联实时功能开关（启动即加载，点切即生效）──
function renderSwitches() {
  const g = $('sw_grid');
  g.innerHTML = SW_META.map((m) => {
    const on = Boolean(SW_STATE[m.key]);
    const desc = SW_DESC[m.key] || 'switches.json 热加载控制';
    return '<div class="sw-item"><div class="sw-meta"><b>' + esc(m.label) + '</b><span>' + esc(desc) + '</span></div>'
      + '<button class="toggle ' + (on ? 'on' : '') + '" onclick="toggleSw(\\'' + esc(m.key) + '\\')" aria-label="' + esc(m.label) + '"></button></div>';
  }).join('');
  const onList = SW_META.filter((m) => SW_STATE[m.key]);
  const offList = SW_META.filter((m) => !SW_STATE[m.key]);
  $('nav_sw_badge').textContent = onList.length + '/' + SW_META.length + ' 开';
  $('nav_sw_badge').className = 'badge' + (offList.length ? ' warn' : '');
  $('kpi_sw_tag').textContent = onList.length + ' 开 / ' + offList.length + ' 关';
  $('kpi_sw_val').textContent = offList.length ? offList.map((m) => m.label).join('、') + '已关' : '全部营业中';
  $('sw_txt').textContent = '开 ' + onList.length + ' 项 · 关 ' + offList.length + ' 项';
}
async function loadSwitches() {
  try {
    const j = await api('/api/switches');
    SW_META = j.meta || [];
    SW_STATE = j.switches || {};
    renderSwitches();
  } catch (e) { bar('读取功能开关失败：' + e.message, 'bad'); }
}
async function toggleSw(key) {
  const next = !SW_STATE[key];
  SW_STATE[key] = next;
  renderSwitches();
  try {
    const payload = {}; payload[key] = next;
    const j = await api('/api/switches', { method: 'POST', body: JSON.stringify(payload) });
    SW_STATE = { ...SW_STATE, ...(j.switches || {}) };
    renderSwitches();
    const item = SW_META.find((m) => m.key === key);
    bar((item ? item.label : key) + '已' + (next ? '开启' : '关闭') + '（即刻生效，无需重启）', 'ok');
  } catch (e) {
    SW_STATE[key] = !next;
    renderSwitches();
    bar('开关保存失败：' + e.message, 'bad');
  }
}

// ── 媒体 / 语音 / 搜索 API ──
async function pullMediaModels(side) {
  const url = $(side === 'imggen' ? 'm_url' : 'v_url').value.trim();
  if (!url) return bar('先填端点 URL', 'bad');
  const key = $(side === 'imggen' ? 'm_key' : 'v_key').value;
  bar('正在拉取' + (side === 'imggen' ? '生图' : '生视频') + '模型列表…', 'busy');
  try {
    const j = await api('/api/media-models', { method: 'POST', body: JSON.stringify({ side, url, key }) });
    (side === 'imggen' ? imgDrop : vidDrop).set(j.models || []);
    bar('拉到 ' + (j.models || []).length + ' 个模型（点模型框筛选）', 'ok');
  } catch (e) { bar('拉列表失败：' + e.message, 'bad'); }
}

async function loadMedia() {
  try {
    const j = await api('/api/media');
    const im = j.imggen || {}, vg = j.vidgen || {}, tt = j.tts || {}, sr = j.search || {};
    $('m_url').value = im.url || ''; $('m_edit_url').value = im.editUrl || '';
    $('m_model').value = im.model || ''; $('m_size').value = im.size || '';
    $('m_ar').value = im.aspectRatio || ''; $('m_res').value = im.resolution || '';
    $('m_qual').value = im.quality || ''; $('m_comp').value = im.complexity || '';
    $('m_mod').value = im.moderation || '';
    $('img_hdr_hint').textContent = (im.headerKeys && im.headerKeys.length) ? ('当前自定义头：' + im.headerKeys.join(', ')) : '未配自定义头 · 改完重启生效';
    $('kpi_img_model').textContent = im.model || '未设置';
    $('kpi_img_tag').textContent = im.hasKey ? 'Key 已配' : '待配 Key';
    $('kpi_img_tag').className = 'tag ' + (im.hasKey ? 'ok' : 'warn');
    $('kpi_img_sub').textContent = (im.url || '').replace(/^https?:\\/\\//, '').split('/')[0] + ' · 审核 ' + (im.moderation || 'auto');

    $('v_url').value = vg.url || ''; $('v_model').value = vg.model || ''; $('v_max').value = vg.maxSeconds || 15;

    $('t_url').value = tt.url || ''; $('t_model').value = tt.model || ''; $('t_design').value = tt.voiceDesign || '';
    $('t_chars').value = tt.autoChars || ''; $('t_voice').value = tt.voice || '';
    $('t_sing_url').value = tt.singUrl || ''; $('t_sing_model').value = tt.singModel || '';
    $('t_sing').value = tt.singVoice || '';
    $('kpi_tts_model').textContent = (tt.model || '—') + ' / ' + (tt.singModel || '—');
    $('kpi_tts_tag').textContent = /bytedance/i.test(tt.url || '') ? '豆包 2.0' : 'MiMo';
    $('kpi_tts_sub').textContent = '自动语音 ≤' + (tt.autoChars || 50) + ' 字 · 唱歌 Key ' + (tt.hasSingKey ? '已独立配' : '沿用主 Key');

    $('s_exa_hint').textContent = '当前：' + (sr.exaMcpUrlMasked || '默认匿名通道') + (sr.hasExaKey ? '（已带 Key）' : '（匿名免费）');
    $('s_grok_hint').textContent = '当前 Grok Key：' + (sr.grokKeyMasked || '未设置');
    $('search_status_txt').textContent = (sr.hasExaKey ? 'Exa 带Key' : 'Exa 匿名') + ' · ' + (sr.hasGrokKey ? 'Grok 已配' : 'Grok 未配');
  } catch (e) { bar('读媒体配置失败：' + e.message, 'bad'); }
}

function numField(id, key, out) {
  const raw = $(id).value.trim();
  if (raw !== '' && Number(raw) > 0) out[key] = Number(raw);
}
const MEDIA_NAME = { imggen: '生图', vidgen: '生视频', tts: '语音', search: '搜索通道' };
async function saveMedia(side) {
  const t = {};
  try {
    if (side === 'imggen') {
      Object.assign(t, {
        imggenUrl: $('m_url').value.trim(),
        imggenEditUrl: $('m_edit_url').value.trim(),
        imggenKey: $('m_key').value,
        imggenModel: $('m_model').value.trim(),
        imggenSize: $('m_size').value.trim(),
        imggenAspectRatio: $('m_ar').value.trim(),
        imggenResolution: $('m_res').value.trim(),
        imggenQuality: $('m_qual').value.trim(),
        imggenComplexity: $('m_comp').value.trim(),
        imggenModeration: $('m_mod').value.trim(),
      });
      if ($('m_hdr_clear').checked) t.imggenHeaders = null;
      else if ($('m_hdr').value.trim()) t.imggenHeaders = parseHdrText($('m_hdr').value.trim());
    } else if (side === 'vidgen') {
      Object.assign(t, { vidgenUrl: $('v_url').value.trim(), vidgenKey: $('v_key').value, vidgenModel: $('v_model').value.trim() });
      numField('v_max', 'vidgenMaxSeconds', t);
    } else if (side === 'tts') {
      Object.assign(t, {
        ttsUrl: $('t_url').value.trim(), ttsKey: $('t_key').value, ttsModel: $('t_model').value.trim(),
        ttsVoice: $('t_voice').value.trim(), ttsVoiceDesign: $('t_design').value.trim(),
        ttsSingUrl: $('t_sing_url').value.trim(), ttsSingKey: $('t_sing_key').value,
        ttsSingModel: $('t_sing_model').value.trim(), ttsSingVoice: $('t_sing').value.trim(),
      });
      numField('t_chars', 'ttsAutoVoiceChars', t);
    } else if (side === 'search') {
      if ($('s_exa_url').value.trim()) t.exaMcpUrl = $('s_exa_url').value.trim();
      if ($('s_grok_key').value.trim()) t.grokKey = $('s_grok_key').value.trim();
      if (!Object.keys(t).length) return bar('请至少填写一项需要更新的搜索通道配置', 'bad');
    }
    await api('/api/media', { method: 'POST', body: JSON.stringify(t) });
    $('m_hdr_clear').checked = false;
    $('s_exa_url').value = ''; $('s_grok_key').value = '';
    await loadMedia();
    bar('已保存（' + MEDIA_NAME[side] + '）—— 重启机器人后生效', 'ok');
    if (confirm('保存成功。现在重启机器人让配置生效？')) await doRestart(false, true);
  } catch (e) { bar('保存失败：' + e.message, 'bad'); }
}

async function testImggen() {
  if (!confirm('真生成一张最小测试图（花一张图的钱，结果不进群直接丢弃）？')) return;
  bar('生图实测中（十几秒到一分钟）…', 'busy');
  try {
    const j = await api('/api/imggen-test', { method: 'POST', body: '{}' });
    bar('生图通了！返回 ' + Math.round(j.bytes / 1024) + 'KB 图（未进群）', 'ok');
  } catch (e) { bar('生图实测失败：' + e.message, 'bad'); }
}

// ── 自定义提示词 ──
const P_LIMIT = 8000;
function pMeta(ta, meta, saved) {
  const n = $(ta).value.length;
  $(meta).textContent = n + ' / ' + P_LIMIT + ' 字 · ' + (saved ? '当前生效：自定义版' : '当前生效：config.mjs 默认');
}
async function loadPrompt() {
  try {
    const j = await api('/api/prompt');
    $('p_sys').value = j.systemPrompt || ''; $('p_eat').value = j.eatPrompt || '';
    pMeta('p_sys', 'p_sys_meta', j.overridden && j.overridden.systemPrompt);
    pMeta('p_eat', 'p_eat_meta', j.overridden && j.overridden.eatPrompt);
  } catch (e) { bar('读提示词失败：' + e.message, 'bad'); }
}
async function savePrompt() {
  const sys = $('p_sys').value, eat = $('p_eat').value;
  if (sys.length > P_LIMIT || eat.length > P_LIMIT) return bar('超过 ' + P_LIMIT + ' 字上限', 'bad');
  if (!sys.trim() && !eat.trim()) return bar('两个都清空等于恢复默认 —— 请用「清掉自定义」按钮', 'bad');
  try {
    await api('/api/prompt', { method: 'POST', body: JSON.stringify({ systemPrompt: sys, eatPrompt: eat }) });
    bar('提示词已保存 —— 重启机器人后生效', 'ok');
    await loadPrompt();
    if (confirm('现在重启机器人让新提示词生效？')) await doRestart(false, true);
  } catch (e) { bar('保存失败：' + e.message, 'bad'); }
}
async function resetPrompt() {
  if (!confirm('清掉自定义提示词，回到 config.mjs 默认？（重启后生效）')) return;
  try {
    await api('/api/prompt', { method: 'POST', body: JSON.stringify({ systemPrompt: '', eatPrompt: '' }) });
    bar('自定义已清掉 —— 重启机器人后回到默认', 'ok');
    await loadPrompt();
    if (confirm('现在重启机器人？')) await doRestart(false, true);
  } catch (e) { bar('清掉失败：' + e.message, 'bad'); }
}

// ── 命令面板（Ctrl+K）──
const CMDS = [
  { label: '⚡ 跳转到：总览与功能开关', fn: () => go('overview') },
  { label: '🧠 跳转到：LLM 模型与档案', fn: () => go('llm') },
  { label: '🎨 跳转到：生图与编辑 API', fn: () => go('imggen') },
  { label: '🎬 跳转到：视频 / 语音 / 搜索', fn: () => go('media') },
  { label: '📝 跳转到：人设与提示词', fn: () => go('prompt') },
  { label: '↻ 刷新全部状态', fn: () => refreshAll() },
  { label: '↻ 重启机器人', fn: () => doRestart(true) },
  { label: '🌓 切换浅色 / 深色主题', fn: () => toggleTheme() },
];
function openCmd() { $('cmd_mask').classList.add('open'); $('cmd_in').value = ''; filterCmd(); $('cmd_in').focus(); }
function closeCmd() { $('cmd_mask').classList.remove('open'); }
function filterCmd() {
  const q = $('cmd_in').value.trim().toLowerCase();
  const hits = CMDS.filter((c) => c.label.toLowerCase().includes(q));
  $('cmd_list').innerHTML = hits.map((c) => '<div class="cmd-item" data-i="' + CMDS.indexOf(c) + '"><span>' + esc(c.label) + '</span><span style="color:var(--tx-dim)">↵</span></div>').join('');
  $('cmd_list').querySelectorAll('.cmd-item').forEach((el) => {
    el.onclick = () => { CMDS[Number(el.dataset.i)].fn(); closeCmd(); };
  });
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmd(); }
  if (e.key === 'Escape') closeCmd();
});

function refreshAll() { refresh(); loadSwitches(); loadMedia(); loadPrompt(); }
refreshAll();
</script></body></html>`;
