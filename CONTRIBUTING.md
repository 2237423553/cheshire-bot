# Contributing to Cheshire Bot / 参与贡献

Thanks for checking out **Cheshire Bot**! Bug reports, feature ideas, docs improvements, and PRs are warmly welcomed.

感谢关注 **柴郡 QQ 群机器人**！欢迎提交 Issue、改进文档或发起 Pull Request。

## Development & Verification / 开发与校验

All core logic runs on [Bun](https://bun.sh/) with zero heavy framework layers.

```bash
cd qq-group-bot

# Run the offline regression test suites (zero API cost, no QQ connection required)
bun regression-core.test.mjs
bun regression-panel.test.mjs
bun media-intent.test.mjs
bun image-edit.test.mjs

# Syntax / bundle check
bun build ./bot.mjs --target=bun --packages=external
bun build ./api-panel.mjs --target=bun --packages=external
bun build ./panel-page.mjs --target=bun --packages=external
bun build ./switch-model.mjs --target=bun --packages=external
bun build ./selfcheck.mjs --target=bun --packages=external
```

## Security & Privacy Rules / 安全与密钥纪律

- **Never commit real keys or runtime files**: `secrets.json`, `mediaapi.json`, `llmstate.json`, `llm-profiles.json`, `switches.json`, `prompt.json`, `bot.log`, `bot.err`, `generated/` are gitignored and must stay out of PRs.
- **TDD for bug fixes**: Please add a failing test case reproducing the bug in `regression-core.test.mjs` or `regression-panel.test.mjs` before fixing it.
- **Keep error messages honest**: Surface upstream raw error details rather than silently swallowing failures.
