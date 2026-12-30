// ═══════════════════════════════════════════════════════════════════════
//  面板 / 探针 / CLI / 启动脚本 TDD 回归测试（bun regression-panel.test.mjs）
//  纯离线，不改动线上 llmstate.json / mediaapi.json / 进程
// ═══════════════════════════════════════════════════════════════════════
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProbeSuite } from './probe-suite.mjs';
import { MEDIA_OVERRIDE_KEYS } from './config.mjs';

const botDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(botDir, '..');

const apiPanelSrc = fs.readFileSync(path.join(botDir, 'api-panel.mjs'), 'utf8');
const panelPageSrc = fs.readFileSync(path.join(botDir, 'panel-page.mjs'), 'utf8');
const llmStateSrc = fs.readFileSync(path.join(botDir, 'llm-state.mjs'), 'utf8');
const switchSrc = fs.readFileSync(path.join(botDir, 'switch-model.mjs'), 'utf8');
const selfcheckSrc = fs.readFileSync(path.join(botDir, 'selfcheck.mjs'), 'utf8');
const startAllSrc = fs.readFileSync(path.join(rootDir, '_start-all.ps1'), 'utf8');
const bootSrc = fs.readFileSync(path.join(rootDir, '_boot.ps1'), 'utf8');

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

// ── 1. probe-suite.mjs: thinking 硬错不静默吞掉、vision 宽松通过进 warnings、200 裹错留详情 ──
await test('probe-suite: thinking HTTP 500 必须进 out.errors 且 allOk=false', async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, init) => {
      const b = JSON.parse(init.body);
      if (b.thinking) return new Response('Internal Server Error', { status: 500 });
      if (b.tools) return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: 'get_weather', arguments: '{"city":"北京"}' } }] } }] }));
      return new Response(JSON.stringify({ choices: [{ message: { content: '红色' } }] }));
    };
    const out = await runProbeSuite('https://example.com/v1/chat/completions', 'k', 'm');
    assert.equal(out.allOk, false, 'thinking 全 500 时 allOk 必须为 false');
    assert.ok(out.errors.some((e) => e.includes('thinking')), `out.errors 应包含 thinking 错误，实际：${JSON.stringify(out.errors)}`);
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('probe-suite: vision 宽松通过进 out.warnings，basic 200 裹 quota 保留上游原话', async () => {
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, init) => {
      const b = JSON.parse(init.body);
      if (Array.isArray(b.messages?.[0]?.content)) {
        return new Response(JSON.stringify({ choices: [{ message: { content: '蓝色方块' } }] }));
      }
      if (b.tools) return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: 'get_weather', arguments: '{}' } }] } }] }));
      if (!b.thinking) {
        return new Response(JSON.stringify({ error: { code: 'insufficient_quota', message: 'balance is zero' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: '好' } }] }));
    };
    const out = await runProbeSuite('https://example.com/v1/chat/completions', 'k', 'm');
    assert.ok(out.warnings.some((w) => w.includes('视觉')), `宽松视觉通过应进 warnings，实际：${JSON.stringify(out.warnings)}`);
    assert.ok(out.items.basic.detail.includes('balance is zero'), `basic 200 裹错应保留详情，实际：${out.items.basic.detail}`);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ── 2. config.mjs: MEDIA_OVERRIDE_KEYS 补齐 imggenAspectRatio / imggenResolution ──
await test('config.MEDIA_OVERRIDE_KEYS: 包含 imggenAspectRatio 与 imggenResolution', () => {
  assert.ok(MEDIA_OVERRIDE_KEYS.includes('imggenAspectRatio'), '缺 imggenAspectRatio');
  assert.ok(MEDIA_OVERRIDE_KEYS.includes('imggenResolution'), '缺 imggenResolution');
});

// ── 3. api-panel.mjs: SSRF URL 键完整、needToken 防 RangeError、sanitizeErr 脱敏连字符 Key、内存刷新、imggenHeaders 不被 stringify ──
await test('api-panel: MEDIA_URL_KEYS 包含 imggenEditUrl 与 exaMcpUrl', () => {
  const line = apiPanelSrc.match(/const MEDIA_URL_KEYS = \[[^\]]+\]/)?.[0] ?? '';
  assert.match(line, /imggenEditUrl/, `MEDIA_URL_KEYS 缺 imggenEditUrl：${line}`);
  assert.match(line, /exaMcpUrl/, `MEDIA_URL_KEYS 缺 exaMcpUrl：${line}`);
});

