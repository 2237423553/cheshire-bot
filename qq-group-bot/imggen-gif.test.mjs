// ═════════════════════════════════════════════════════════════════════
//  imggen GIF 单测（bun imggen-gif.test.mjs）——不联网，只测纯逻辑
//  1. parseGif：真 GIF（draw-done.gif 现役贴纸）/ PNG / 截断字节
//  2. generateGif 参数闸（帧数/时长越界）
// ═════════════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs';
import { parseGif, generateGif } from './imggen.mjs';

let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failed++;
}

// 1) 真 GIF：现役贴纸
const sticker = readFileSync(new URL('./assets/draw-done.gif', import.meta.url));
const info = parseGif(sticker);
check('真 GIF（draw-done.gif）解析出多帧', !!info && info.frames >= 1,
  info ? `${info.frames} 帧 loop=${info.loop}` : 'parseGif=null');

// 2) PNG 不是 GIF
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(20, 1)]);
check('PNG 判非 GIF', parseGif(png) === null);

// 3) 截断的 GIF（半截字节不炸）
check('截断 GIF 不炸且判非', parseGif(sticker.subarray(0, 40)) === null);

// 4) 空buffer / 短buffer
check('空 buffer 判非', parseGif(Buffer.alloc(0)) === null);
check('超短 buffer 判非', parseGif(Buffer.from('GIF89a')) === null);

// 5) generateGif 参数闸
try { await generateGif('test', { frames: 17 }); check('17 帧超官方上限被拒', false); }
catch (e) { check('17 帧超官方上限被拒', /2~16/.test(e.message), e.message); }
try { await generateGif('test', { frames: 100 }); check('帧数越界被拒', false); }
catch (e) { check('帧数越界被拒', /2~16/.test(e.message), e.message); }
try { await generateGif('test', { frameMs: 5000 }); check('帧时长越界被拒', false); }
catch (e) { check('帧时长越界被拒', /20~2000/.test(e.message), e.message); }
try { await generateGif('   '); check('空 prompt 被拒', false); }
catch (e) { check('空 prompt 被拒', /画面描述/.test(e.message), e.message); }

console.log(failed ? `\n${failed} 项失败` : '\n全部通过');
process.exit(failed ? 1 : 0);
