// ═══════════════════════════════════════════════════════════════════════
//  API 配置面板（本地 Web）—— 双击「切换面板.cmd」或 bun run api-panel.mjs --open
//
//  - 只绑 127.0.0.1（回环），不触发 Windows 防火墙弹窗
//  - 随机 token 注入页面，所有 /api 校验 X-Panel-Token + Origin（防其它本地进程/网页乱点）
//  - 所有响应 Key 打码；报错先 sanitizeErr 再落 console；无访问日志
//  - 写盘统一走 llm-state.mjs（唯一写入口，原子写）；进程控制走 botctl.mjs
//  - 端口 5098 起，被占向 5090–5097 顺延；占用者若是本面板则提示已在运行
// ═══════════════════════════════════════════════════════════════════════
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cfg, MEDIA_OVERRIDE_KEYS } from './config.mjs';
import { normalizeChatUrl, modelsUrlOf, mediaModelsUrlOf, fetchModels, probeModel, maskKey, assertSafeUrl, parseHeaders } from './providers.mjs';
import { loadState, saveState, listProfiles, upsertProfile, deleteProfile, applyProfile, writeJsonAtomic, readJson } from './llm-state.mjs';
import { restartBot, isBotRunning } from './botctl.mjs';
import { runProbeSuite } from './probe-suite.mjs';
import { SWITCHES } from './switches-meta.mjs';
import * as imggen from './imggen.mjs';
import { PAGE_HTML } from './panel-page.mjs';

const TOKEN = crypto.randomUUID();
const __dir = path.dirname(fileURLToPath(import.meta.url));
const SWITCH_PATH = path.join(__dir, 'switches.json');
const MEDIA_PATH = path.join(__dir, 'mediaapi.json');
// 键清单唯一来源（10-30 评审：手抄清单已漂移——面板漏 tts 开关和 TTS 三键）
const SWITCH_KEYS = SWITCHES.map((s) => s.key);
const MEDIA_KEYS = MEDIA_OVERRIDE_KEYS;
const MEDIA_URL_KEYS = ['imggenUrl', 'imggenEditUrl', 'vidgenUrl', 'ttsUrl', 'ttsSingUrl', 'exaMcpUrl'];   // 落盘前必须过 SSRF 闸的键
const PROMPT_PATH = path.join(__dir, 'prompt.json');
const PROMPT_LIMIT = 8000;   // 提示词最长字符（防手滑把 10 万字灌进每条消息）
const OPEN_BROWSER = process.argv.includes('--open');
const PORTS = [5098, 5097, 5096, 5095, 5094, 5093, 5092, 5091, 5090];
const BASE_CFG_SNAPSHOT = { ...cfg };   // 启动基准，用于清除覆盖项时回落

/** 从磁盘重新同步 llmstate / mediaapi / prompt 到内存 cfg（解决写盘后面板读旧值/覆写回旧 Key 的陈旧状态问题） */
function syncCfg() {
  const st = loadState();
  for (const k of ['llmUrl', 'llmKey', 'model', 'thinking', 'modelList', 'llmHeaders', 'masterUids']) {
    if (st && st[k] !== undefined && st[k] !== null && st[k] !== '') cfg[k] = st[k];
    else cfg[k] = BASE_CFG_SNAPSHOT[k];
  }
  const med = readJson(MEDIA_PATH);
  for (const k of MEDIA_OVERRIDE_KEYS) {
    if (med && med[k] !== undefined && med[k] !== null && med[k] !== '') cfg[k] = med[k];
    else cfg[k] = BASE_CFG_SNAPSHOT[k];
  }
  const prm = readJson(PROMPT_PATH);
  for (const k of ['systemPrompt', 'eatPrompt']) {
    if (prm && typeof prm[k] === 'string' && prm[k].trim() !== '') cfg[k] = prm[k];
    else cfg[k] = BASE_CFG_SNAPSHOT[k];
  }
}

const thinkingLabel = (t) =>
  !t ? 'config.mjs 默认'
  : typeof t === 'string' ? (t === 'default' ? '不传思考参数' : t)
  : t.type ? `${t.type}（模型${t.type === 'auto' ? '自己决定' : t.type === 'enabled' ? '强制思考' : '不思考'}）`
  : JSON.stringify(t);