await test('api-panel: needToken 遇 36 字符非 ASCII 令牌不抛 RangeError 且 sanitizeErr 脱敏连字符 Key', () => {
  const s1 = apiPanelSrc.slice(apiPanelSrc.indexOf('function sanitizeErr('), apiPanelSrc.indexOf('function json('));
  const sanitizeErr = new Function(`${s1}; return sanitizeErr;`)();
  const cleaned = sanitizeErr(new Error('failed with sk-proj-abc123-xyz999 and sk-or-v1-deadbeef-1234'));
  assert.doesNotMatch(cleaned, /abc123|xyz999|deadbeef|1234/, `连字符 Key 泄露：${cleaned}`);

  const tokBlock = apiPanelSrc.slice(apiPanelSrc.indexOf('function needToken('), apiPanelSrc.indexOf('async function bodyJson('));
  assert.match(tokBlock, /Buffer\.from\(given\)|givenBuf\.length === tokenBuf\.length/, 'needToken 应按 UTF-8 字节长度比对防 timingSafeEqual RangeError');
});

await test('api-panel: POST /api/media 保留对象型 imggenHeaders 且写盘后刷新内存 cfg', () => {
  const mediaPost = apiPanelSrc.slice(apiPanelSrc.indexOf("path === '/api/media' && req.method === 'POST'"), apiPanelSrc.indexOf("path === '/api/media-models'"));
  assert.match(mediaPost, /imggenHeaders/, 'POST /api/media 需专门处理对象/文本型 imggenHeaders，不能强转 "[object Object]"');
  assert.match(apiPanelSrc, /function syncCfg|refreshCfg/, 'api-panel.mjs 写盘后必须刷新内存 cfg');
  const mediaModels = apiPanelSrc.slice(apiPanelSrc.indexOf("path === '/api/media-models'"), apiPanelSrc.indexOf("path === '/api/imggen-test'"));
  assert.match(mediaModels, /imggenHeaders/, 'POST /api/media-models 应透传 imggenHeaders');
});

await test('api-panel: resolveForm 留空/未传 headers 时沿用现有 cfg.llmHeaders', () => {
  const rfBlock = apiPanelSrc.slice(apiPanelSrc.indexOf('function resolveForm('), apiPanelSrc.indexOf('// SSRF 闸白名单'));
  assert.match(rfBlock, /cfg\.llmHeaders/, 'resolveForm 在未传 headers 时应沿用 cfg.llmHeaders');
});

// ── 4. llm-state.mjs: saveState 保留 masterUids 且 writeAtomic 用唯一临时文件 ──
await test('llm-state: saveState 保留既有 masterUids 且 writeAtomic 防并发 .tmp 竞态', () => {
  const saveBlock = llmStateSrc.slice(llmStateSrc.indexOf('export function saveState('), llmStateSrc.indexOf('// ── 配置档案'));
  assert.match(saveBlock, /masterUids/, 'saveState 应保留 llmstate.json 既有的 masterUids');
  const waBlock = llmStateSrc.slice(llmStateSrc.indexOf('function writeAtomic('), llmStateSrc.indexOf('export function writeJsonAtomic('));
  assert.match(waBlock, /process\.pid|random|Date\.now/, 'writeAtomic 临时文件应带唯一后缀防并发 rename 冲突');
});

