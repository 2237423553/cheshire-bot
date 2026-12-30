<p align="center">
  <img src="docs/images/banner.svg" alt="Cheshire Bot — All-in-One QQ AI Agent" width="100%" />
</p>

<h1 align="center">Cheshire Bot · 柴郡 QQ 群机器人</h1>

<p align="center">
  <b>A zero-bloat, multimodal QQ group AI agent on Bun + OneBot v11</b><br/>
  一只住在 QQ 群里的全模态柴郡猫：免 @ 看完 B 站视频并中文总结、八分类模型判意、原话直达改图与循环 GIF、语音唱歌、Web+X 实时搜索、可视化配置面板。
</p>

<p align="center">
  <a href="https://github.com/2237423553/cheshire-bot/actions/workflows/ci.yml"><img src="https://github.com/2237423553/cheshire-bot/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/2237423553/cheshire-bot/stargazers"><img src="https://img.shields.io/github/stars/2237423553/cheshire-bot?style=flat&color=38bdf8" alt="GitHub Stars" /></a>
  <a href="https://github.com/2237423553/cheshire-bot/commits/main"><img src="https://img.shields.io/github/last-commit/2237423553/cheshire-bot?color=818cf8" alt="Last Commit" /></a>
  <img src="https://img.shields.io/badge/runtime-Bun-f472b6" alt="Bun" />
  <img src="https://img.shields.io/badge/protocol-OneBot%20v11-34d399" alt="OneBot v11" />
  <img src="https://img.shields.io/badge/tests-35%20offline%20assertions-059669" alt="35 offline assertions" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT%20(bot%20code)-blue" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="#-english">🇬🇧 English</a> ·
  <a href="#-中文文档">🇨🇳 中文文档</a> ·
  <a href="#demo">🎬 Demo Triggers</a> ·
  <a href="#why">⚡ Why Cheshire Bot?</a> ·
  <a href="docs/更新公告.md">📋 Changelog</a> ·
  <a href="CONTRIBUTING.md">🤝 Contributing</a>
</p>

> [!NOTE]
> No API keys or third-party SnowLuma binaries are included in this repo. Bring your own OpenAI-compatible LLM endpoint + SnowLuma bridge and run everything locally.

<a id="why"></a>
## ⚡ Why Cheshire Bot? / 为什么选柴郡机器人？

| Highlight | Cheshire Bot | Typical Keyword / Plugin Bots |
|---|---|---|
| **Runtime** | Single Bun process, zero heavy framework layer | Heavy multi-plugin runtime + dependency sprawl |
| **Intent routing** | **8-class model router** (`media-intent.mjs`); text edits stay text, tool stripped & hard-blocked | Regex keywords misfire (e.g. `"改成咏柴"` draws a picture) |
| **Image editing & GIF** | Verbatim prompt to `/v1/images/edits`, FFmpeg JPEG normalization (`-frames:v 1`), byte-verified looping GIF (2–16 frames) | Translator rewrites user prompts; static images passed off as GIF |
| **Bilibili watching** | Auto-detects `b23.tv` / `bili2233.cn` / `?p=N` (**no @**), adaptive `720P → 360P` on upstream 500 timeout | Only reads title/description, breaks on >50 s fetch limits |
| **Control panel** | Built-in **Morning Porcelain** Web UI (`切换面板.cmd`, 5 sections, inline live switches, 4-point LLM probe, `Ctrl+K`) | Hand-editing JSON/YAML + restarting for every toggle |
| **Safety & honesty** | IPv4/IPv6 SSRF gate, QQ-UID master guard, upstream raw-quote error messages, 35 offline TDD assertions | Silent failures, swallowed errors, spoofable nickname checks |

<a id="demo"></a>
## 🎬 Real Chat Triggers / 实操示例