/** 报错落日志前把钥匙抹掉（覆盖含连字符的 sk-proj-... / sk-or-v1-...） */
function sanitizeErr(e) {
  return String(e?.stack ?? e)
    .replace(/Bearer\s+\S+/gi, 'Bearer ***')
    .replace(/(sk-|oc_sk_)[A-Za-z0-9._-]+/gi, '$1***');
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
function fail(e, status = 400) {
  console.error('[panel]', sanitizeErr(e));
  return json({ error: sanitizeErr(e?.message ?? e).slice(0, 300) }, status);
}
function needToken(req) {
  // 常数时间比较：按 UTF-8 字节长度比对，避免非 ASCII 等字符长度触发 timingSafeEqual RangeError
  const given = req.headers.get('x-panel-token') ?? '';
  const givenBuf = Buffer.from(given, 'utf8');
  const tokenBuf = Buffer.from(TOKEN, 'utf8');
  const ok = givenBuf.length === tokenBuf.length && crypto.timingSafeEqual(givenBuf, tokenBuf);
  if (!ok) throw Object.assign(new Error('面板令牌不对'), { status: 403 });
  const origin = req.headers.get('origin');
  // 127.0.0.1 和 localhost 都认（10-24 评审：只认 127.0.0.1 前缀时用 localhost 打开面板会全程 403）；
  // 端口不限死——面板端口会顺延。真正的门闩是上面的 X-Panel-Token。
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
    throw Object.assign(new Error('来源不对（拒绝跨面板调用）'), { status: 403 });
  }
}
async function bodyJson(req) {
  try { return await req.json(); } catch { return {}; }
}

// ── 业务攒数 ──
function stateInfo() {
  syncCfg();
  const st = loadState();
  return {
    llmUrl: cfg.llmUrl, model: cfg.model, thinking: cfg.thinking, thinkingLabel: thinkingLabel(cfg.thinking),
    llmKeyMasked: maskKey(cfg.llmKey), hasKey: Boolean(cfg.llmKey),
    llmHeaders: cfg.llmHeaders ?? {},
    modelList: cfg.modelList ?? [],
    stateSource: st ? 'llmstate' : 'default',
    botRunning: isBotRunning(),
  };
}

/** 解析面板传来的探测/保存参数：url 补全、key 空沿用当前、headers 未传(null/undefined)沿用当前 */
function resolveForm({ url, key, headers }) {
  syncCfg();
  const chatUrl = normalizeChatUrl(url || cfg.llmUrl);   // 空串/null = 沿用当前端点；映射表在服务端一处生效
  const useKey = key || cfg.llmKey;                      // 空串 = 沿用当前 Key
  const hdrs = headers === undefined || headers === null
    ? { ...(cfg.llmHeaders ?? {}) }
    : (typeof headers === 'object' ? headers : parseHeaders(headers));
  return { chatUrl, useKey, hdrs };
}

// SSRF 闸白名单（10-24 评审）：刻意支持的本地服务——Ollama 默认端口
const LOCAL_URL_HOSTS = ['127.0.0.1:11434', 'localhost:11434'];

/** 归一化面板传来的思考档。**字符串单字 auto/enabled/disabled 也认**——
 *  10-30 评审：radio 发的是字符串、旧代码按对象判断恒走兜底=「保持现状」，
 *  面板上三个档全是摆设。'keep'/空 = 沿用当前生效值；'default' = 不传思考参数。 */
function normalizeThinking(v) {
  if (v === 'keep' || v == null || v === '') return cfg.thinking ?? 'default';
  if (v === 'default') return 'default';
  if (typeof v === 'string' && ['auto', 'enabled', 'disabled'].includes(v)) return { type: v };
  if (v && typeof v === 'object' && typeof v.type === 'string') return v;
  return cfg.thinking ?? 'default';
}