// ── 5. switch-model.mjs: askKey 恢复 stdin 并解码 Buffer + 非交互保留 thinking ──
await test('switch-model: askKey 调用 stdin.resume() 与 Buffer 转码，非交互保留 thinking', () => {
  const askBlock = switchSrc.slice(switchSrc.indexOf('async function askKey('), switchSrc.indexOf('const args = process.argv.slice(2)'));
  assert.match(askBlock, /process\.stdin\.resume\(\)/, 'askKey 在 rl.pause() 后必须 resume stdin');
  assert.match(askBlock, /toString\(['"]utf8['"]\)|String\(ch\)/, 'askKey 必须将 Buffer chunk 转成字符串');
  const nonIntBlock = switchSrc.slice(switchSrc.indexOf('// ── 非交互'), switchSrc.indexOf('// ── 交互'));
  assert.match(nonIntBlock, /thinking\s*:/, '非交互切换应保留 cfg.thinking');
});

// ── 6. selfcheck.mjs & _start-all.ps1 & _boot.ps1 & .cmd 包装脚本 ──
await test('selfcheck: probeLLM 校验 choices 非空且 SnowLuma 进程匹配限定 ExecutablePath', () => {
  const plBlock = selfcheckSrc.slice(selfcheckSrc.indexOf('async function probeLLM('), selfcheckSrc.indexOf('// ─────────── 功能自检：Exa'));
  assert.match(plBlock, /!j\?\.choices|!Array\.isArray\(j\.choices\)|!out/, 'probeLLM 应拒绝 200 空体/HTML 非法 JSON');
  const procBlock = selfcheckSrc.slice(selfcheckSrc.indexOf('$snow=@('), selfcheckSrc.indexOf('$bot=@('));
  assert.match(procBlock, /ExecutablePath/, 'selfcheck 统计 SnowLuma 进程应限定 ExecutablePath');
});

await test('启动脚本: _start-all.ps1/_boot.ps1 限定 SnowLuma ExecutablePath、非阻塞端口探测、.cmd 优先 tools\\bun.exe', () => {
  assert.match(startAllSrc, /ExecutablePath/, '_start-all.ps1 停止旧进程应校验 ExecutablePath 防误杀无关 node');
  assert.match(startAllSrc, /BeginConnect/, '_start-all.ps1 端口探测应用 BeginConnect + 短超时防卡 23 分钟');
  assert.match(bootSrc, /Stop-Process|Get-CimInstance/, '_boot.ps1 启动前应清理旧实例防双开');
  for (const cmdName of ['切换模型.cmd', '切换面板.cmd', '复检.cmd']) {
    const content = fs.readFileSync(path.join(rootDir, cmdName), 'utf8');
    assert.match(content, /tools\\bun\.exe/i, `${cmdName} 应优先使用工作区 tools\\bun.exe`);
  }
});

// ── 7. 面板 UI 改版（档位 1 · 方案 B 晨光瓷白）与前后端联调契约 ──
await test('panel-page (方案B·档位1): 主题/守卫串/无障碍动画/新字段/内联脚本语法与交互修复', async () => {
  const { PAGE_HTML } = await import('./panel-page.mjs');
  assert.ok(PAGE_HTML.includes('柴郡 API 面板'), '必须保留探活守卫串「柴郡 API 面板」');
  assert.ok(PAGE_HTML.includes('__PANEL_TOKEN__'), '必须保留令牌注入占位符 __PANEL_TOKEN__');
  assert.match(PAGE_HTML, /<html[^>]+data-theme="light"/, '默认必须为方案 B 浅色主题（data-theme="light"）');
  assert.match(PAGE_HTML, /prefers-reduced-motion:\s*reduce/, '必须支持 prefers-reduced-motion 降级');
  assert.match(PAGE_HTML, /position:\s*fixed/, '侧栏必须使用 position:fixed 以使毛玻璃生效');
  assert.match(PAGE_HTML, /backwards/, '入场动画必须用 backwards 避免锁死悬停浮起');
  for (const field of ['imggenEditUrl', 'imggenComplexity', 'imggenModeration', 'imggenHeaders', 'exaMcpUrl', 'grokKey']) {
    assert.ok(PAGE_HTML.includes(field), `新版面板必须接入字段 ${field}`);
  }
  assert.match(PAGE_HTML, /\/api\/switches/, '新版面板启动时必须拉取 /api/switches（内联实时开关）');
  assert.match(PAGE_HTML, /probe:\s*lastProbe|lastProbe/, '保存档案时必须传递探测结果');
  // 校验页面内所有 <script> 块语法合法（无未转义模板串或语法错）
  const scripts = [...PAGE_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 2, '应包含令牌脚本和主交互脚本');
  for (const s of scripts) new Function(s);
});

await test('api-panel: GET /api/media 返回 search(Exa/Grok) 脱敏状态供面板展示', () => {
  const mediaGet = apiPanelSrc.slice(apiPanelSrc.indexOf("path === '/api/media' && req.method === 'GET'"), apiPanelSrc.indexOf("path === '/api/media' && req.method === 'POST'"));
  assert.match(mediaGet, /search\s*:/, 'GET /api/media 应返回 search 状态段');
  assert.match(mediaGet, /exaMcpUrl|hasExaKey/, 'GET /api/media 应返回 Exa 通道状态（脱敏）');
});

const failed = results.filter((r) => !r.ok);
console.log(`\n总计 ${results.length} 项，通过 ${results.length - failed.length} 项，失败 ${failed.length} 项`);
process.exit(failed.length ? 1 : 0);