| You send in QQ / 群里发送 | What happens / 效果 |
|---|---|
| `https://bili2233.cn/xxxxxx` *(no @ needed)* | Watches the video (720P→360P fallback) and replies with a Chinese summary; follow-up `@` questions remember it |
| `@bot #搜索 OpenAI 最新动态` | Parallel Grok **Web + X (Twitter)** search merged with source tags (`·网` / `·X`) |
| `@bot 改图：把背景换成赛博朋克雨夜` *(quote/attach image)* | Verbatim edit via `/v1/images/edits` with FFmpeg normalization; archived to `generated/` |
| `@bot 画一只猫摇尾巴的 GIF 动图` | Byte-verified looping GIF (2–16 frames), rejects static fakes |
| `@bot 语音：晚安指挥官` / `唱歌 小星星` | Doubao 2.0 / MiMo voicedesign TTS & independent singing channel |
| `@bot 今日老婆` / `签到` / `#吃什么` / `#战绩 <name>` | Zero-LLM ship-girl lottery (591 chars), 368-dish random draw, War Thunder stats |
| `柴郡柴郡` *(no @ needed)* | Instant scripted beacon reply + sticker (0 tokens, proves she's alive) |

---

# 🇬🇧 English

A Cheshire cat living in your QQ group. @-mention her to chat — she remembers the group's ongoing conversation. Paste a Bilibili link and she watches the video herself, then tells you what it's about (@ not required). She can draw, speak with a real synthesized voice, and sing. Everything runs on your own machine, and every AI service she talks to is a plug you swap on a local settings page.

## What she can do

- 💬 **Chat** — @ her with text, a picture, or a short video; she answers in character, keeps the thread, and even accepts hand-typed `@柴郡 …` without the real AT segment
- 💌 **Private chat** — DM her directly and she answers with the full skill set; only whitelisted QQ accounts get replies (everyone else is silently ignored)
- 📺 **Watch a Bilibili video for you** — paste a `b23.tv` / `bili2233.cn` link (or full URL with `?p=N`) anywhere and she pulls the stream, actually watches it, and replies with a full Chinese summary (auto-downgrades `720P → 360P` if the upstream hits its ~50 s fetch limit); you can ask about that video afterwards and she remembers it. There's also a command-line tool (`bilibili-summarize.mjs`) that uses the exact same engine
- 🔎 **Search the web** via Exa MCP (supports keyed `exaMcpUrl` with automatic session re-handshake on HTTP 404) when a question isn't something she'd know
- ⚡ **Real-time search via Grok** — @ her with `#搜索 <topic>` and she queries web pages **and** X (Twitter) in parallel, merged into one answer with per-item source tags; `#搜推 <topic>` digs X only. Behind a panel switch with a daily cap — for "what just happened" questions, not knowledge-base ones
- 🎙 **Speak** — short replies come out as synthesized voice with the text copy right after; the voice itself is described in one natural-language sentence ("girl's voice, a bit haughty, purrs when pleased") and you can rewrite it anytime. Say `语音：…` or `念出来…` and she reads something out loud specifically — no length cap on that
- 🎵 **Sing** — ask with `唱歌 xxx`, she writes the lyrics and performs them; singing uses its own separate service, so talking and singing can sound differently
- 🐾 **Random Cheshire meme** — `随机柴郡图` pulls a random meme from a GitHub-hosted collection, no repeats in a run
- 🖼 **Draw** — `画一张××`; within 10 minutes, `改一下` or `性别错了` gets a revision of the same picture. Ask for 动图/GIF/动画 and she generates an **animated GIF** (loop, **2–16 frames**, verified frame-by-frame — static fakes are rejected, honestly reported). Moderation blocks or quota exhaustion are reported honestly instead of silently failing, and every error reply quotes the upstream's original message
- 🎨 **Edit a real picture (image-to-image)** — quote or attach a picture and say `改图：…` / `把图片中的人物换成××` / `再生成一个第三人称视角的`; media routing is handled by a **unified 8-class model intent router** (`media-intent.mjs`: `none` / `edit` / `draw` / `gif` / `video` / `voice` / `song` / `random_image`, no keyword fallback — text-rewrite requests stay `none` with `generate_image` stripped). Edit requests go straight to `/v1/images/edits` with **your words passed verbatim**; non-PNG reference images are normalized to baseline JPEG via FFmpeg (`-frames:v 1` for MPO/multi-frame compatibility). Every generated picture is archived to `generated/` and indexed by md5 (newest 200 by `mtime`)
- 💍 **Daily wife / check-in** — `签到` / `今日老婆` / `今日老婆2` / `本命老婆 <名字>` (all need an @). A fully scripted ship-girl lottery (591 characters, cube bookkeeping per user) — zero LLM tokens, and it never touches the chat memory
- 🎬 **Make short videos** (15 s cap) — text-to-video, or image-to-video by quoting a picture
- 📡 **Beacon** — shout the trigger phrase and get an instant scripted reply: zero tokens, proof she's alive
- 🔁 **+1 echo** — joins a (+1) repeat chain once, with four guards against loops
- 🧠 **Memory** — the conversation is summarized automatically when it grows too long, so she never "forgets" the group
- 🛠 **Admin commands** — `#上下文` `#压缩` `#清空` `#模型` `#吃什么` `#战绩`
- ✅ **Self-check** — an 8-point report tells you at a glance whether the bot, config, LLM, search and lottery are healthy

## Stack & safety

- **Stack**: Bun + OneBot v11 (SnowLuma bridge) + any OpenAI-compatible LLM endpoint
- **This repo contains no keys** — real keys live in gitignored runtime files (`secrets.json` for the LLM key + OneBot tokens; `mediaapi.json` / `llmstate.json` / `prompt.json` written by the panel); `config.mjs` ships placeholders only
- Outbound requests on user-supplied URLs pass an **SSRF gate** (http/https only, loopback/private hosts rejected by literal check *and* DNS resolution, anti-rebinding); every external fetch has a hard timeout
- Honest-error policy: audit blocks, rate limits, quota exhaustion and "couldn't reach the API" are reported as-is, never retried into silence; every error reply ends with a 〔原话〕 line quoting the upstream's original message (truncated to 300 chars), so a flaky relay's excuses are visible in the group
- **Group-identity hardening**: every message is stamped `(发言人：名片(QQ:号)【主人?】)` before it enters context — QQ number is the stable identity key, so members changing nicknames can't confuse her about who said what; the configured master QQ (default 2237423553) is honored by prompt-level rules *and* a mechanical gate that stops anyone else from being addressed as "主人"
- Docs are in Chinese (docs/01–03 + 更新公告 with an English summary at top); code comments are Chinese too, but the code itself is straightforward to read

## Quick start

1. **Install SnowLuma** (third-party QQ↔OneBot bridge, **not in this repo**) into the repo root `SnowLuma\`
   ⚠️ unofficial protocol tool — using it carries a QQ account ban risk; non-commercial license, written authorization required for commercial use
2. **Fill in config** — real keys always live in gitignored runtime files; `config.mjs` ships placeholders only:
   - `qq-group-bot/secrets.json` → `llmKey` (LLM API key; the default endpoint also needs an `x-opencode-session` header, added automatically) + `obHttpToken` / `obWsToken` (must match SnowLuma's `config/onebot_<your QQ>.json`)
   - image / video / TTS endpoints & keys → the panel's "生图 API / 生视频 API / 语音 API" cards (writes `mediaapi.json`), or hand-edit that file
   - LLM endpoint / model → panel or `切换模型.cmd` (writes `llmstate.json`)
3. **Install deps**: `cd qq-group-bot && bun install`
4. **Prerequisite**: NTQQ (9.9.x; the classic edition won't work) installed and the bot's QQ account logged in
5. **Double-click `一键启动.cmd`**: stops stale instances → starts SnowLuma + the bot → opens the admin WebUI → runs the 8-point self-check

Daily ops: re-run the same launcher to restart (idempotent); switch models via **`切换面板.cmd`** (local web page: form → model list → 4-point probe → one-click switch, for mouse people) or `切换模型.cmd` (CLI: verify first, then write). Logs: `qq-group-bot/bot.log` (stdout) and `bot.err` (stderr); every restart auto-archives the previous log as `bot-<date>.log` / `bot-<date>.err` (only the current day's archive is kept).

## Customization: what → which key → where → effect

**Config lives in three layers**, highest priority first (a key in a higher layer overrides lower ones):

| Layer | File (all in `qq-group-bot/`) | Written by | Effect |
|---|---|---|---|
| Runtime state | `llmstate.json` | panel / switch-model CLI | restart the bot |
| Media & voice | `mediaapi.json` | panel media cards / hand-edit | restart the bot |
| Factory defaults | `config.mjs` (placeholders, no real keys) | hand-edit | restart the bot |

Also: `secrets.json` = LLM key + both OneBot tokens (hand-edit, restart); `prompt.json` = persona/prompt overrides (panel-written, restart); `switches.json` = feature switches (**re-read on every message, instant, no restart**).
**Universal rollback: delete the json file, restart, and you're back to the `config.mjs` defaults.**

### Swapping the LLM (chat model)

- Recommended: double-click **`切换面板.cmd`** (local web page: endpoint/key form → pull model list → **automatic 4-point probe** basic/thinking/tool-calling/vision → one-click switch + restart; save configurations as **profiles** and re-enable anytime)
- CLI: **`切换模型.cmd`** (masked key input, `--probe`, `--list`, `--restart` to actually restart)
- Or hand-edit the `llmUrl / llmKey / model / llmHeaders / thinking` defaults in `config.mjs`
- No code changes needed for a new provider — any OpenAI-compatible endpoint works; the preset URL mappings (DeepSeek / Kimi / BigModel / SiliconFlow / OpenRouter / Ollama…) live in `PRESETS` in `qq-group-bot/providers.mjs`, add a regex line to support another

### Voice (TTS) — talking

| Key | Where | Meaning |
|---|---|---|
| `ttsUrl` / `ttsKey` | `mediaapi.json` (panel "语音 API" card) | **Pluggable endpoint**: point it at an OpenAI-compatible chat/completions for natural-language voice design; if the URL contains `openspeech.bytedance.com` the client auto-switches to ByteDance's official seed-tts protocol (headers, body wrapper, streamed parsing — all automatic) |
| `ttsModel` | same | Model ID on OpenAI-compatible endpoints; resource ID (e.g. `seed-tts-2.0`) on the Doubao protocol |
| `ttsVoice` | same | Doubao protocol only: a timbre ID from the voice library (search the voice name in the console's voice-library page) |
| `ttsVoiceDesign` | same | **The voice = one natural-language description** (timbre, speed, mood, verbal tics) — rewrite that one sentence to change it |
| `ttsAutoVoiceChars` | same | Auto-voicing threshold: replies ≤ this many chars go voice-first + text copy, longer ones stay as chunked text (0 = disable auto-voicing) |
| `tts` switch | `switches.json` (panel "功能开关") | Voice master switch; off = text-only even when @-mentioned |

- Dynamic tone needs no config: the LLM appends a per-reply "tone directive" automatically, and the triggering message is quoted into context
- To tweak the tone-line wording / allowed language varieties: the voice-route section of `qq-group-bot/bot.mjs` (search `parseVoiceIntent`)

### Singing — a separate channel

| Key | Where | Meaning |
|---|---|---|
| `ttsSingUrl` / `ttsSingKey` | `mediaapi.json` | **Fully independent** from speech — talking and singing may use different providers |
| `ttsSingModel` | same | The singing model: a prompt-driven audio-generation model, or a TTS model whose preset voices accept the `(唱歌)` tag — the client detects the request shape from the endpoint |
| `ttsSingVoice` | same | Preset-voice route only: a preset timbre name |

- The singing prompt template (voice + style phrasing): `generateSong` in `qq-group-bot/tts.mjs` — edit that one sentence
- Lyric spec (lines / length): the lyric-writer system prompt in `qq-group-bot/bot.mjs`'s singing route (search `唱歌路由`)

### Image / video generation

| Key | Where | Meaning |
|---|---|---|
| `imggenUrl` / `imggenEditUrl` / `imggenKey` / `imggenModel` | `mediaapi.json` (panel "生图与编辑 API") | OpenAI-compatible `/v1/images/generations` & `/v1/images/edits`; supports custom headers (`imggenHeaders`, e.g. `APP-Code`) and a live test button |
| `imggenSize` / `imggenQuality` / `imggenComplexity` / `imggenModeration` / `imggenAspectRatio` / `imggenResolution` | same | **Two parameter systems**: OpenAI gpt-image-family reads `size` + `quality` + `complexity` + `moderation`; xAI Grok family reads `aspectRatio` + `resolution` (all included in `MEDIA_OVERRIDE_KEYS`) |
| `vidgenUrl` / `vidgenKey` / `vidgenModel` / `vidgenMaxSeconds` | `mediaapi.json` (panel "视频 / 语音 / 搜索") | Async-task based (all 4 keys in `MEDIA_OVERRIDE_KEYS`); `vidgenMaxSeconds` is a hard cap (longer clips are discarded, not sent) |
| `exaMcpUrl` / `grokKey` | `mediaapi.json` | Keyed Exa MCP endpoint (`?exaApiKey=...`) and Grok search key (`#搜索`/`#搜推`; falls back to `imggenKey` if absent). Daily cap: `grokSearchDailyLimit` in `config.mjs` (default 30) |

### Persona / copy / misc

| What | Key | Where | Effect |
|---|---|---|---|
| Persona / rules / capability bounds | `systemPrompt` | `config.mjs` or `prompt.json` (panel) | restart |
| `#吃什么` recommendation style | `eatPrompt` | same | restart |
| Beacon phrase (shout A, reply B) | `beaconTrigger` / `beaconReply` | `config.mjs` | restart |
| Message chunking / cooldown | `chunkChars` / `maxReplyChunks` / `cooldownMs` | `config.mjs` | restart |
| Media size caps / association window | `maxMediaBytes` / `mediaMemoryWindow` / `mediaHistoryMaxBytes` | `config.mjs` | restart |
| Search counts / fetch chars / daily cap | `searchResults` / `searchTextChars` / `fetchTextChars` / `searchDailyLimit` | `config.mjs` | restart |
| Food list | — | `qq-group-bot/foods.mjs` (368 dishes, add your own) | restart |
| Context compression triggers | `contextTokenLimit` / `compressRatio` / `keepRecent` | `config.mjs` | restart |

Verify after changing anything: `cd qq-group-bot && bun run selfcheck.mjs` (8 checks);
deeper troubleshooting in [docs/03-坑与排错.md](docs/03-坑与排错.md) (Chinese).

## Architecture

    QQ (NTQQ 9.9.x)  ←  SnowLuma hook injection
      └ SnowLuma      WebUI :5099 ｜ OneBot HTTP :3000 ｜ OneBot WS :3001
          └ qq-group-bot (this repo)
              ├ bot.mjs        main: message flow / tool loop / commands / media / context
              ├ media-intent.mjs  unified 8-class model intent router (no keyword fallback)
              ├ appearanceGate.mjs appearance-phrase guard for translated image prompts
              ├ bilibili.mjs   bilibili watcher (bili2233.cn + adaptive 720P→360P downgrade)
              ├ exa.mjs        Exa MCP client (keyed channel + 404 re-handshake)
              ├ grok.mjs       Grok real-time search (#搜索 web+X dual-route / #搜推)
              ├ image-edit.mjs image-to-image editor (verbatim prompts + reference selection)
              ├ wife.mjs       daily-wife lottery (scripted, zero LLM tokens)
              ├ api-panel.mjs / panel-page.mjs   redesigned local Web API panel (Morning Porcelain)
              ├ probe-suite.mjs                  4-point probe (basic/thinking/tools/vision)
              ├ llm-state.mjs / botctl.mjs       sole state writer / bot process control
              ├ wt.mjs         War Thunder stats (Thunderskill)
              ├ imggen.mjs     image & animated GIF generation client (2–16 frames)
              ├ vidgen.mjs     video generation client (submit → poll → download)
              ├ tts.mjs        speech synthesis (dual protocol) + independent singing client
              ├ foods.mjs      368 dishes, truly random draw (no same-day duplicates)
              └ regression-*.test.mjs            offline TDD regression suites (35 assertions)
          LLM: any OpenAI-compatible endpoint — pick in the local panel, swap without code changes

## Docs & known limits

| Doc | Content |
|---|---|
| [docs/更新公告.md](docs/更新公告.md) | **changelog by date** (English summary at top — start here) |
| [docs/01-部署与配置.md](docs/01-部署与配置.md) | architecture, launcher, model-switch tooling, 8-point self-check, full config table (Chinese) |
| [docs/02-功能与机制.md](docs/02-功能与机制.md) | trigger rules, media handling, context & compression, bilibili engine, search (Chinese) |
| [docs/03-坑与排错.md](docs/03-坑与排错.md) | **real-world pitfalls** + quick troubleshooting table + common commands (Chinese) |

Known limits:

- She can **send** voice (TTS) but cannot **understand** incoming voice messages — and says so honestly
- Video URL-direct caps at 300 MB (≈720P / 20 min); base64 fallback limited to 50 MB strings
- Bilibili login-free tops out at 720P; paid/members-only videos error out loudly when no stream is available
- For video requests `prompt_tokens` is a rough estimate and can't prove the server actually fetched the video; occasional silent fetch failures with the model "pretending not to see" — the engine has refuse-detection + re-fetch retries built in
- Context lives in memory only and resets on restart (by design)

## License

The bot code is licensed under the [MIT License](LICENSE). SnowLuma is a third-party component (not included in this repo) under its own EULA
(see its release page — non-commercial license, written authorization required for commercial use or automated deployment).

---

# 🇨🇳 中文文档

## 她能干什么

- 💬 **聊天**：@ 她就能聊——文字、图片、短视频都行；带上下文记忆，多人插话也不串线；
  手打「@柴郡 …」也能喊到她
- 💌 **私聊**：加她好友直接发消息也能聊（全套功能都在），但只对白名单 QQ 反应，
  其他人的私聊一概不回、不留痕
- 📺 **帮你看 B 站视频**：群里甩个 `b23.tv` / `bili2233.cn` 链接或带 `?p=N` 的完整链接（**不用 @**），她自己取视频看完用中文总结；服务端拉大视频超时时自动从 `720P` 降档到 `360P` 重试，看完还能追问。命令行工具 `bilibili-summarize.mjs` 共用同一引擎
- 🔎 **联网搜索**：走 Exa MCP（支持 `exaMcpUrl` 带 key 通道与 404 会话自动重握手），不会编造不知道的事
- ⚡ **Grok 实时搜索**：@ 她 `#搜索 <内容>` 同时查**网页 + X 平台**双路合并
  （每条带来源标记，一路挂了另一路还活着就带部分结果走）；`#搜推 <内容>` 纯 X
  深挖。面板有总闸 + 日限额——专治「刚才发生的事」这类时效性问题
- 🎙 **开口说话**：短回复先发**语音**再附文字版；声线就是一段自然语言
  （「少女音，傲娇一点，开心了会呼噜」这么写的），想换嗓子改那一句就行。
  说「语音：…」「念出来 xx」她会专门念给你听，长稿也不设字数上限
- 🎵 **唱歌**：说「唱歌 xxx」，她现写歌词现唱；唱歌走独立通道，可以和说话用不同的服务商
- 🐾 **随机柴郡图**：说「随机柴郡图」从表情包库里真随机抽一张，连抽不重样
- 🖼 **画画**：说「画一张××」就画；10 分钟内说「改一下」「性别错了」她会带着原 prompt 重画。
  要「动图/GIF/动画」直接出**循环 GIF**（**2~16 帧**、逐字节验真，静态图混进来会挑出去，
  全静态就明说绝不冒充）。审核拦截、限流这些都会如实说，不装死也不静默，
  报错还会附上服务商的**〔原话〕**，中转的推诿一眼看穿
- 🎨 **图生图（真·改图）**：统一由 **`media-intent.mjs` 八分类模型判意**（`none/edit/draw/gif/video/voice/song/random_image`，删除关键词路由与正则兜底——「改成咏柴」等文字改写严格判 `none` 并禁用生图工具）。引用或附带图片说「改图：…」「把图片中的人物换成××」直接走 `/v1/images/edits`，**原话逐字直达**；非 PNG 参考图经本机 ffmpeg（`-frames:v 1` 兼容 MPO/多帧图）归一化为基线 JPEG 再上传；生成图自动落盘 `generated/` 并按修改时间建立最新 200 张 md5 台账
- 💍 **今日老婆 / 签到**：`签到` / `今日老婆` / `今日老婆2` / `本命老婆 <名字>`（都需 @）。
  纯脚本的舰娘抽签（591 位池、按用户魔方记账），零 LLM 开销，与群聊记忆完全隔离
- 🎬 **生成短视频**：15 秒内的小片段，文字生成、引用一张图也会图生视频
- 📡 **寻呼信标**：喊「柴郡柴郡」秒回——零开销确认她还活着
- 🔁 **+1 复读**：有人 +1 她跟着复读一次（带死循环防护）
- 🛠 **管理指令**：`#上下文` `#压缩` `#清空` `#模型` `#吃什么` `#战绩`
- ✅ **自检**：一条命令 8 项体检，bot、配置、模型、搜索、抽签健不健康一眼可查

> 上面每一项功能怎么配置、怎么自定义、改哪个文件哪个键、要不要重启——
> 全部列在下面的**「自定义」**一节（配置键 + 位置 + 生效方式的完整对照表）。

## 架构

    QQ (NTQQ 9.9.x)  ←  SnowLuma hook 注入
      └ SnowLuma      WebUI :5099 ｜ OneBot HTTP :3000 ｜ OneBot WS :3001
          └ qq-group-bot（本仓库）
              ├ bot.mjs        主程序：消息流 / 工具循环 / 指令 / 媒体 / 上下文
              ├ media-intent.mjs  统一八分类模型判意路由（无关键词兜底）
              ├ appearanceGate.mjs 外形短语硬闸（防翻译器擅自加特征）
              ├ bilibili.mjs   B站看片引擎（bili2233.cn + 720P→360P 自适应降档）
              ├ exa.mjs        Exa MCP 客户端（带 key 通道 + 404 自动重握手）
              ├ grok.mjs       Grok 实时搜索（#搜索 网页+X 双路 / #搜推 纯X）
              ├ image-edit.mjs 图生图编辑器（原话直达 + 三级参考图选择）
              ├ wife.mjs       今日老婆抽签（纯脚本，零 LLM 开销）
              ├ api-panel.mjs / panel-page.mjs   新版 Web API 配置面板（晨光瓷白）
              ├ probe-suite.mjs                  四件套探测（基础/思考档/工具/视觉）
              ├ llm-state.mjs / botctl.mjs       llmstate+档案唯一写入口 / 机器人进程控制
              ├ wt.mjs         战争雷霆战绩查询（Thunderskill）
              ├ imggen.mjs     文生图与循环 GIF 客户端（2~16 帧逐字节验真）
              ├ vidgen.mjs     文生/图生视频客户端（异步任务：提交→轮询→下载）
              ├ tts.mjs        语音合成（双协议）+ 独立唱歌客户端
              ├ foods.mjs      368 道饭食真随机抽签（单日三餐不重复）
              └ regression-*.test.mjs            离线 TDD 回归测试套件（35 项断言）
          LLM：任意 OpenAI 兼容端点——本地面板里挑着换，不用改代码

## 快速开始

1. **安装 SnowLuma**（第三方 QQ↔OneBot 桥，不在本仓库）到仓库根目录 `SnowLuma\`
   ⚠️ 非官方协议工具，接入 QQ 有封号风险；非商业许可，商用需其书面授权
2. **填配置**——真 Key 一律住 gitignored 运行时文件，`config.mjs` 只留占位符（密钥下沉，2026-10-24 起）：
   - `qq-group-bot/secrets.json` → `llmKey`（LLM API Key；默认端点需 `x-opencode-session` 会话头，bot 自动带）
     + `obHttpToken` / `obWsToken`（与 SnowLuma 的 `config/onebot_<你的QQ号>.json` 一致）
   - 生图/生视频/语音的端点/Key → 面板「生图 API / 生视频 API / 语音 API」卡（写 `mediaapi.json`），或手改该文件
   - LLM 端点/模型 → 面板或 `切换模型.cmd`（写 `llmstate.json`）
3. **装依赖**：`cd qq-group-bot && bun install`
4. **前置**：本机装 NTQQ（9.9.x；经典版不支持）并登录机器人的 QQ 号
5. **双击 `一键启动.cmd`**：自动停旧实例 → 起 SnowLuma + 机器人 → 弹管理后台 → 8 项自检

日常：重启就再点一次（幂等）；换模型双击 **「切换面板.cmd」**（本地网页：表单填 API → 拉模型列表 → 四件套探测 → 一键切换，适合不想碰命令行）、
或 `切换模型.cmd`（命令行：先验证再写盘）；
日志在 `qq-group-bot/bot.log`（正常）和 `bot.err`（报错走 stderr）；每次重启会自动把旧日志
备份为 `bot-<日期>.log` / `bot-<日期>.err`（只保留当天的备份）。

## 自定义（想改什么 → 改哪个键 → 在哪 → 怎么生效）

**配置文件分三层**，优先级从高到低（高层的键盖住低层）：

| 层 | 文件（都在 `qq-group-bot/`） | 谁写 | 生效 |
|---|---|---|---|
| 运行时状态 | `llmstate.json` | 面板 / 切换模型.cmd | 改完重启 bot |
| 媒体与语音 | `mediaapi.json` | 面板媒体卡 / 手改 | 改完重启 bot |
| 出厂默认 | `config.mjs`（含占位符，不含真 Key） | 手改 | 改完重启 bot |

另外：`secrets.json` = LLM Key + OneBot 双令牌（手改，重启生效）；`prompt.json` = 人设/提示词覆盖（面板写，重启生效）；`switches.json` = 功能开关（**每条消息现读，即刻生效**，不用重启）。
**回滚万能法：删掉对应 json 文件再重启 bot，就回到 `config.mjs` 默认值。**

### 换 LLM（对话模型）

- 推荐双击 **`切换面板.cmd`**（本地网页：填端点/Key → 拉模型列表 → **四件套自动探测**基础/思考档/工具/视觉 → 一键切换+重启，还能把配置**另存档案**随时启用）
- 命令行党用 **`切换模型.cmd`**（掩码输 Key、`--probe` 探测、`--list` 拉列表、`--restart` 才重启）
- 也可以手改 `config.mjs` 的 `llmUrl/llmKey/model/llmHeaders/thinking` 默认值
- 换服务商不需要改代码：任何 OpenAI 兼容端点都行；预设映射（DeepSeek/Kimi/智谱/SiliconFlow/OpenRouter/Ollama 等）在 `qq-group-bot/providers.mjs` 的 `PRESETS`，想加一家就在那里添一行正则

### 语音（TTS）——说话

| 配置键 | 位置 | 说明 |
|---|---|---|
| `ttsUrl` / `ttsKey` | `mediaapi.json`（面板「语音 API」卡） | **端点可插拔**：指到 OpenAI 兼容 chat/completions 即走「自然语言捏声线」协议；URL 里含 `openspeech.bytedance.com` 则自动切豆包官方 seed-tts 协议（头/请求体/流式解析全自动换挡），不用改代码 |
| `ttsModel` | 同上 | OpenAI 兼容端点填模型 ID；豆包协议填资源 ID（如 `seed-tts-2.0`） |
| `ttsVoice` | 同上 | 豆包协议专用：音色库的音色 ID（控制台「音色库」页搜音色名可拿） |
| `ttsVoiceDesign` | 同上 | **声线 = 一段自然语言描述**（音色/语速/语气/口癖都写在里面），改这一句就换嗓子 |
| `ttsAutoVoiceChars` | 同上 | 自动语音化阈值：普通回复 ≤ 此字数先发语音+文字版跟上，超长纯文字分段（0 = 关闭自动语音化） |
| `tts` 开关 | `switches.json`（面板「功能开关」） | 语音业务总闸，关了 @ 也只回文字 |

- 动态语气不用配置：LLM 每条回话末尾自动申报「语气指令：…」，触发那句原话也会喂进语境
- 想调语气规则的措辞/白名单话种：`qq-group-bot/bot.mjs` 的语音路由段（搜 `parseVoiceIntent`）

### 唱歌——独立通道

| 配置键 | 位置 | 说明 |
|---|---|---|
| `ttsSingUrl` / `ttsSingKey` | `mediaapi.json` | **和说话完全独立**的一对端点/Key——说话和唱歌可以各用各的服务商 |
| `ttsSingModel` | 同上 | 唱歌模型：prompt 驱动的音频生成模型（如豆包 Seed Audio 系）或带 `(唱歌)` 标签的 TTS 预置音色模型均可，客户端按端点自动判请求形状 |
| `ttsSingVoice` | 同上 | 预置音色方案专用：预置音色名（如茉莉/冰糖） |

- 演唱引导词（声线+风格的组合措辞）：`qq-group-bot/tts.mjs` 的 `generateSong`，改那一句模板即可
- 歌词规格（句数/字数）：`qq-group-bot/bot.mjs` 唱歌路由段（搜 `唱歌路由`）里那段歌词写手 system

### 生图 / 生视频

| 配置键 | 位置 | 说明 |
|---|---|---|
| `imggenUrl` / `imggenEditUrl` / `imggenKey` / `imggenModel` | `mediaapi.json`（面板「生图与编辑 API」） | OpenAI 兼容 `/v1/images/generations` & `/v1/images/edits`；支持 `imggenHeaders` 自定义头（如 `APP-Code`）与实测按钮 |
| `imggenSize` / `imggenQuality` / `imggenComplexity` / `imggenModeration` / `imggenAspectRatio` / `imggenResolution` | 同上 | **参数两套体系**：OpenAI gpt-image 系认 `size`+`quality`+`complexity`+`moderation`；Grok 系认 `aspectRatio`+`resolution`（均已纳入 `MEDIA_OVERRIDE_KEYS`） |
| `vidgenUrl` / `vidgenKey` / `vidgenModel` / `vidgenMaxSeconds` | `mediaapi.json`（面板「视频 / 语音 / 搜索」） | 异步任务制（4 键已纳入 `MEDIA_OVERRIDE_KEYS`）；`vidgenMaxSeconds` 是成片时长硬上限（超了不发） |
| `vidgenEnabled` | `switches.json` | 生视频业务总闸，关了 @ 也直接回歇业 |
| `exaMcpUrl` / `grokKey` | `mediaapi.json` | Exa MCP 带 key 通道（`?exaApiKey=...`）与 Grok 搜索 Key（`#搜索`/`#搜推` 用，缺了回落 `imggenKey`）；日限额 `grokSearchDailyLimit` 在 `config.mjs`（默认 30） |

### 人设 / 文案 / 其他

| 想改什么 | 配置键 | 位置 | 生效 |
|---|---|---|---|
| 人设/铁律/能力边界 | `systemPrompt` | `config.mjs` 或 `prompt.json`（面板写） | 重启 |
| #吃什么 推荐语风格 | `eatPrompt` | 同上 | 重启 |
| 信标词（喊 A 回 B） | `beaconTrigger` / `beaconReply` | `config.mjs` | 重启 |
| 消息分段长度/条数/冷却 | `chunkChars` / `maxReplyChunks` / `cooldownMs` | `config.mjs` | 重启 |
| 单媒体大小上限/关联窗口 | `maxMediaBytes` / `mediaMemoryWindow` / `mediaHistoryMaxBytes` | `config.mjs` | 重启 |
| 搜索条数/抓取字数/每日上限 | `searchResults` / `searchTextChars` / `fetchTextChars` / `searchDailyLimit` | `config.mjs` | 重启 |
| 饭食清单 | — | `qq-group-bot/foods.mjs`（368 道，自己加菜） | 重启 |
| 上下文压缩触发点 | `contextTokenLimit` / `compressRatio` / `keepRecent` | `config.mjs` | 重启 |

验证改完是否正常：`cd qq-group-bot && bun run selfcheck.mjs`（8 项）；
更深的排错见 [docs/03-坑与排错.md](docs/03-坑与排错.md)。

## 文档（细节都在这里）

| 文档 | 内容 |
|---|---|
| [docs/更新公告.md](docs/更新公告.md) | **按日期的改动公告**（最新版本来这里看） |
| [docs/01-部署与配置.md](docs/01-部署与配置.md) | 架构总览、一键启动、换模型工具、自检 8 项、全部配置参数表 |
| [docs/02-功能与机制.md](docs/02-功能与机制.md) | 触发规则、媒体处理（URL 直传/关联窗口）、上下文与压缩、B站总结引擎、搜索 |
| [docs/03-坑与排错.md](docs/03-坑与排错.md) | **35 个真实踩坑** + 故障速查表 + 常用命令（排错先看这个） |

> 文档沿用开发时的称呼：三位使用者在文档里叫「指挥官」，「上篇/中篇/下篇」即 docs/01~03。

## 已知边界

- 机器人**能发**语音（TTS 合成）但**听不懂**收到的语音消息，会如实说听不了
- 视频 URL 直传上限 300MB（≈720P 20 分钟）；base64 兜底受 50MB 字符串限制
- B站免登录 720P 封顶；会员/付费视频拿不到直链会明着报错
- **视频请求的 prompt_tokens 是粗估值**，不能判断服务端是否真拉到了视频；
  偶发拉取失败时 API 不报错、模型会「装看不见」——引擎已内置拒答检测 + 重取直链重试
- 上下文全在内存，重启即清零（有意设计）

## 许可

机器人代码采用 [MIT License](LICENSE)（自用/魔改/二开随意）；SnowLuma 为第三方组件，不包含在本仓库内，其 EULA 另见其发布页
（非商业许可，商业使用或自动化部署需事先书面授权）。

---

<p align="center">
  <b>If Cheshire Bot saved you time or made your QQ group livelier, a ⭐ Star helps others find it!</b><br/>
  如果柴郡猫帮你省了时间或让群里更热闹，欢迎点个 ⭐ Star 支持一下！
</p>
