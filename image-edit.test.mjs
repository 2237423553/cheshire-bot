import assert from 'node:assert/strict';
import { ImageEditRouter, originalEditText } from './image-edit.mjs';
import { editImage } from './imggen.mjs';

const image = Buffer.from([137,80,78,71,13,10,26,10,1]);
const router = new ImageEditRouter();
const text = `改成中文舰名
不要改变黑发
名字：霞之丘诗羽
${'细节'.repeat(800)}`;
const event = (user, message, group = 10) => ({ user_id: user, group_id: group, message });
const calls = [];
const run = (e, extra = {}) => router.run({
  event: e, scope: e.group_id ?? `pv${e.user_id}`, enabled: true,
  loadReply: async id => extra.reply,
  loadImage: async () => image,
  edit: async (prompt, ref) => { calls.push({ prompt, ref }); return image; },
  send: async () => {},
  judge: async () => "edit",
  ...extra,
});

assert.equal(originalEditText(event('u', [{type:'at',data:{qq:'bot'}},{type:'text',data:{text:'  中文\n不要翻译  '}}])), '  中文\n不要翻译  ');
assert.equal(await run(event('u', [{type:'text',data:{text}} ,{type:'image'}])), true);
assert.equal(calls[0].prompt, text);
assert.deepEqual(calls[0].ref, [image]);   // 多图升级后统一传数组
await assert.rejects(run(event('other', [{type:'text',data:{text:'改成夜景'}}])), /缺少可用参考图片/);
await assert.rejects(run(event('u', [{type:'text',data:{text:'改成夜景'}}], 11)), /缺少可用参考图片/);
await assert.rejects(run(event('new', [{type:'text',data:{text:'改图，画成雨天'}}])), /缺少可用参考图片/);
// 多图支持（2026-11-23 指挥官指示升级）：两张参考图全收
assert.equal(await run(event('u', [{type:'text',data:{text:'改图'}},{type:'image'},{type:'image'}])), true);
assert.equal(calls.at(-1).ref.length, 2);
const quoted = await run(event('u', [{type:'text',data:{text:'改图换背景'}},{type:'reply',data:{id:'q'}}]), { reply:{group_id:10,message:[{type:'image'}]} });
assert.equal(quoted, true);
await assert.rejects(run(event('u', [{type:'text',data:{text:'改图'}},{type:'reply',data:{id:'q'}}]), { reply:{group_id:11,message:[{type:'image'}]} }), /不属于当前会话/);
// 私聊放开归属校验（2026-11-23 误杀实锤）：pv 里引用带 group_id 的消息也放行
assert.equal(await run(event('pv1', [{type:'text',data:{text:'改图'}},{type:'reply',data:{id:'q'}}], null), { reply:{group_id:5,message:[{type:'image'}]} }), true);
const previous = await run(event('u', [{type:'text',data:{text:'改图加上月亮'}}]));
assert.equal(previous, true);
const beforeFailure = router.previous(10, 'u').toString('hex');
await assert.rejects(router.run({event:event('u',[{type:'text',data:{text:'改图'}}]),scope:10,enabled:true,judge:async()=>"edit",edit:async()=>{throw Error('offline')},send:async()=>{}}), /offline/);
assert.equal(router.previous(10,'u').toString('hex'), beforeFailure);
let fetchCalled = false;
const config = {imggenEditUrl:'https://local.invalid/edit', imggenEditProtocol:'openai-multipart',imggenModel:'model',imggenKey:'test'};
await editImage(text,image,{config,fetchImpl:async (url,init)=>{fetchCalled=true; const form=init.body; assert.equal(form.get('prompt'),text); assert.equal(form.get('model'),'model'); assert.equal(form.get('image').type,'image/png'); return {ok:true,json:async()=>({data:[{b64_json:image.toString('base64')}]})};}});
assert.equal(fetchCalled,true);
await assert.rejects(editImage('x',image,{config:{...config,imggenEditUrl:''},fetchImpl:()=>{throw Error('must not call')}}), /不会转文生图/);
// 多图 429 重试回归（11-25 实锤：重试路径把 images 误传成 undefined，一重试就炸）
let tries = 0;
await editImage(text, [image, image], {
  config,
  fetchImpl: async (url, init) => {
    tries++;
    if (tries === 1) return { ok: false, status: 429, headers: new Map([['retry-after', '0.05']]), json: async () => ({}) };
    assert.equal(init.body.getAll('image[]').length, 2);   // 重试那把也必须两张全在
    return { ok: true, json: async () => ({ data: [{ b64_json: image.toString('base64') }] }) };
  },
});
assert.equal(tries, 2);
// 网络抖动重试回归（2026-12-03 实锤：2.1MB 大图上传中「socket connection was
// closed unexpectedly」一击即溃）——第一把 fetch 抛网络错、第二把成功；重试那把
// 参考图也必须全在（11-25 重试变量名手滑教训）。
let netTries = 0;
await editImage(text, [image, image], {
  config,
  fetchImpl: async (url, init) => {
    netTries++;
    if (netTries === 1) throw Object.assign(new Error('The socket connection was closed unexpectedly.'), { name: 'ConnectionClosed' });
    assert.equal(init.body.getAll('image[]').length, 2);   // 重试那把两张图也必须全在
    return { ok: true, json: async () => ({ data: [{ b64_json: image.toString('base64') }] }) };
  },
});
assert.equal(netTries, 2);
// 三把全掐 → 认命但报人话，不漏 Bun 英文底层报错
await assert.rejects(editImage(text, image, {
  config,
  fetchImpl: async () => { throw new Error('The socket connection was closed unexpectedly.'); },
}), /网络抖动.*过几分钟/);
const judgeCalls = [];
const judgeRun = (e, verdict) => router.run({
  event: e, scope: e.group_id ?? `pv${e.user_id}`, enabled: true,
  loadReply: async () => undefined, loadImage: async () => image,
  edit: async (prompt, ref) => { judgeCalls.push({ prompt, ref }); return image; },
  send: async () => {},
  judge: async () => verdict,
});
// 模型判 none 时放行正常对话。
assert.equal(await judgeRun(event('u', [{type:'text',data:{text:'改图换成夜景'}},{type:'image'}]), "none"), false);
assert.equal(judgeCalls.length, 0);
// 模型判 edit 时，原文直达编辑引擎。
assert.equal(await judgeRun(event('u2', [{type:'text',data:{text:'把这张做成表情包风格'}},{type:'image'}]), "edit"), true);
assert.equal(judgeCalls.length, 1);
assert.equal(judgeCalls[0].prompt, '把这张做成表情包风格');
// 分类失败不能启动图片功能。
await assert.rejects(judgeRun(event("u3", [{type:"text",data:{text:"改成咏柴"}},{type:"image"}]), null), /无效结果/);
await assert.rejects(judgeRun(event("u4", [{type:"text",data:{text:"改图加上月亮"}},{type:"image"}]), undefined), /无效结果/);
assert.equal(judgeCalls.length, 1);
// ── 12-08 指挥官指令回归：所有引用一律模型判意；引用纯文字不再硬报「没有可用图片」──
const drawCalls = [];
const drawRun = (e, verdict, extra = {}) => router.run({
  event: e, scope: e.group_id ?? `pv${e.user_id}`, enabled: true,
  loadReply: async id => extra.reply, loadImage: async () => image,
  edit: async () => { throw new Error('must-not-edit'); },
  send: async () => {},
  draw: async (m) => { drawCalls.push(m); },
  judge: async () => verdict,
  ...extra,
});
const quoteTextReply = { group_id: 10, message: [{ type: 'text', data: { text: '主人的文字素材' } }] };
// 判官判 draw → 文生图接管，素材=当前话+引用文字
await drawRun(event('u6', [{ type: 'text', data: { text: '根据这个生成一个平胸社畜女回忆时的样子' } }, { type: 'reply', data: { id: 'q' } }]), 'draw', { reply: quoteTextReply });
assert.equal(drawCalls.length, 1);
assert.match(drawCalls[0].prompt, /根据这个生成/);
assert.match(drawCalls[0].prompt, /主人的文字素材/);
// edit 缺少引用图只报缺图，不转文生图。
await assert.rejects(drawRun(event("u7", [{type:"text",data:{text:"改成咏柴"}},{type:"reply",data:{id:"q"}}]), "edit", {reply: quoteTextReply}), /没有可用图片/);
await assert.rejects(drawRun(event("u8", [{type:"text",data:{text:"改成咏柴"}},{type:"reply",data:{id:"q"}}]), null, {reply: quoteTextReply}), /无效结果/);
assert.equal(drawCalls.length, 1);
// 判官判 none → 放行正常对话，不烧钱
assert.equal(await drawRun(event('u9', [{ type: 'text', data: { text: '根据这个生成一个X了吗' } }, { type: 'image' }]), 'none'), false);
// 引用纯文字 + 判官 draw + 跨群引用 → 归属校验不适用于纯文字（无图可拿），正常文生图
await drawRun(event('u10', [{ type: 'text', data: { text: '根据这个画一张' } }, { type: 'reply', data: { id: 'q' } }]), 'draw', { reply: { group_id: 11, message: [{ type: 'text', data: { text: '他群素材' } }] } });
assert.equal(drawCalls.length, 2);
assert.match(drawCalls[1].prompt, /他群素材/);
console.log('image-edit offline tests passed');
