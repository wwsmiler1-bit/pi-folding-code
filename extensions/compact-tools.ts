/**
 * Live-expanded, collapsed-after tool rendering for Pi.
 *
 * While a tool is still running (isPartial) the call and its streaming output are
 * shown in full. Once the tool finishes it collapses into a one-line summary.
 * Press ctrl+o (app.tools.expand) or click a tool block to view it expanded.
 *
 * Execution is unchanged: each tool spreads the built-in definition and only
 * replaces renderCall / renderResult.
 */

import type {
	BashToolDetails,
	EditToolDetails,
	ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import {
	createBashToolDefinition,
	createEditToolDefinition,
	createWriteToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { homedir } from "os";

const MAX_COMMAND_CHARS = 70;
const EXPANDED_DIFF_LINES = 400;

function shortenPath(p: string): string {
	const home = homedir();
	return p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}

function clip(s: string, max: number): string {
	const chars = Array.from(s);
	return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : s;
}

function resultText(result: { content?: unknown }): string {
	const content = (result as any)?.content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((c: any) => c?.type === "text")
		.map((c: any) => c.text ?? "")
		.join("\n");
}

function diffStats(diff: string): { added: number; removed: number; lines: string[] } {
	const lines = diff.split("\n");
	let added = 0;
	let removed = 0;
	for (const line of lines) {
		if (line.startsWith("+") && !line.startsWith("+++")) added++;
		else if (line.startsWith("-") && !line.startsWith("---")) removed++;
	}
	return { added, removed, lines };
}

function paintDiffLine(theme: any, line: string): string {
	if (line.startsWith("+") && !line.startsWith("+++")) return theme.fg("toolDiffAdded", line);
	if (line.startsWith("-") && !line.startsWith("---")) return theme.fg("toolDiffRemoved", line);
	if (line.startsWith("@@")) return theme.fg("mdHeading", line);
	return theme.fg("toolDiffContext", line);
}

function paintEditPreview(theme: any, oldText: string, newText: string): string[] {
	const out: string[] = [];
	for (const line of String(oldText ?? "").split("\n")) {
		if (line.length > 0) out.push(theme.fg("toolDiffRemoved", `- ${line}`));
	}
	for (const line of String(newText ?? "").split("\n")) {
		if (line.length > 0) out.push(theme.fg("toolDiffAdded", `+ ${line}`));
	}
	return out;
}

function getEdits(args: any): Array<{ oldText: string; newText: string }> {
	if (Array.isArray(args?.edits) && args.edits.length > 0) {
		return args.edits.map((e: any) => ({
			oldText: String(e?.oldText ?? ""),
			newText: String(e?.newText ?? ""),
		}));
	}
	if (typeof args?.oldText === "string" || typeof args?.newText === "string") {
		return [{ oldText: String(args?.oldText ?? ""), newText: String(args?.newText ?? "") }];
	}
	return [];
}

export default function (pi: ExtensionAPI) {
	const cwd = process.cwd();

	// ---------------------------------------------------------------------
	// bash
	// ---------------------------------------------------------------------
	const originalBash = createBashToolDefinition(cwd);
	pi.registerTool({
		...originalBash,

		renderCall(args, theme, context) {
			const command = String(args?.command ?? "");
			const timeoutSuffix = args?.timeout
				? theme.fg("muted", ` (timeout ${args.timeout}s)`)
				: "";

			if (!command) {
				return new Text(theme.fg("toolTitle", theme.bold("$ ")) + theme.fg("muted", "…"), 0, 0);
			}

			const lines = command.split("\n");

			// While the command is being prepared/executed, show it in full.
			if (context.isPartial || context.expanded) {
				const body = lines
					.map((line, i) =>
						theme.fg("toolTitle", theme.bold(`${i === 0 ? "$ " : "  "}${line}`)),
					)
					.join("\n");
				return new Text(body + timeoutSuffix, 0, 0);
			}

			// Finished: compact single line.
			const first = lines.find((l) => l.trim().length > 0) ?? lines[0];
			let text =
				theme.fg("toolTitle", theme.bold("$ ")) +
				theme.fg("accent", clip(first, MAX_COMMAND_CHARS));
			if (lines.length > 1) text += theme.fg("muted", `  … +${lines.length - 1} lines`);
			text += timeoutSuffix;
			return new Text(text, 0, 0);
		},

		renderResult(result, { expanded, isPartial }, theme, context) {
			const details = result.details as BashToolDetails | undefined;
			const isError = context.isError;
			let output = resultText(result).trim();

			// Running: show the streaming output in full.
			if (isPartial) {
				if (!output) return new Text(theme.fg("muted", "… running"), 0, 0);
				const body = output
					.split("\n")
					.map((line) => theme.fg("toolOutput", line))
					.join("\n");
				return new Text(body, 0, 0);
			}

			// Drop the model-facing truncation footer; we render our own marker.
			const footerMarker = details?.fullOutputPath ?? details?.fullOutputError;
			if (details?.truncation?.truncated && footerMarker && output.endsWith("]")) {
				const footerStart = output.lastIndexOf("\n\n[");
				if (footerStart !== -1 && output.slice(footerStart).includes(footerMarker)) {
					output = output.slice(0, footerStart).trimEnd();
				}
			}

			const lines = output ? output.split("\n") : [];
			const hint = context.keyHint("app.tools.expand", "to expand");

			if (expanded) {
				let text = isError ? theme.fg("error", "✗ failed") : theme.fg("success", "✓ done");
				if (lines.length > 0) {
					text +=
						"\n" +
						lines.map((line) => theme.fg(isError ? "error" : "toolOutput", line)).join("\n");
				}
				if (details?.truncation?.truncated) {
					text += theme.fg("warning", `\n[truncated: showing ${lines.length} lines]`);
				}
				if (details?.fullOutputPath) {
					text += theme.fg("muted", `\nFull output: ${details.fullOutputPath}`);
				}
				return new Text(text, 0, 0);
			}

			// Finished: collapse to one summary line.
			let text = isError ? theme.fg("error", "✗ failed") : theme.fg("success", "✓ done");
			text += theme.fg("muted", ` · ${lines.length} line${lines.length === 1 ? "" : "s"}`);
			if (details?.truncation?.truncated) text += theme.fg("warning", " · truncated");
			text += theme.fg("muted", ` · ${hint}`);

			if (isError && lines.length > 0) {
				const tail = lines.slice(-2);
				text +=
					"\n" + tail.map((line) => theme.fg("error", clip(line, 100))).join("\n");
			}
			return new Text(text, 0, 0);
		},
	});

	// ---------------------------------------------------------------------
	// edit
	// ---------------------------------------------------------------------
	const originalEdit = createEditToolDefinition(cwd);
	pi.registerTool({
		...originalEdit,

		renderCall(args, theme, context) {
			const rawPath = String(args?.path ?? args?.file_path ?? "");
			const pathDisplay = rawPath
				? theme.fg("accent", shortenPath(rawPath))
				: theme.fg("toolOutput", "…");
			const edits = getEdits(args);
			const header =
				`${theme.fg("toolTitle", theme.bold("edit"))} ${pathDisplay}` +
				(edits.length > 1 ? theme.fg("muted", ` (${edits.length} edits)`) : "");

			// While streaming/executing (or expanded), show the pending change in full.
			if ((context.isPartial || context.expanded) && edits.length > 0) {
				const body: string[] = [];
				edits.forEach((edit, index) => {
					if (index > 0) body.push(theme.fg("muted", "  ···"));
					body.push(...paintEditPreview(theme, edit.oldText, edit.newText));
				});
				return new Text([header, ...body].join("\n"), 0, 0);
			}

			return new Text(header, 0, 0);
		},

		renderResult(result, { expanded, isPartial }, theme, context) {
			if (isPartial) return new Text(theme.fg("muted", "… editing"), 0, 0);

			const details = result.details as EditToolDetails | undefined;
			const text = resultText(result).trim();

			if (context.isError) {
				const lines = text.split("\n").filter(Boolean);
				const shown = expanded ? lines : lines.slice(0, 2);
				return new Text(
					shown.length > 0
						? shown.map((l) => theme.fg("error", l)).join("\n")
						: theme.fg("error", "edit failed"),
					0,
					0,
				);
			}

			if (!details?.diff) {
				return new Text(theme.fg("success", "✓ applied"), 0, 0);
			}

			const { added, removed, lines } = diffStats(details.diff);
			const stats =
				theme.fg("toolDiffAdded", `+${added}`) +
				theme.fg("muted", " / ") +
				theme.fg("toolDiffRemoved", `-${removed}`);

			if (!expanded) {
				return new Text(
					`${stats} ${theme.fg("muted", `· ${lines.length} diff lines · ${context.keyHint("app.tools.expand", "to expand")}`)}`,
					0,
					0,
				);
			}

			const shown = lines.slice(0, EXPANDED_DIFF_LINES);
			let body = shown.map((line) => paintDiffLine(theme, line)).join("\n");
			if (lines.length > shown.length) {
				body += theme.fg("muted", `\n… +${lines.length - shown.length} more diff lines`);
			}
			return new Text(body, 0, 0);
		},
	});

	// ---------------------------------------------------------------------
	// write
	// ---------------------------------------------------------------------
	const originalWrite = createWriteToolDefinition(cwd);
	pi.registerTool({
		...originalWrite,

		renderCall(args, theme, context) {
			const rawPath = String(args?.path ?? "");
			const pathDisplay = rawPath
				? theme.fg("accent", shortenPath(rawPath))
				: theme.fg("toolOutput", "…");
			const content = String(args?.content ?? "");
			const lineCount = content ? content.split("\n").length : 0;
			const header =
				`${theme.fg("toolTitle", theme.bold("write"))} ${pathDisplay}` +
				(lineCount > 0 ? theme.fg("muted", ` (${lineCount} lines)`) : "");

			if ((context.isPartial || context.expanded) && content) {
				const body = content
					.split("\n")
					.map((line) => theme.fg("toolOutput", line))
					.join("\n");
				return new Text(`${header}\n${body}`, 0, 0);
			}

			return new Text(header, 0, 0);
		},

		renderResult(result, { expanded, isPartial }, theme, context) {
			if (isPartial) return new Text(theme.fg("muted", "… writing"), 0, 0);

			const text = resultText(result).trim();
			if (context.isError) {
				const lines = text.split("\n").filter(Boolean);
				const shown = expanded ? lines : lines.slice(0, 2);
				return new Text(
					shown.length > 0
						? shown.map((l) => theme.fg("error", l)).join("\n")
						: theme.fg("error", "write failed"),
					0,
					0,
				);
			}

			const content = String(context.args?.content ?? "");
			const lineCount = content ? content.split("\n").length : 0;
			return new Text(
				`${theme.fg("success", "✓ written")}${theme.fg("muted", ` · ${lineCount} lines`)}`,
				0,
				0,
			);
		},
	});
}
