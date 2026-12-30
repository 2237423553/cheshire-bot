// ═══════════════════════════════════════════════════════════════════════
//  核心与功能模块 TDD 回归测试（bun regression-core.test.mjs）
//  纯离线：测试真实代码行为，不连 QQ / 不花 API 额度
// ═══════════════════════════════════════════════════════════════════════
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { assertSafeUrl, isPrivateIp, parseHeaders, mediaModelsUrlOf } from './providers.mjs';
import { extractBvLink, resolveBV, summarizeVideo } from './bilibili.mjs';
import { search as exaSearch } from './exa.mjs';
import { generateSong, generateSpeech } from './tts.mjs';
import { generateVideo } from './vidgen.mjs';
import { searchBoth } from './grok.mjs';
import { fetchStats } from './wt.mjs';
import { stripInventedAppearance } from './appearanceGate.mjs';
import { pickThree } from './foods.mjs';
import { cfg } from './config.mjs';

const botSrc = fs.readFileSync(new URL('./bot.mjs', import.meta.url), 'utf8');
const bunExe = process.execPath;

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`✅ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, err: e?.message ?? String(e) });
    console.log(`❌ ${name} — ${e?.message ?? e}`);
  }
}

// ── 1. imggen.mjs: parseGif 截断子块不能死循环 ──
await test('imggen.parseGif: 截断扩展块/帧块立即返回 null（不死循环）', async () => {
  const cases = [
    [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x21, 0xf9, 4, 0, 0], // 截断扩展块
    [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 5, 1, 2], // 截断帧数据
  ];
  for (const bytes of cases) {
    const r = spawnSync(bunExe, [
      '-e',
      `import { parseGif } from './imggen.mjs'; console.log(JSON.stringify(parseGif(Buffer.from(${JSON.stringify(bytes)}))));`,
    ], { cwd: fileURLToPath(new URL('.', import.meta.url)), timeout: 2500, encoding: 'utf8' });
    assert.equal(r.signal, null, `parseGif 疑似死循环超时（signal=${r.signal}）`);
    assert.equal(r.status, 0, `parseGif 异常退出：${r.stderr}`);
    assert.equal(r.stdout.trim(), 'null');
  }
});

// ── 2. providers.mjs: SSRF IPv6 防绕过 + 公网域名不误拦 + parseHeaders + mediaModelsUrlOf ──
await test('providers.assertSafeUrl: 拒绝所有 IPv6 环回/私网/映射内网字面量', async () => {
  for (const u of [
    'http://[::1]:3000/',
    'http://[::ffff:127.0.0.1]:3000/',
    'http://[::]:3000/',
    'http://[fe80::1]/',
    'http://[fc00::1]/',
    'http://[fd12::1]/',
  ]) {
    await assert.rejects(() => assertSafeUrl(u), /内网|本机/, `不应放行 ${u}`);
  }
  assert.equal(isPrivateIp('::ffff:7f00:1'), true);
});

await test('providers.assertSafeUrl: 不误拦 fc/fd 开头的公网域名', async () => {
  const u = await assertSafeUrl('https://fcm.googleapis.com/v1');
  assert.equal(u.hostname, 'fcm.googleapis.com');
});

await test('providers.parseHeaders: 支持 Name=URL 与含分号/逗号的合法值', async () => {
  assert.deepEqual(parseHeaders('HTTP-Referer=https://openrouter.ai'), { 'HTTP-Referer': 'https://openrouter.ai' });
  assert.deepEqual(
    parseHeaders('User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64)\nAccept: application/json, text/plain'),
    { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept': 'application/json, text/plain' },
  );
});

await test('providers.mediaModelsUrlOf: 纯 /v1 基址补 /models', async () => {
  assert.equal(mediaModelsUrlOf('https://api.example.com/v1'), 'https://api.example.com/v1/models');
  assert.equal(mediaModelsUrlOf('https://api.inferera.com/v1/images/generations'), 'https://api.inferera.com/v1/models');
});

// ── 3. bilibili.mjs: 保留 ?p=N、短链跳分P、thinking=default 不透传、非 JSON 500 降档 ──
await test('bilibili: extractBvLink 与 resolveBV 保留分P ?p=N 且短链跟随生效', async () => {
  const extracted = extractBvLink('看看这个 https://www.bilibili.com/video/BV1xx411c7mD/?p=3&vd_source=abc 讲了啥');
  assert.match(extracted ?? '', /BV1xx411c7mD/);
  assert.match(extracted ?? '', /[?&]p=3/);

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ url: 'https://www.bilibili.com/video/BV1xx411c7mD/?p=4&spm_id_from=333' });
    const res = await resolveBV('https://b23.tv/abc123');
    assert.equal(res.bvid, 'BV1xx411c7mD');
    assert.equal(res.page, 4);
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('bilibili.summarizeVideo: thinking=default 时不发送 thinking 字段，且非 JSON 500 触发 360P 降档', async () => {
  const origFetch = globalThis.fetch;
  const origThinking = cfg.thinking;
  const seenQns = [];
  const seenBodies = [];
  try {
    cfg.thinking = 'default';
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.includes('/x/web-interface/view')) {
        return new Response(JSON.stringify({ code: 0, data: { title: '测试片', desc: '', duration: 60, owner: { name: 'UP' }, pages: [{ cid: 101, part: 'P1', duration: 60 }] } }));
      }
      if (u.includes('/x/player/playurl')) {
        const qn = Number(new URL(u).searchParams.get('qn'));
        seenQns.push(qn);
        return new Response(JSON.stringify({ code: 0, data: { quality: qn, durl: [{ url: `https://cdn.example/${qn}.mp4`, size: qn === 64 ? 90 * 1024 * 1024 : 30 * 1024 * 1024 }] } }));
      }
      const body = JSON.parse(init.body);
      seenBodies.push(body);
      if (seenQns[seenQns.length - 1] === 64) {
        return new Response('<html>500 Internal Server Error</html>', { status: 500 });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: '这是一段中文总结内容，介绍测试视频的核心要点与结论。' } }] }));
    };
    const r = await summarizeVideo('BV1xx411c7mD');
    assert.equal('thinking' in seenBodies[0], false, `thinking=default 不应发送 thinking 字段，实际发送了：${JSON.stringify(seenBodies[0].thinking)}`);
    assert.deepEqual(seenQns, [64, 16], `720P 非 JSON 500 后应降档 360P，实际 qn=${JSON.stringify(seenQns)}`);
    assert.equal(r.quality, 16);
  } finally {
    globalThis.fetch = origFetch;
    cfg.thinking = origThinking;
  }
});

