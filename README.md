# pi-folding-code

[English](README.en.md)

是否觉得 Pi 原本的执行过程展示得太完整而让人苦恼？是否因为满屏的命令输出和思考过程而感到眼花缭乱？是否因为懒得思考却又不得不面对一堆看不懂的东西而心烦意乱？Folding code 来啦！它可以像其他 Desktop/Web Agent Harness 一样帮你折叠执行过程，还你一个如同刚出生的婴儿般清白干净的页面！Let's goo！！

---

## 功能

默认情况下，Pi 会尽量把工具输出和思考过程收起来：

- **工具**：运行期间保持完整展开（实时滚动的 bash 输出、待应用的编辑 diff 预览、写入的内容），结束后折叠成一行摘要。
- **思考**：流式输出时完整显示，一旦正文或工具调用开始，就折叠成一个 `think` 标签。
- **已完成的一轮**：整轮过程（中间轮次 + 工具调用）折叠成一行摘要：

  ```
  ▸ 过程已折叠 · 思考 3 次 · 调用 2 个工具 · 执行 1 条命令  [点击展开]
  ```

  最终回答保持可见。点击摘要行可展开过程；点击 `▾ 过程 … [点击收起]` 可再次折叠；点击其中的单个条目（`think` 标签、工具摘要）或按 `ctrl+o` 可逐个展开。

切换对话或恢复历史后，已完成的过程仍保持折叠。

## 演示

<img width="1324" height="720" alt="π-vsus-2026-12-20-720p" src="https://github.com/user-attachments/assets/12335904-8f9c-4ab5-b316-ea16e6647aa8" />

## 特点

先输出再折叠:当正在进行思考、调用工具、命令执行时，会完全展开当前动作，结束时则会折叠此动作并继续进行下一动作，最后输出正文文字时折叠所有过程为 ▸ 过程已折叠 · 思考 3 次 · 调用 2 个工具 · 执行 1 条命令  [点击展开]

## 环境要求

- Pi `>= 1.10.0`（Node `>= 22.19.0`）
- **思考折叠 / 过程折叠需要通过未打包的 Node 入口启动 Pi**（`dist/cli.js`）。默认 `pi` 垫片使用的打包入口（`dist/bundle/cli.js`）无法在进程内被 hook 替换，此入口下扩展会降级为仅保留紧凑工具渲染，并显示一次警告。

## 安装

克隆仓库后从本地目录安装：

```bash
git clone https://github.com/wwsmiler1-bit/pi-folding-code
pi install ./pi-folding-code
```

或者直接从 git 安装：

```bash
pi install git:github.com/wwsmiler1-bit/pi-folding-code
```

也可以指向绝对路径（`pi install /path/to/pi-folding-code`）。

之后可用 `pi list` / `pi remove` 管理这个包。本地包是原地加载的（不会复制），请把它放在稳定的位置。

## 以未打包入口启动 Pi（思考/过程折叠必需）

默认 `pi` 命令运行的是打包入口 `dist/bundle/cli.js`，请改为运行未打包入口：

```bash
# 找到包根目录（npm 全局安装）
npm root -g
# -> 例如 /usr/local/lib/node_modules

node "$(npm root -g)/@earendil-works/pi-coding-agent/dist/cli.js"
```

在 PATH 中放一个位于默认 `pi` **之前**的包装脚本，让直接输入 `pi` 时也走未打包入口：

**macOS / Linux** — `~/.local/bin/pi`（或 `~/.pi/agent/bin/pi`，并在 shell rc 中导出 PATH）：

```bash
#!/usr/bin/env bash
ROOT="$(npm root -g)/@earendil-works/pi-coding-agent"
exec node "$ROOT/dist/cli.js" "$@"
```

```bash
chmod +x ~/.local/bin/pi
# 确保 ~/.local/bin 在 PATH 中排在 npm 全局 bin 目录之前
```

**Windows（PowerShell）** — 在 `$PROFILE` 中添加一个函数：

```powershell
function pi {
  $root = Join-Path (npm root -g) "@earendil-works\pi-coding-agent"
  node "$root\dist\cli.js" @args
}
```

**Windows（cmd）** — 在 npm 垫片之前创建一个 `pi.cmd`，或在终端包装脚本里设置别名：

```bat
@echo off
for /f "delims=" %%i in ('npm root -g') do set ROOT=%%i
node "%ROOT%\@earendil-works\pi-coding-agent\dist\cli.js" %*
```

验证未打包入口已生效：启动 `pi` 后不应出现警告。（如果你直接运行打包入口 `dist/bundle/cli.js`，会看到“折叠过程需要非打包启动…”的提示。）

## 用法

| 操作 | 方式 |
|---|---|
| 展开单个工具 / 被折叠的思考 | 点击它，或按 `ctrl+o` 展开全部工具 |
| 展开已完成的一轮过程 | 点击 `▸ 过程已折叠 …` |
| 再次折叠该轮过程 | 点击 `▾ 过程 … [点击收起]` |
| 查看工具的完整输出 | 点击工具摘要或按 `ctrl+o` |

可调参数位于文件顶部：`extensions/compact-tools.ts`（`MAX_COMMAND_CHARS`、`EXPANDED_DIFF_LINES`）和 `extensions/collapsible-run.ts`（摘要文案与配色）。

## 说明

- 过程分组是在运行时 hook Pi `dist/modes/interactive/...` 下的交互组件实现的，针对 Pi `1.10.x` 编写；未来 Pi 重构可能需要适配。
- `ctrl+t`（全局隐藏思考）已被自动思考折叠取代。
- 卸载：`pi remove pi-folding-code`。
