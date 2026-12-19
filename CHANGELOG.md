# Changelog

## [1.0.1]

- Keep finished runs folded after switching sessions / restoring history: replayed assistant and tool components are regrouped into per-run folding state again (previously everything came back expanded because folding state was only tracked for live components).

## [1.0.0]

- `compact-tools`: bash / edit / write stay fully expanded while executing, then collapse to a one-line summary. Expand with `ctrl+o` or by clicking the block.
- `collapsible-run`: thinking streams in full and folds to a `think` label when the answer/tool starts; when the final answer arrives the whole run folds into `▸ 过程已折叠 · 思考 n 次 · 调用 n 个工具 · 执行 n 条命令`. Click the summary to unfold, click an item inside to view it individually.