// ── 4. exa.mjs: 过期会话 404 自动重握手 + 多 data SSE 正确取结果 ──
await test('exa.search: 会话过期返回 HTTP 404 后自动重握手而非静默返回空串', async () => {
  const origFetch = globalThis.fetch;
  let initCount = 0;
  let callCount = 0;
  try {
    globalThis.fetch = async (_url, init) => {
      const req = JSON.parse(init.body);
      if (req.method === 'initialize') {
        initCount++;
        return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { ok: true } })}\n`, {
          status: 200, headers: { 'mcp-session-id': `sess-${initCount}` },
        });
      }
      if (req.method === 'notifications/initialized') return new Response('', { status: 200 });
      if (req.method === 'tools/call') {
        callCount++;
        if (callCount === 1) {
          return new Response('Session not found', { status: 404 });
        }
        const sse = `event: message\ndata:{"jsonrpc":"2.0","method":"notifications/progress","params":{}}\n\nevent: message\ndata:{"jsonrpc":"2.0","id":${req.id},"result":{"content":[{"type":"text","text":"真实搜索结果"}]}}\n`;
        return new Response(sse, { status: 200 });
      }
      return new Response('', { status: 404 });
    };
    const out = await exaSearch('test query');
    assert.equal(out, '真实搜索结果');
    assert.equal(initCount >= 2, true, `应在 404 后重新 initialize，实际 initCount=${initCount}`);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ── 5. tts.mjs: 唱歌按 ttsSingUrl 分流并使用 ttsSingKey + volcRequest 流超时人话 ──
await test('tts.generateSong: 按 ttsSingUrl 分流并使用 ttsSingKey', async () => {
  const origFetch = globalThis.fetch;
  const saved = { ttsUrl: cfg.ttsUrl, ttsKey: cfg.ttsKey, ttsSingUrl: cfg.ttsSingUrl, ttsSingKey: cfg.ttsSingKey, ttsSingModel: cfg.ttsSingModel };
  let seenUrl = '', seenKey = '';
  try {
    // 场景：说话走豆包，唱歌走 MiMo 独立通道 + 独立 Key
    cfg.ttsUrl = 'https://openspeech.bytedance.com/api/v3/tts/unidirectional';
    cfg.ttsKey = 'volc-speak-key';
    cfg.ttsSingUrl = 'https://api.xiaomimimo.com/v1/chat/completions';
    cfg.ttsSingKey = 'mimo-sing-key-only';
    cfg.ttsSingModel = 'mimo-v2.5-tts';
    globalThis.fetch = async (url, init) => {
      seenUrl = String(url);
      seenKey = init.headers['api-key'] ?? init.headers['X-Api-Key'] ?? '';
      return new Response(JSON.stringify({ choices: [{ message: { audio: { data: Buffer.from('RIFFdemo').toString('base64') } } }] }));
    };
    const buf = await generateSong('小星星一闪一闪亮晶晶');
    assert.equal(seenUrl, 'https://api.xiaomimimo.com/v1/chat/completions');
    assert.equal(seenKey, 'mimo-sing-key-only');
    assert.equal(buf.toString('utf8'), 'RIFFdemo');

    // 场景 2：豆包唱歌用 ttsSingKey 而非 ttsKey
    cfg.ttsSingUrl = 'https://openspeech.bytedance.com/api/v3/tts/create';
    cfg.ttsSingKey = 'volc-sing-key-only';
    cfg.ttsSingModel = 'seed-audio-1.0';
    globalThis.fetch = async (url, init) => {
      seenUrl = String(url);
      seenKey = init.headers['X-Api-Key'] ?? '';
      return new Response(JSON.stringify({ audio: Buffer.from('AUDIO2').toString('base64') }));
    };
    const buf2 = await generateSong('测试豆包唱歌');
    assert.equal(seenUrl, 'https://openspeech.bytedance.com/api/v3/tts/create');
    assert.equal(seenKey, 'volc-sing-key-only');
    assert.equal(buf2.toString('utf8'), 'AUDIO2');
  } finally {
    globalThis.fetch = origFetch;
    Object.assign(cfg, saved);
  }
});

// ── 6. vidgen.mjs: 轮询 200 非 JSON 不炸 + 外部 CDN 不带 Authorization ──
await test('vidgen.generateVideo: 轮询 200 非 JSON 继续轮询，外部 CDN 下载不泄露 vidgenKey', async () => {
  const origFetch = globalThis.fetch;
  const saved = { vidgenUrl: cfg.vidgenUrl, vidgenKey: cfg.vidgenKey };
  let polls = 0;
  let cdnAuthHeader = 'UNSET';
  try {
    cfg.vidgenUrl = 'https://www.sui-xiang.vip/v1/videos/generations';
    cfg.vidgenKey = 'secret-vidgen-key';
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.endsWith('/v1/videos/generations')) {
        return new Response(JSON.stringify({ request_id: 'rid-1' }), { status: 200 });
      }
      if (u.endsWith('/v1/videos/rid-1')) {
        polls++;
        if (polls === 1) return new Response('<html>truncated 200</html>', { status: 200 });
        return new Response(JSON.stringify({ status: 'done', video: { duration: 5, url: 'https://cdn.external.example/v/out.mp4?sig=1' } }), { status: 200 });
      }
      if (u.startsWith('https://cdn.external.example/')) {
        cdnAuthHeader = init?.headers?.Authorization ?? init?.headers?.authorization ?? null;
        return new Response(Buffer.from('FAKE_MP4'), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };
    // 加速轮询：测试代码仍走真实 generateVideo，用 5s 首轮会略慢但可控；验证逻辑直接通过
    const origSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, _ms, ...a) => origSetTimeout(fn, 5, ...a);
    try {
      const buf = await generateVideo('cat running');
      assert.equal(buf.toString('utf8'), 'FAKE_MP4');
      assert.equal(polls, 2);
      assert.equal(cdnAuthHeader, null, `外部 CDN 不应发送 Authorization 头，实际收到：${cdnAuthHeader}`);
    } finally {
      globalThis.setTimeout = origSetTimeout;
    }
  } finally {
    globalThis.fetch = origFetch;
    Object.assign(cfg, saved);
  }
});

// ── 7. wife.mjs: 纯标点/表情输入不能匹配全部 591 角色并覆盖本命老婆 ──
await test('wife.setFate: 纯标点/表情输入不匹配角色、不篡改本命老婆', async () => {
  const wifeSrc = fs.readFileSync(new URL('./wife.mjs', import.meta.url), 'utf8');
  const setFateBlock = wifeSrc.slice(wifeSrc.indexOf('function setFate('), wifeSrc.indexOf('// ③ 没有精确/子串命中'));
  assert.match(setFateBlock, /if\s*\(\s*!q\s*\)/, 'setFate 未在 normalizeName 后拦截空字符串 q');
  assert.doesNotMatch(setFateBlock, /list\.some\(\(c\)\s*=>\s*!isMu\(c\)/, 'setFate μ 过滤仍误查全表 list 而非候选 pick');
});

// ── 8. grok.mjs / wt.mjs / appearanceGate.mjs / foods.mjs ──
await test('grok.searchBoth: 两路都正常返回空数组时返回 [] 而非报错', async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ results: [] }), { status: 200 });
    const res = await searchBoth('xyz-no-result-query');
    assert.deepEqual(res, []);
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('wt.fetchStats: 镜像 1 快 502 不应赢过镜像 2 的 200', async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      if (String(url).startsWith('https://thunderskill.com/')) {
        return new Response('Bad Gateway', { status: 502 });
      }
      await new Promise((r) => setTimeout(r, 30));
      return new Response(JSON.stringify({ stats: { nick: 'TestAce_Unique_1', rank: 'A', last_stat: '2026-12-27', r: { kd: 2.5, winrate: 60, mission: 100, kb: 1.8 } } }), { status: 200 });
    };
    const d = await fetchStats('TestAce_Unique_1');
    assert.equal(d.nick, 'TestAce_Unique_1');
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('appearanceGate: 完整短语检查不被无关单字绕过且不留残余逗号', async () => {
  const r1 = stripInventedAppearance('girl with blue eyes and long hair', 'wearing a long blue dress');
  assert.ok(r1.stripped.length >= 2, `应拦截 blue eyes 和 long hair，实际 stripped=${JSON.stringify(r1.stripped)}`);
  const r2 = stripInventedAppearance('girl, silver hair, blue eyes, long hair, smiling', '画个女孩');
  assert.doesNotMatch(r2.text, /,\s*,/, `不应残留连续逗号：${r2.text}`);
});

await test('foods.pickThree: 单日早中晚三餐不重复', async () => {
  for (let i = 0; i < 1500; i++) {
    const { breakfast, lunch, dinner } = pickThree();
    const names = [breakfast.name, lunch.name, dinner.name];
    assert.equal(new Set(names).size, 3, `第 ${i + 1} 次抽到重复菜品：${names.join(' / ')}`);
  }
});

// ── 9. bot.mjs 核心函数与路由回归（源码提取，不 import bot.mjs） ──
await test('bot.mjs splitMessage: 短句后接超长句保持原始顺序', async () => {
  const start = botSrc.indexOf('function splitMessage(');
  const end = botSrc.indexOf('\n// ──', start);
  const fnSrc = botSrc.slice(start, end > start ? end : botSrc.indexOf('\nfunction ', start + 25));
  const splitMessage = new Function(`${fnSrc}; return splitMessage;`)();
  const chunks = splitMessage('AAA。BBBBBBBBBBCCCCC', 10);
  assert.equal(chunks.join('').replace(/\n+/g, ''), 'AAA。BBBBBBBBBBCCCCC', `顺序被颠倒：${JSON.stringify(chunks)}`);
  assert.ok(chunks[0].startsWith('AAA。'), `第一段应以 AAA。 开头，实际：${JSON.stringify(chunks)}`);
});

await test('bot.mjs isAtMe: OneBot 消息段数组纯文本 @柴郡 命中', async () => {
  const start = botSrc.indexOf('function segments(');
  const end = botSrc.indexOf('function describeMedia(');
  const extractStart = botSrc.indexOf('function extractUserText(');
  const extractEnd = botSrc.indexOf('\nfunction ', extractStart + 25);
  const code = botSrc.slice(extractStart, extractEnd) + '\n' + botSrc.slice(start, end);
  const isAtMe = new Function(`${code}; return isAtMe;`)();
  assert.equal(isAtMe({ message: [{ type: 'text', data: { text: '@柴郡 你好' } }] }, '3830109735', '柴油郡'), true);
  assert.equal(isAtMe({ message: [{ type: 'text', data: { text: '@柴油郡 测试' } }] }, '3830109735', '柴油郡'), true);
  assert.equal(isAtMe({ message: [{ type: 'text', data: { text: '普通聊天' } }] }, '3830109735', '柴油郡'), false);
});

await test('bot.mjs historyForApi: 24MB 预算从新到旧累计（保留最新图、降级旧图）', async () => {
  const start = botSrc.indexOf('function historyForApi(');
  const end = botSrc.indexOf('\n// ─────────── 媒体工具', start);
  const fnSrc = botSrc.slice(start, end);
  const history = new Map();
  const cfgMock = { mediaMemoryWindow: 6, mediaWindowTotalBytes: 100 };
  const makeImgEntry = (label) => ({
    role: 'user',
    text: label,
    content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,' + 'A'.repeat(100) } }], // ~75 bytes
  });
  history.set('group-1', [makeImgEntry('old-img'), { role: 'assistant', text: 'ok', content: 'ok' }, makeImgEntry('new-img')]);
  const historyForApi = new Function('history', 'cfg', `${fnSrc}; return historyForApi;`)(history, cfgMock);
  const out = historyForApi('group-1');
  assert.equal(typeof out[0].content, 'string', '超预算时应先降级旧图');
  assert.equal(Array.isArray(out[2].content), true, '最新图应保留在预算内');
});

await test('bot.mjs compressHistory: 取 callLLM 返回对象的 .content 且合并旧摘要', async () => {
  const start = botSrc.indexOf('async function compressHistory(');
  const end = botSrc.indexOf('\n/**\n * 当前上下文 token 数', start);
  const block = botSrc.slice(start, end);
  const history = new Map([['group-9', [
    { role: 'user', text: 'u1', content: 'u1' },
    { role: 'assistant', text: 'a1', content: 'a1' },
    { role: 'user', text: 'u2', content: 'u2' },
  ]]]);
  const groupSummary = new Map([['group-9', '旧摘要A']]);
  const promptTokens = new Map([['summary-9', 123]]);
  let seenUserMsg = '';
  const callLLM = async (_sid, msgs) => {
    seenUserMsg = msgs[1].content;
    return { role: 'assistant', content: '  新合并摘要B  ' };
  };
  const compressHistory = new Function('history', 'groupSummary', 'promptTokens', 'cfg', 'callLLM', `${block}; return compressHistory;`)(
    history, groupSummary, promptTokens, { keepRecent: 1 }, callLLM,
  );
  const ok = await compressHistory('9');
  assert.equal(ok, true, 'compressHistory 应成功返回 true');
  assert.equal(groupSummary.get('group-9'), '新合并摘要B');
  assert.ok(seenUserMsg.includes('旧摘要A'), '再次压缩应把旧摘要纳入输入');
  assert.equal(promptTokens.has('summary-9'), false, '压缩临时会话 token 计数应被清理');
});

await test('bot.mjs onGroupMessage/routeMatters: 开关 bilibili 与 grokSearch 真正生效', async () => {
  const onGroup = botSrc.slice(botSrc.indexOf('if (!atMe &&'), botSrc.indexOf('if (!atMe &&') + 220);
  assert.match(onGroup, /bvLink\s*&&\s*featureOn\('bilibili'/, 'onGroupMessage 入口闸未校验 bilibili 开关');
  const route = botSrc.slice(botSrc.indexOf('const grokCmd = parseGrokSearchCommand'), botSrc.indexOf('const grokCmd = parseGrokSearchCommand') + 360);
  assert.match(route, /featureOn\('grokSearch'/, 'routeMatters 未校验 grokSearch 开关');
});

await test('bot.mjs parseGrokSearchCommand / parseWtCommand / cleanToolArtifacts', async () => {
  const wtStart = botSrc.indexOf('function parseWtCommand(');
  const grokEnd = botSrc.indexOf('\n// ──', botSrc.indexOf('function parseGrokSearchCommand('));
  const parsers = new Function(`${botSrc.slice(wtStart, grokEnd)}; return { parseWtCommand, parseGrokSearchCommand };`)();
  assert.equal(parsers.parseWtCommand('#战绩'), '', '无参 #战绩 应返回空串以触发用法帮助');
  assert.equal(parsers.parseWtCommand('#战绩 PhlyDaily'), 'PhlyDaily');
  assert.deepEqual(parsers.parseGrokSearchCommand('#X搜索 OpenAI'), { kind: 'x', q: 'OpenAI' });

  const cleanStart = botSrc.indexOf('const TOOL_TYPE_RE');
  const cleanEnd = botSrc.indexOf('function stripFakeDrawMark(', cleanStart);
  const cleanToolArtifacts = new Function(`${botSrc.slice(cleanStart, cleanEnd)}; return cleanToolArtifacts;`)();
  const kept = cleanToolArtifacts('检查 `devtools` 和 `<div>` 标签以及 `{a: 1}`');
  assert.ok(kept.includes('`devtools`'), `误删合法行内代码 devtools：${kept}`);
  assert.ok(kept.includes('`<div>`'), `误删合法行内代码 <div>：${kept}`);
});

await test('bot.mjs 关键边界：fileURLToPath、ffmpeg -frames:v 1、台账按 mtime 排序、私聊不查群历史、handleBilibili 清整条URL与传分P', async () => {
  const toDataBlock = botSrc.slice(botSrc.indexOf('async function toDataUrl('), botSrc.indexOf('async function mediaToParts('));
  assert.match(toDataBlock, /fileURLToPath/, 'toDataUrl 应使用 fileURLToPath 处理 file:// URL');
  const normBlock = botSrc.slice(botSrc.indexOf('async function normalizeReferenceImage('), botSrc.indexOf('async function handleAtMe('));
  assert.match(normBlock, /-frames:v/, 'normalizeReferenceImage 必须带 -frames:v 1 兼容 MPO/动图');
  const seedBlock = botSrc.slice(botSrc.indexOf('// 启动播种'), botSrc.indexOf('// 启动播种') + 700);
  assert.match(seedBlock, /mtimeMs/, '启动播种应按 mtimeMs 排序防字母序挤出 draw-*');
  const buildBlock = botSrc.slice(botSrc.indexOf('async function buildContent('), botSrc.indexOf('async function buildContent(') + 1600);
  assert.match(buildBlock, /event\.group_id\s*&&\s*await fetchRecentMedia|if\s*\([^)]*event\.group_id[^)]*\)[\s\S]{0,120}fetchRecentMedia/, 'buildContent 仅在群聊（有 group_id）时回溯群历史');
  const biliBlock = botSrc.slice(botSrc.indexOf('async function handleBilibili('), botSrc.indexOf('async function handleBilibili(') + 1200);
  assert.match(biliBlock, /bilibili\\\.com\\\/video/, 'handleBilibili 应剥离整条 B站 URL（含参数）防残留污染 question');
});

await test('bot.mjs fetchRecentMedia: 超出时间窗口的旧视频不再回溯捞取', async () => {
  const start = botSrc.indexOf('async function fetchRecentMedia(');
  const end = botSrc.indexOf('\n// ─────────── 组装 content', start);
  const fnSrc = botSrc.slice(start, end);
  const nowSec = 1_800_000_000;
  const makeHttp = (msgTime) => ({
    raw: async () => ({
      messages: [
        { user_id: 2237423553, time: msgTime, message: [{ type: 'video', data: { file: 'old.mp4' } }] },
      ],
    }),
  });
  const makeFn = (httpMock) => new Function('http', 'LOOKBACK_COUNT', 'VIDEO_LOOKBACK_SEC', `${fnSrc}; return fetchRecentMedia;`)(
    httpMock, 30, 180,
  );
  const stale = await makeFn(makeHttp(nowSec - 1833))(1021592967, 2237423553, nowSec);
  assert.deepEqual(stale, [], '30 分钟前的旧视频不应被回溯捞取');
  const fresh = await makeFn(makeHttp(nowSec - 60))(1021592967, 2237423553, nowSec);
  assert.equal(fresh.length, 1, '1 分钟内刚发的视频应正常回溯');
  const missingTime = await makeFn(makeHttp(undefined))(1021592967, 2237423553, nowSec);
  assert.deepEqual(missingTime, [], '缺少时间戳的历史视频不应被盲捞');
});

await test('bot.mjs stripHallucinatedTurn: 截断模型伪造的 (发言人：/(发来： 用户轮次标签', async () => {
  const start = botSrc.indexOf('const FAKE_TURN_RE');
  assert.ok(start > -1, '缺少 FAKE_TURN_RE / stripHallucinatedTurn');
  const end = botSrc.indexOf('\n/** 群内报错的人话滤镜', start);
  const fnSrc = botSrc.slice(start, end);
  const stripHallucinatedTurn = new Function(`${fnSrc}; return stripHallucinatedTurn;`)();
  const leaked = '回答前半段喵！\n\n(发言人：老实作艾很枯燥吧(QQ:2237423553)【主人】)(发来：视频，来自刚才的消息)伪造内容\n\n后半段';
  const r1 = stripHallucinatedTurn(leaked);
  assert.equal(r1.stripped, true);
  assert.equal(r1.text, '回答前半段喵！');
  const r2 = stripHallucinatedTurn('（发来：图片）瞎编');
  assert.equal(r2.stripped, true);
  assert.equal(r2.text, '');
  const r3 = stripHallucinatedTurn('正常回复：主人问的问题好深奥喵！');
  assert.equal(r3.stripped, false);
  assert.equal(r3.text, '正常回复：主人问的问题好深奥喵！');
  assert.match(botSrc, /hasVideo\s*&&\s*!content\.fromHistory\s*\?\s*VIDEO_DESC_HINT/, '历史回溯视频不应强制附带 VIDEO_DESC_HINT');
  assert.match(botSrc, /fromHistory[\s\S]{0,160}绝不主动提及/, '历史回溯视频提示应明确要求不主动提及');
});

const failed = results.filter((r) => !r.ok);
console.log(`\n总计 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`);
process.exit(failed.length ? 1 : 0);
