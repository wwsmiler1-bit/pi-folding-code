/**
 * Collapsible run / thinking behaviour for Pi.
 *
 * - Thinking blocks stream in full, then collapse to a "think" label as soon as
 *   the model starts emitting text or a tool call.
 * - Tool blocks stay expanded while running (see compact-tools.ts) and collapse
 *   when finished.
 * - When the final assistant answer arrives, the whole process of the run
 *   (intermediate assistant turns + tool executions) is folded into a single
 *   summary line: "▸ 过程已折叠 · 思考 n 次 · 调用 n 个工具 · 执行 n 条命令".
 *   Click the summary to show the process again, click the header to fold it
 *   back. Inside an unfolded process, each thinking label / tool block can be
 *   expanded individually by clicking it or pressing ctrl+o.
 *
 * This hooks the in-process interactive components, so it requires Pi to run
 * from the unbundled Node entry (`~/.pi/agent/bin/pi` wrapper). When Pi runs
 * from the bundled entry it degrades to only registering the hidden-thinking
 * label and printing a notice.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";

interface RunState {
	id: number;
	state: "active" | "summary" | "expanded";
	process: any[];
	host: any | null;
	tools: Map<string, any>;
	counts: { thinking: number; tools: number; cmds: number };
	countedMessages: Set<any>;
	finalComp: any | null;
	headerLines: number;
	ui: any | null;
}

interface CompInfo {
	run: RunState;
	process: boolean;
}

interface CollapseState {
	isBundled: boolean;
	current: RunState | null;
	lastUi: any | null;
	nextId: number;
	compInfo: WeakMap<object, CompInfo>;
	startRun(): RunState;
	requestRender(run?: RunState | null): void;
	createRun(): RunState;
}

function resolveInstall(): { root: string; bundled: boolean } | null {
	try {
		const invoked = process.argv[1] ? fs.realpathSync(process.argv[1]) : "";
		const bundled = /[\\/]bundle[\\/]/.test(invoked);
		let dir = path.dirname(invoked);
		for (let i = 0; i < 10; i++) {
			const pj = path.join(dir, "package.json");
			if (fs.existsSync(pj)) {
				try {
					const name = JSON.parse(fs.readFileSync(pj, "utf8")).name;
					if (name === "@earendil-works/pi-coding-agent") return { root: dir, bundled };
				} catch {
					// ignore malformed package.json
				}
			}
			const parent = path.dirname(dir);
			if (parent === dir) break;
			dir = parent;
		}
	} catch {
		// ignore
	}
	return null;
}

function countMessage(message: any): { thinking: number; tools: number; cmds: number } {
	const content = Array.isArray(message?.content) ? message.content : [];
	let thinking = 0;
	let tools = 0;
	let cmds = 0;
	for (let i = 0; i < content.length; i++) {
		const c = content[i];
		if (c?.type === "thinking") {
			let hasContent = false;
			for (; i < content.length && content[i]?.type === "thinking"; i++) {
				if (String(content[i]?.thinking ?? "").trim().length > 0) hasContent = true;
			}
			i--;
			if (hasContent) thinking++;
		} else if (c?.type === "toolCall") {
			tools++;
			if (c?.name === "bash") cmds++;
		}
	}
	return { thinking, tools, cmds };
}

function hasFinalText(message: any): boolean {
	const content = Array.isArray(message?.content) ? message.content : [];
	const hasText = content.some(
		(c: any) => c?.type === "text" && String(c.text ?? "").trim().length > 0,
	);
	return hasText;
}

function hasToolCall(message: any): boolean {
	const content = Array.isArray(message?.content) ? message.content : [];
	return content.some((c: any) => c?.type === "toolCall");
}

const GLOBAL_KEY = "__piCollapsibleRun_v1";

function createState(): CollapseState {
	const state: CollapseState = {
		isBundled: false,
		current: null,
		lastUi: null,
		nextId: 1,
		compInfo: new WeakMap(),
		createRun() {
			return {
				id: state.nextId++,
				state: "active",
				process: [],
				host: null,
				tools: new Map(),
				counts: { thinking: 0, tools: 0, cmds: 0 },
				countedMessages: new Set(),
				finalComp: null,
				headerLines: 1,
				ui: state.lastUi,
			};
		},
		startRun() {
			state.current = state.createRun();
			return state.current;
		},
		requestRender(run) {
			const ui = run?.ui ?? state.lastUi;
			try {
				ui?.requestRender?.();
			} catch {
				// ignore
			}
		},
	};

	const install = resolveInstall();
	if (!install) return state;
	state.isBundled = install.bundled;
	if (install.bundled) return state;

	try {
		const req = createRequire(path.join(install.root, "package.json"));
		const assistantMod = req(
			path.join(install.root, "dist/modes/interactive/components/assistant-message.js"),
		);
		const toolMod = req(
			path.join(install.root, "dist/modes/interactive/components/tool-execution.js"),
		);
		const themeMod = req(path.join(install.root, "dist/modes/interactive/theme/theme.js"));
		const AssistantMessageComponent = assistantMod.AssistantMessageComponent;
		const ToolExecutionComponent = toolMod.ToolExecutionComponent;
		const theme = themeMod.theme;
		if (!AssistantMessageComponent || !ToolExecutionComponent) return state;

		const compInfo = state.compInfo;

		const markProcess = (comp: any, info: CompInfo, run: RunState) => {
			if (info.process) return;
			info.process = true;
			run.process.push(comp);
			if (!run.host) run.host = comp;
		};

		const registerToolComponent = (comp: any) => {
			if (!comp?.toolName || !comp?.toolCallId) return;
			if (comp.ui) state.lastUi = comp.ui;
			const current = state.current;
			if (!current || current.state !== "active") return;
			if (comp.ui && !current.ui) current.ui = comp.ui;
			let info = compInfo.get(comp);
			if (info) return;
			info = { run: current, process: true };
			compInfo.set(comp, info);
			current.process.push(comp);
			current.tools.set(comp.toolCallId, comp);
			if (!current.host) current.host = comp;
		};

		const renderSummary = (run: RunState, width: number, mode: "expand" | "collapse"): string[] => {
			const parts: string[] = [];
			if (run.counts.thinking > 0) {
				parts.push(theme.fg("warning", `思考 ${run.counts.thinking} 次`));
			}
			if (run.counts.tools > 0) {
				parts.push(theme.fg("mdLink", `调用 ${run.counts.tools} 个工具`));
			}
			if (run.counts.cmds > 0) {
				parts.push(theme.fg("success", `执行 ${run.counts.cmds} 条命令`));
			}
			const sep = theme.fg("muted", " · ");
			const heading =
				mode === "expand"
					? theme.fg("accent", "▸ ") + theme.fg("text", "过程已折叠")
					: theme.fg("accent", "▾ ") + theme.fg("text", "过程");
			const hint =
				mode === "expand"
					? theme.fg("dim", "  [点击展开]")
					: theme.fg("dim", "  [点击收起]");
			const line = heading + (parts.length > 0 ? sep + parts.join(sep) : "") + hint;
			const text = new Text(line, 1, 0);
			return text.render(width);
		};

		const isLeftClick = (event: any) =>
			event?.type === "click" && event?.button === "left";

		const flattenEvent = (event: any, dy: number) => ({ ...event, y: event.y - dy });

		// ---- AssistantMessageComponent ----
		const protoA = AssistantMessageComponent.prototype;
		const origUpdateContent = protoA.updateContent;
		const origRenderA = protoA.render;
		const origHandleMouseA = protoA.handleMouse;

		protoA.updateContent = function (message: any, isStreaming: boolean = this.isStreaming) {
			if (!message) {
				return origUpdateContent.call(this, message, isStreaming);
			}
			const content = Array.isArray(message.content) ? message.content : [];
			const withToolCall = hasToolCall(message);

			let info = compInfo.get(this);
			if (!info) {
				let candidate = state.current;
				if ((!candidate || candidate.state !== "active") && !isStreaming) {
					// Session history is being replayed (conversation switch / resume): start a
					// fresh run so finished runs fold again instead of rendering expanded.
					candidate = state.startRun();
				}
				if (candidate && candidate.state === "active") {
					info = { run: candidate, process: false };
					compInfo.set(this, info);
				}
			}
			const run = info?.run;
			if (run && run.state === "active") {
				if (withToolCall) markProcess(this, info!, run);
				if (!isStreaming && !run.countedMessages.has(message)) {
					run.countedMessages.add(message);
					const counts = countMessage(message);
					run.counts.thinking += counts.thinking;
					run.counts.tools += counts.tools;
					run.counts.cmds += counts.cmds;
					if (withToolCall) {
						markProcess(this, info!, run);
					} else if (hasFinalText(message)) {
						run.finalComp = this;
						if (run.process.length > 0) {
							run.state = "summary";
						} else if (state.current === run) {
							// Answer-only run: finished, next replayed message starts a new run.
							state.current = null;
						}
					} else if (state.current === run) {
						state.current = null;
					}
				}
			}

			// Thinking is fully visible only while it is still streaming and no
			// answer text / tool call has started yet. Otherwise it is hidden
			// behind the "think" label (or fully absorbed in summary mode).
			const answerStarted = content.some(
				(c: any) =>
					(c?.type === "text" && String(c.text ?? "").trim().length > 0) ||
					c?.type === "toolCall",
			);
			const thinkingActive = !!isStreaming && !answerStarted;
			const inSummary = run?.state === "summary";

			const prevHide = this.hideThinkingBlock;
			const prevLabel = this.hiddenThinkingLabel;
			const prevOverrides = this.thinkingVisibilityOverrides;
			this.hideThinkingBlock = !thinkingActive;
			this.hiddenThinkingLabel = inSummary ? "" : "think";
			if (inSummary && prevOverrides instanceof Map) {
				// Absorb even blocks the user expanded earlier while folded.
				this.thinkingVisibilityOverrides = new Map();
			}
			try {
				origUpdateContent.call(this, message, isStreaming);
			} finally {
				this.hideThinkingBlock = prevHide;
				this.hiddenThinkingLabel = prevLabel;
				if (this.thinkingVisibilityOverrides !== prevOverrides) {
					this.thinkingVisibilityOverrides = prevOverrides;
				}
			}
			if (run && run.state !== "active") state.requestRender(run);
		};

		protoA.render = function (width: number) {
			const info = compInfo.get(this);
			const run = info?.run;
			if (run && info.process) {
				if (run.state === "summary") {
					if (this === run.host) return renderSummary(run, width, "expand");
					return [];
				}
				if (run.state === "expanded" && this === run.host) {
					const header = renderSummary(run, width, "collapse");
					run.headerLines = header.length;
					return [...header, ...origRenderA.call(this, width)];
				}
			}
			return origRenderA.call(this, width);
		};

		if (origHandleMouseA) {
			protoA.handleMouse = function (event: any) {
				const info = compInfo.get(this);
				const run = info?.run;
				if (run && info.process && this === run.host) {
					if (run.state === "summary") {
						if (isLeftClick(event)) {
							run.state = "expanded";
							state.requestRender(run);
							return { handled: true };
						}
						return undefined;
					}
					if (run.state === "expanded") {
						const hl = run.headerLines ?? 1;
						if (isLeftClick(event) && event.y < hl) {
							run.state = "summary";
							state.requestRender(run);
							return { handled: true };
						}
						return origHandleMouseA.call(this, flattenEvent(event, hl));
					}
				}
				return origHandleMouseA.call(this, event);
			};
		}

		// ---- ToolExecutionComponent ----
		const protoT = ToolExecutionComponent.prototype;
		const origUpdateDisplayT = protoT.updateDisplay;
		const origRenderT = protoT.render;
		const origHandleMouseT = protoT.handleMouse;

		if (origUpdateDisplayT) {
			protoT.updateDisplay = function () {
				try {
					registerToolComponent(this);
				} catch {
					// never break rendering
				}
				return origUpdateDisplayT.call(this);
			};
		}

		protoT.render = function (width: number) {
			const info = compInfo.get(this);
			const run = info?.run;
			if (run && info.process) {
				if (run.state === "summary") {
					if (this === run.host) return renderSummary(run, width, "expand");
					return [];
				}
				if (run.state === "expanded" && this === run.host) {
					const header = renderSummary(run, width, "collapse");
					run.headerLines = header.length;
					return [...header, ...origRenderT.call(this, width)];
				}
			}
			return origRenderT.call(this, width);
		};

		if (origHandleMouseT) {
			protoT.handleMouse = function (event: any) {
				const info = compInfo.get(this);
				const run = info?.run;
				if (run && info.process && this === run.host) {
					if (run.state === "summary") {
						if (isLeftClick(event)) {
							run.state = "expanded";
							state.requestRender(run);
							return { handled: true };
						}
						return undefined;
					}
					if (run.state === "expanded") {
						const hl = run.headerLines ?? 1;
						if (isLeftClick(event) && event.y < hl) {
							run.state = "summary";
							state.requestRender(run);
							return { handled: true };
						}
						return origHandleMouseT.call(this, flattenEvent(event, hl));
					}
				}
				return origHandleMouseT.call(this, event);
			};
		}
	} catch {
		// Internal modules unavailable; degrade gracefully.
	}

	return state;
}

const g = globalThis as any;
if (!g[GLOBAL_KEY]) {
	g[GLOBAL_KEY] = createState();
}
const S: CollapseState = g[GLOBAL_KEY];

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		try {
			ctx.ui.setHiddenThinkingLabel("think");
		} catch {
			// ignore
		}
		if (S.isBundled) {
			try {
				ctx.ui.notify(
					"折叠过程需要非打包启动：请用 ~/.pi/agent/bin/pi（已在 PATH 中抢先）运行 pi",
					"warning",
				);
			} catch {
				// ignore
			}
		}
		S.current = null;
	});

	pi.on("agent_start", async () => {
		S.startRun();
	});
}
