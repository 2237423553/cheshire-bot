import assert from 'node:assert/strict';
import { classifyMediaIntent, parseMediaIntent, MEDIA_INTENT_SYSTEM } from './media-intent.mjs';
import { ImageEditRouter } from './image-edit.mjs';

for (const action of ['none', 'edit', 'draw', 'gif', 'video', 'voice', 'song', 'random_image']) {
  assert.deepEqual(parseMediaIntent(JSON.stringify({ action })), { action });
}
assert.deepEqual(parseMediaIntent('```json\n{"action":"none"}\n```'), { action: 'none' });
for (const invalid of ['{', '{"action":none}', '{}', 'null', '{"action":"delete"}', '解释 {"action":"draw"}']) {
  assert.equal(parseMediaIntent(invalid), null);
}

const quote = '咏鹅 · 骆宾王\n鹅，鹅，鹅，曲项向天歌。白毛浮绿水，红掌拨清波。';
const context = JSON.stringify({ currentMessage: '改成咏柴', quotedMessage: quote, quotedImages: 0 });
let attempts = 0;
assert.deepEqual(await classifyMediaIntent(context, async messages => {
  attempts++;
  assert.equal(messages[0].content, MEDIA_INTENT_SYSTEM);
  assert.equal(messages[1].content, context);
  return { content: attempts === 1 ? '{"action":none}' : '{"action":"none"}' };
}), { action: 'none' });
assert.equal(attempts, 2);
attempts = 0;
await assert.rejects(classifyMediaIntent(context, async () => {
  attempts++;
  return { content: '{' };
}), /意图识别暂时失败/);
assert.equal(attempts, 2);
await assert.rejects(classifyMediaIntent(context, async () => { throw new Error('offline'); }), /offline/);

const router = new ImageEditRouter();
let drawn = 0, edited = 0;
const run = (message, action, extra = {}) => router.run({
  event: { user_id: 'test', message }, scope: 'test', enabled: true,
  loadReply: async () => ({ message: [{ type: 'text', data: { text: quote } }] }),
  loadImage: async () => Buffer.from('reference'),
  edit: async () => { edited++; return Buffer.from('output'); },
  send: async () => {},
  draw: async () => { drawn++; },
  judge: async raw => {
    const value = JSON.parse(raw);
    assert.equal(value.currentMessage, message.filter(s => s.type === 'text').map(s => s.data.text).join(''));
    return action;
  },
  ...extra,
});
const quoted = [{ type: 'reply', data: { id: 'poem' } }, { type: 'text', data: { text: '改成咏柴' } }];
assert.equal(await run(quoted, 'none'), false);
await assert.rejects(run(quoted, null), /无效结果/);
await assert.rejects(run(quoted, 'edit'), /没有可用图片/);
await assert.rejects(run(quoted, 'none', { judge: async () => { throw new Error('offline'); } }), /offline/);
assert.equal(drawn, 0);
assert.equal(edited, 0);

// 无引用的自然语言诉求也经过模型，不要求匹配特定句式。
assert.equal(await run([{ type: 'text', data: { text: '想看看雨夜港口的样子，请用水彩呈现' } }], 'draw'), true);
assert.equal(drawn, 1);
let animated;
await run(quoted, 'gif', { draw: async value => { animated = value.animated; assert.match(value.prompt, /咏鹅/); } });
assert.equal(animated, true);
for (const action of ['video', 'voice', 'song', 'random_image']) {
  assert.equal(await run(quoted, action), false);
}

