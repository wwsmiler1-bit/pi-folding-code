# pi-folding-code
是否觉得原本pi的执行过程太完全而感到苦恼？是否因为大面积命令符和思考过程而感到眼花缭乱？是否因为懒得思考又要面对一堆看不懂的东西而心烦意乱？Folding code来啦！它可以像其他Desktop/Web Agent Harness一样帮助你折叠你的过程，还给你一个如同刚出生的婴儿般清白干净的页面！ Let's goo！！

---

<<<<<<< HEAD
是否觉得原本pi的执行过程太完全而感到苦恼？是否因为大面积命令符和思考过程而感到眼花缭乱？是否因为懒得思考又要面对一堆看不懂的东西而心烦意乱？Folding code来啦！它可以像其他Desktop/Web Agent Harness一样帮助你折叠你的过程，还给你一个如同刚出生的婴儿般清白干净的页面！ Let's goo！！
=======

Pi package that makes tool output and reasoning compact by default:

- **Tools** stay fully expanded while running (streaming bash output, pending edit previews,
  written content), then fold into a one-line summary when finished.
- **Thinking** streams in full, then folds to a `think` label once the answer text or a tool call starts.
- **Finished runs** fold the whole process (intermediate turns + tool calls) into one summary line:

  ```
  ▸ 过程已折叠 · 思考 3 次 · 调用 2 个工具 · 执行 1 条命令  [点击展开]
  ```

  The final assistant answer stays visible. Click the summary to unfold the process, click
  `▾ 过程 … [点击收起]` to fold it again, and click individual items (`think` labels, tool
  summaries) — or press `ctrl+o` — to expand them one by one.

## Requirements

- Pi `>= 1.10.0` (Node `>= 22.19.0`)
- **Collapsible thinking / run summary require launching Pi from its unbundled Node entry**
  (`dist/cli.js`). The bundled entry (`dist/bundle/cli.js`, used by the default `pi` shim)
  cannot be patched in-process, so on that entry the extension falls back to only the
  compact tool renderers and shows a one-time warning.

## Install

Clone the repository and install it from the local folder:

```bash
git clone https://github.com/wwsmiler1-bit/pi-folding-code
pi install ./pi-folding-code
```

or install it straight from git:

```bash
pi install git:github.com/wwsmiler1-bit/pi-folding-code
```

You can also point at an absolute path (`pi install /path/to/pi-folding-code`).

`pi list` / `pi remove` manage the package afterwards. Local packages are loaded in place
(not copied), so keep the folder in a stable location.

## Launch Pi unbundled (needed for thinking/run folding)

The default `pi` command runs the bundled `dist/bundle/cli.js`. Run the unbundled entry instead:

```bash
# Find the package root (npm global install)
npm root -g
# -> e.g. /usr/local/lib/node_modules

node "$(npm root -g)/@earendil-works/pi-coding-agent/dist/cli.js"
```

Put a wrapper **before** the default `pi` in PATH so plain `pi` uses it:

**macOS / Linux** — `~/.local/bin/pi` (or `~/.pi/agent/bin/pi` + export PATH in your shell rc):

```bash
#!/usr/bin/env bash
ROOT="$(npm root -g)/@earendil-works/pi-coding-agent"
exec node "$ROOT/dist/cli.js" "$@"
```

```bash
chmod +x ~/.local/bin/pi
# ensure ~/.local/bin precedes the npm global bin dir in PATH
```

**Windows (PowerShell)** — add a function to `$PROFILE`:

```powershell
function pi {
  $root = Join-Path (npm root -g) "@earendil-works\pi-coding-agent"
  node "$root\dist\cli.js" @args
}
```

**Windows (cmd)** — create `pi.cmd` before the npm shim, or set an alias in a terminal wrapper:

```bat
@echo off
for /f "delims=" %%i in ('npm root -g') do set ROOT=%%i
node "%ROOT%\@earendil-works\pi-coding-agent\dist\cli.js" %*
```

Verify the unbundled entry is active: start `pi`; no warning should appear. (If you run the
bundled `dist/bundle/cli.js` directly you will see "折叠过程需要非打包启动…".)

## Usage

| Action | How |
|---|---|
| Expand one tool / collapsed thinking | click it, or `ctrl+o` to expand all tools |
| Unfold a finished run | click `▸ 过程已折叠 …` |
| Fold the run again | click `▾ 过程 … [点击收起]` |
| View a tool's full output | click the tool summary or `ctrl+o` |

Tunables live at the top of `extensions/compact-tools.ts` (`MAX_COMMAND_CHARS`,
`EXPANDED_DIFF_LINES`) and `extensions/collapsible-run.ts` (summary wording and colours).

## Notes

- The run grouping hooks Pi's interactive components from `dist/modes/interactive/...` at
  runtime. It is written against Pi `1.10.x`; a future Pi refactor may need an update.
- `ctrl+t` (hide thinking globally) is superseded by the automatic thinking folding.
- Remove the package with `pi remove pi-folding-code`.
>>>>>>> 8e84b89 (feat: collapsible tool output and folding run summaries for Pi)
