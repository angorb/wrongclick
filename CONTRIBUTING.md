# Contributing

Thank you for helping. For anything bigger than a small fix, please open an issue first, so we can agree on the approach.

[REQUIREMENTS.md](REQUIREMENTS.md) describes what Wrongclick must do, and what it leaves out on purpose. If a change needs something else there, propose that first.

## Setup

You need Node.js 24.

```bash
npm install
npx playwright install --with-deps chromium firefox webkit
npm run demo
```

The demo page is then on http://localhost:4321.

## Before you open a pull request

```bash
npm run check
```

This checks the style and types, runs all tests in Chromium, Firefox and WebKit, and checks the size limit. `npm run format` fixes most style problems.

- Every bug fix needs a test that fails without it.
- Put the requirement ID in the test name, such as `F4: rejects ...`.
- No runtime dependencies.
- Write American English that an average web developer understands.
- Add a line to [CHANGELOG.md](CHANGELOG.md) for anything a user notices.

[CLAUDE.md](CLAUDE.md) explains the architecture, and the decisions that are easy to undo by accident.

## Checks before a release

Automated tests don't cover these. Use the demo page and a real mouse.

1. **Safari on a Mac**, because the WebKit that the tests use isn't identical. Send a report with Option + right-click, by keyboard alone after opening the menu, and with "Point at a problem".
2. **Alt + right-click on Windows, macOS and Linux.** On Linux, also check that the window manager doesn't take the click.
3. **A screen reader**, such as VoiceOver or NVDA. It must read "What would you like to send?" when the menu opens, every form label, "Write a message first." for an empty message, "Discard what you wrote?" after Esc, a server error, and the confirmation.
4. **Your own application**, if it has framesets or connected frames.

## Releasing

1. Do the checks above, and give the version and date a heading in `CHANGELOG.md`. Commit that.
2. Run `npm version patch` (or `minor`). It makes the commit and the tag.
3. Run `git push --follow-tags`. The tag starts `.github/workflows/release.yml`, which runs all checks and stages the version on npm.
4. Approve the staged version on npmjs.com, or with `npm stage list wrongclick` and `npm stage approve <stage-id>`. Only then can people install it.

npm trusts the workflow by its file name, so renaming `release.yml` also needs a change in the package settings on npm.