// 引用尾部的语义和图片数量要完整抵达判定器。
const longQuote = quote.repeat(50) + '\n请解释这段诗，不要生成图片';
await run(quoted, 'none', {
  recentText: 'assistant: 上一轮讨论了这首诗',
  loadReply: async () => ({ message: [{ type: 'text', data: { text: longQuote } }] }),
  judge: async raw => {
    const value = JSON.parse(raw);
    assert.equal(value.quotedMessage, longQuote);
    assert.equal(value.quotedImages, 0);
    assert.match(value.recentConversation, /上一轮/);
    return 'none';
  },
});
await assert.rejects(run(quoted, 'draw', { enabled: false }), /暂停营业/);
let judged = false;
await assert.rejects(run(quoted, 'draw', {
  loadReply: async () => { throw new Error('quote-offline'); },
  judge: async () => { judged = true; return 'draw'; },
}), /quote-offline/);
assert.equal(judged, false);
// 通过真实函数体验证聊天工具循环与完整引用输入，避免只验证前置分类器。
const source = await Bun.file(new URL('./bot.mjs', import.meta.url)).text();
const askSource = source.slice(source.indexOf('async function askLLM('), source.indexOf('// ─────────── 上下文自动压缩'));
let chatRounds = 0, toolExecutions = 0;
const ask = new Function('callLLM', 'cfg', 'buildSystem', 'historyForApi', 'CANNED_REFUSAL_RE',
  'contentToText', 'TOOL_TYPE_RE', 'cleanToolArtifacts', 'stripFakeDrawMark', 'stripHallucinatedTurn', 'runTool',
  `${askSource}; return askLLM;`)(
  async (sid, messages, useTools, opts) => {
    assert.equal(opts.allowImage, false);
    if (++chatRounds === 1) return { content: '', tool_calls: [{ id: 'bad-image-call', function: { name: 'generate_image', arguments: '{}' } }] };
    assert.match(messages.at(-1).content, /不能启动图片生成/);
    return { content: '柴，柴，柴，伸爪捞小鱼。' };
  },
  { maxToolRounds: 3 }, () => '', () => [], /never-match/, String, /never-match/,
  value => value, value => value, value => ({ text: value, stripped: false }), async () => { toolExecutions++; },
);
assert.match(await ask('group-test', '改成咏柴'), /伸爪捞小鱼/);
assert.equal(toolExecutions, 0);

const buildSource = source.slice(source.indexOf('async function buildContent('), source.indexOf('// ─────────── 网络工具'));
const build = new Function('segments', 'expandReplySegs', 'fetchRecentMedia', 'mediaToParts', 'displayName', 'isMasterUid', 'loadQuotedMessage',
  `${buildSource}; return buildContent;`)(
  e => e.message,
  async () => [{ type: 'text', data: { text: longQuote } }],
  async () => [], async () => ({ parts: [], errors: [] }), () => '测试用户', () => false, async () => ({}),
);
const content = await build({ user_id: 'test', message: quoted });
assert.ok(content.parts.at(-1).text.includes(longQuote));
// 同一轮分类与回答复用引用快照，第二次读取不会再受网络抖动影响。
const handleStart = source.indexOf('async function handleAtMe(');
const contentStart = source.indexOf('  const content = await buildContent(event, loadReply);', handleStart);
const handlePrefix = source.slice(handleStart, contentStart) + 'return await buildContent(event, loadReply);\n}';
let quoteLoads = 0;
const handle = new Function('imageEdits', 'featureOn', 'history', 'loadQuotedMessage', 'classifyMediaIntent',
  'callLLM', 'promptTokens', 'buildContent', 'humanizeError', 'text',
  `${handlePrefix}; return handleAtMe;`)(
  new ImageEditRouter(), () => true, new Map(),
  async () => {
    if (++quoteLoads > 1) throw new Error('second-read-offline');
    return { message: [{ type: 'text', data: { text: quote } }] };
  },
  async () => ({ action: 'none' }), async () => ({}), new Map(),
  async (event, loadReply) => {
    const cached = await loadReply('poem');
    assert.equal((await loadReply('poem')), cached);
    return cached.message[0].data.text;
  },
  e => e.message, value => value,
);
assert.equal(await handle({ user_id: 'test', message: quoted }, { reply: () => assert.fail('unexpected reply') }, 'test', '改成咏柴', true, null), quote);
assert.equal(quoteLoads, 1);
console.log('media-intent offline tests passed');