async function route(req, port) {
  const u = new URL(req.url);
  const path = u.pathname;

  if (path === '/' && req.method === 'GET') {
    return new Response(PAGE_HTML.replace('__PANEL_TOKEN__', TOKEN), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  if (!path.startsWith('/api/')) return new Response('not found', { status: 404 });
  needToken(req);   // 所有 /api 都要令牌

  // —— 只读 ——
  if (path === '/api/state' && req.method === 'GET') {
    return json({ ...stateInfo(), panelPort: port });
  }
  if (path === '/api/profiles' && req.method === 'GET') {
    const db = listProfiles();
    return json({
      activeId: db.activeId,
      profiles: db.profiles.map((p) => ({ ...p, llmKey: undefined, llmKeyMasked: maskKey(p.llmKey), hasKey: Boolean(p.llmKey) })),
    });
  }

  // —— 写入类 ——
  if (path === '/api/models' && req.method === 'POST') {
    const b = await bodyJson(req);
    const { chatUrl, useKey, hdrs } = resolveForm(b);
    await assertSafeUrl(chatUrl, LOCAL_URL_HOSTS);   // SSRF 闸：拉列表会对 URL 发请求
    const models = await fetchModels(chatUrl, useKey, hdrs);
    return json({ ok: true, models, modelsUrl: modelsUrlOf(chatUrl) });
  }
  if (path === '/api/probe' && req.method === 'POST') {
    const b = await bodyJson(req);
    const { chatUrl, useKey, hdrs } = resolveForm(b);
    await assertSafeUrl(chatUrl, LOCAL_URL_HOSTS);   // SSRF 闸：四件套对 URL 发请求
    const model = String(b.model ?? '').trim();
    if (!model) return json({ error: '没给模型 ID' }, 400);
    const out = await runProbeSuite(chatUrl, useKey, model, hdrs);
    return json(out);
  }
  if (path === '/api/save' && req.method === 'POST') {
    const b = await bodyJson(req);
    const { chatUrl, useKey, hdrs } = resolveForm(b);
    // ★ SSRF 闸覆盖写盘口（10-30 评审：读口都防了、写口才是 Key 的最终去向）
    await assertSafeUrl(chatUrl, LOCAL_URL_HOSTS);
    const model = String(b.model ?? '').trim();
    if (!model) return json({ error: '没给模型 ID' }, 400);
    const thinking = normalizeThinking(b.thinking);
    let modelName = null;
    if (b.name) {
      // 快速验证一把再入档案（学报过头的 key 只存验证能跑的组合）
      await probeModel(chatUrl, useKey, model, hdrs);
      const p = upsertProfile({ name: b.name, llmUrl: chatUrl, llmKey: useKey, model, thinking, llmHeaders: hdrs, modelList: b.modelList, probe: b.probe });
      modelName = p.name;
    }
    if (b.switch !== false) {
      saveState({ llmUrl: chatUrl, llmKey: useKey, model, thinking, modelList: b.modelList ?? cfg.modelList, llmHeaders: hdrs });
      syncCfg();
    }
    return json({ ok: true, model, thinking, profileName: modelName });
  }
  if (path === '/api/restart' && req.method === 'POST') {
    restartBot();   // 耗时约 6s，失败抛错
    return json({ ok: true });
  }
  if (path === '/api/profiles' && req.method === 'POST') {
    const b = await bodyJson(req);
    const { chatUrl, useKey, hdrs } = resolveForm(b);
    await assertSafeUrl(chatUrl, LOCAL_URL_HOSTS);   // SSRF 闸：档案里的 URL 之后也会被 bot 拿真 Key 请求
    const p = upsertProfile({ id: b.id, name: b.name, llmUrl: chatUrl, llmKey: useKey, model: b.model, thinking: normalizeThinking(b.thinking), llmHeaders: hdrs });
    return json({ ok: true, id: p.id });
  }
  if (path === '/api/profiles' && req.method === 'DELETE') {
    const id = new URL(req.url).searchParams.get('id') ?? '';
    deleteProfile(id);
    return json({ ok: true });
  }
  if (path === '/api/profiles/apply' && req.method === 'POST') {
    const b = await bodyJson(req);
    const p2 = listProfiles().profiles.find((x) => x.id === b.id);
    if (!p2) return json({ error: '没这个档案' }, 404);
    await assertSafeUrl(p2.llmUrl, LOCAL_URL_HOSTS);   // SSRF 闸：不论验不验，enable 都写盘
    if (b.verify) {
      await probeModel(p2.llmUrl, p2.llmKey, p2.model, p2.llmHeaders ?? {});   // 启用前快验一把
    }
    applyProfile(b.id);
    syncCfg();
    return json({ ok: true });
  }

  // ── 功能开关（switches.json；bot 逐条消息现读，保存即生效不用重启）──
  if (path === '/api/switches' && req.method === 'GET') {
    const saved = readJson(SWITCH_PATH) ?? {};
    const vidDflt = cfg.vidgenEnabled !== false;   // 生视频的缺省跟 config 真身（其余键缺省=开）
    return json({
      switches: Object.fromEntries(SWITCHES.map((s) => [s.key, saved[s.key] ?? (s.def === 'config' ? vidDflt : true)])),
      meta: SWITCHES.map((s) => ({ key: s.key, label: s.label })),   // 标签随下发 —— 前端不再自抄第三份清单
      defaults: { vidgenEnabled: vidDflt },
      hint: 'vidgenEnabled 缺省跟 config.mjs 的 vidgenEnabled，其余缺省=开',
    });
  }
  if (path === '/api/switches' && req.method === 'POST') {
    const b = await bodyJson(req);
    const cur = readJson(SWITCH_PATH) ?? {};
    const merged = { ...cur };
    for (const k of SWITCH_KEYS) if (k in b) merged[k] = Boolean(b[k]);
    writeJsonAtomic(SWITCH_PATH, merged);
    console.log(`[panel] 功能开关已保存：${JSON.stringify(Object.fromEntries(SWITCH_KEYS.filter((k) => k in b).map((k) => [k, merged[k]])))}`);
    return json({ ok: true, switches: merged });
  }

  // ── 生图/生视频/语音/搜索 API（mediaapi.json；config.mjs 启动时合并，改完要重启 bot）──
  if (path === '/api/media' && req.method === 'GET') {
    syncCfg();
    const hdrObj = cfg.imggenHeaders && typeof cfg.imggenHeaders === 'object' ? cfg.imggenHeaders : {};
    const exaRaw = String(cfg.exaMcpUrl ?? '');
    const exaMasked = exaRaw.replace(/(exaApiKey=)[^&]+/i, '$1***');
    const grokRaw = String(cfg.grokKey ?? '');
    const hasGrokKey = Boolean(grokRaw && !grokRaw.includes('在这里填'));
    return json({
      imggen: { url: cfg.imggenUrl, editUrl: cfg.imggenEditUrl, editProtocol: cfg.imggenEditProtocol,
                keyMasked: maskKey(cfg.imggenKey), hasKey: Boolean(cfg.imggenKey && !String(cfg.imggenKey).includes('在这里填')),
                model: cfg.imggenModel, size: cfg.imggenSize,
                aspectRatio: cfg.imggenAspectRatio, resolution: cfg.imggenResolution, quality: cfg.imggenQuality,
                complexity: cfg.imggenComplexity || '', moderation: cfg.imggenModeration || '',
                headerKeys: Object.keys(hdrObj) },
      vidgen: { url: cfg.vidgenUrl, keyMasked: maskKey(cfg.vidgenKey), hasKey: Boolean(cfg.vidgenKey && !String(cfg.vidgenKey).includes('在这里填')),
                model: cfg.vidgenModel, maxSeconds: cfg.vidgenMaxSeconds },
      tts: { url: cfg.ttsUrl, keyMasked: maskKey(cfg.ttsKey), hasKey: Boolean(cfg.ttsKey && !String(cfg.ttsKey).includes('在这里填')),
             model: cfg.ttsModel, voice: cfg.ttsVoice, voiceDesign: cfg.ttsVoiceDesign, autoChars: cfg.ttsAutoVoiceChars,
             singUrl: cfg.ttsSingUrl, singKeyMasked: maskKey(cfg.ttsSingKey), hasSingKey: Boolean(cfg.ttsSingKey && !String(cfg.ttsSingKey).includes('在这里填')),
             singModel: cfg.ttsSingModel, singVoice: cfg.ttsSingVoice },
      search: { exaMcpUrlMasked: exaMasked, hasExaKey: /exaApiKey=/i.test(exaRaw),
                hasGrokKey, grokKeyMasked: hasGrokKey ? maskKey(grokRaw) : '未设置' },
      note: 'Key 打码；改完重启 bot 生效',
    });
  }
  if (path === '/api/media' && req.method === 'POST') {
    const b = await bodyJson(req);
    const cur = readJson(MEDIA_PATH) ?? {};
    const merged = { ...cur };
    // key 空串 = 沿用现有；imggenHeaders 保持对象结构不强转字符串；显式传 null 删除可清字段
    for (const k of MEDIA_KEYS) {
      if (!(k in b)) continue;
      if (b[k] === null) { delete merged[k]; continue; }
      if (k === 'imggenHeaders') {
        if (typeof b[k] === 'object' && !Array.isArray(b[k])) {
          if (Object.keys(b[k]).length) merged[k] = b[k];
        } else {
          const s = String(b[k] ?? '').trim();
          if (s) merged[k] = parseHeaders(s);
        }
        continue;
      }
      const v = k === 'vidgenMaxSeconds' ? Math.max(1, Number(b[k]) || 15)
        : k === 'ttsAutoVoiceChars' ? Math.max(1, Number(b[k]) || 50)   // 数字键防字符串落盘（缺省跟 config=50）
        : String(b[k] ?? '').trim();
      if (k.endsWith('Key')) { if (v) merged[k] = v; }
      else if (v !== '') merged[k] = v;
    }
    // ★ SSRF 闸补媒体 URL 键（10-30 评审：bot 重启后会带着这些 Key 请求它们）
    for (const k of MEDIA_URL_KEYS) {
      const v = String(merged[k] ?? '').trim();
      if (v) await assertSafeUrl(v, LOCAL_URL_HOSTS);
    }
    writeJsonAtomic(MEDIA_PATH, merged);
    syncCfg();
    console.log('[panel] 生图/生视频 API 配置已保存（重启 bot 生效）');
    return json({ ok: true, note: '重启 bot 后生效' });
  }
  // 生图/生视频卡的「拉模型列表」：端点掐掉 generations 接 /models；key 空串 = 沿用当前
  if (path === '/api/media-models' && req.method === 'POST') {
    syncCfg();
    const b = await bodyJson(req);
    const side = b.side === 'vidgen' ? 'vidgen' : 'imggen';
    const url = String(b.url ?? '').trim() || (side === 'imggen' ? cfg.imggenUrl : cfg.vidgenUrl);
    const key = String(b.key ?? '') || (side === 'imggen' ? cfg.imggenKey : cfg.vidgenKey);
    const extra = side === 'imggen' && cfg.imggenHeaders && typeof cfg.imggenHeaders === 'object' ? cfg.imggenHeaders : undefined;
    await assertSafeUrl(mediaModelsUrlOf(url), LOCAL_URL_HOSTS);   // SSRF 闸：校验的是真要请求的 /models 地址
    const models = await fetchModels(url, key, extra, mediaModelsUrlOf(url));
    return json({ ok: true, models });
  }
  if (path === '/api/imggen-test' && req.method === 'POST') {
    syncCfg();
    // 真花一张图的钱实测（最小 prompt，生成结果不进群、直接丢弃）
    const buf = await imggen.generateImage('a simple red circle on a white background');
    return json({ ok: true, bytes: buf.length });
  }

  // ── 自定义提示词（prompt.json；config.mjs 启动时合并，改完重启 bot 生效）──
  if (path === '/api/prompt' && req.method === 'GET') {
    syncCfg();
    const saved = readJson(PROMPT_PATH) ?? {};
    return json({
      systemPrompt: cfg.systemPrompt, eatPrompt: cfg.eatPrompt,
      overridden: { systemPrompt: typeof saved.systemPrompt === 'string', eatPrompt: typeof saved.eatPrompt === 'string' },
      limit: PROMPT_LIMIT,
    });
  }
  if (path === '/api/prompt' && req.method === 'POST') {
    const b = await bodyJson(req);
    const cur = readJson(PROMPT_PATH) ?? {};
    const merged = { ...cur };
    for (const k of ['systemPrompt', 'eatPrompt']) {
      if (!(k in b)) continue;
      const v = String(b[k] ?? '');
      if (v.trim() === '') { delete merged[k]; continue; }   // 存空 = 恢复 config 默认
      if (v.length > PROMPT_LIMIT) return json({ error: `${k} 超过 ${PROMPT_LIMIT} 字上限（现在 ${v.length} 字）` }, 400);
      merged[k] = v;
    }
    writeJsonAtomic(PROMPT_PATH, merged);
    syncCfg();
    console.log('[panel] 自定义提示词已保存（重启 bot 生效）');
    return json({ ok: true, note: '重启 bot 后生效', reset: Object.keys(merged).filter((k) => !merged[k]) });
  }
  return json({ error: '未知接口' }, 404);
}

// ── 启动：先探测「5098 占用者是不是本面板」，再挑空口启动 ──
async function isOurPanelOn(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) });
    return (await r.text()).includes('柴郡 API 面板');
  } catch { return false; }
}

let server = null, port = 0;
for (const p of PORTS) {
  if (await isOurPanelOn(p)) {
    console.log(`[panel] 面板已经在 http://127.0.0.1:${p} 跑着，不重复起`);
    if (OPEN_BROWSER) spawn('cmd', ['/c', 'start', '', `http://127.0.0.1:${p}`], { stdio: 'ignore' });
    process.exit(0);
  }
  try {
    server = Bun.serve({ hostname: '127.0.0.1', port: p, fetch: (req) => route(req, p).catch((e) => fail(e, e?.status ?? 500)) });
    port = p;
    break;
  } catch { /* 被别的程序占了，试下一个口 */ }
}
if (!server) {
  console.error('[panel] 5090–5098 全被占了，腾一个口再启动');
  process.exit(1);
}

console.log(`[panel] API 面板已启动：http://127.0.0.1:${port}（仅本机可访问）`);
console.log('[panel] 复检/CLI/面板共用 llmstate.json；CLI 和面板别同时改配置');
if (OPEN_BROWSER) {
  spawn('cmd', ['/c', 'start', '', `http://127.0.0.1:${port}`], { stdio: 'ignore' });
  console.log('[panel] 已请求浏览器打开页面');
}
