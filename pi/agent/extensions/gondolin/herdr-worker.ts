/** Explicit entry point for a Herdr child. Not auto-loaded in the parent. */
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import gondolin from "./index.ts";

export default function (pi: ExtensionAPI) {
	let vmId: string | undefined;
	let job: string | undefined;
	let reply: { status: string; text?: string } | undefined;

	gondolin(pi, (vm) => { vmId = vm.id; });

	// The server can disconnect while a child is working. Never recreate its
	// private directory. Rename so the reader only ever sees a complete record.
	function publish(state: { status: string; text?: string }) {
		if (!job) return;
		if (existsSync(job)) {
			const tmp = join(job, "state.tmp");
			writeFileSync(tmp, JSON.stringify({ vmId, ...state }), { mode: 0o600 });
			renameSync(tmp, join(job, "state.json"));
		}
		if (state.status !== "running") job = undefined;
	}

	pi.registerCommand("herdr-task", {
		description: "Accept a delegation from the host Herdr MCP server",
		handler: async (id, ctx) => {
			if (job || !/^pi-[a-f0-9]{16}$/.test(id)) return;
			const dir = join(import.meta.dirname, id);
			const request = join(dir, "task.json");
			const { cwd, paneId, task } = JSON.parse(readFileSync(request, "utf8"));
			if (paneId !== process.env.HERDR_PANE_ID || cwd !== process.cwd()) return;
			unlinkSync(request);
			job = dir;
			// Pi reports session_start errors but can still open the TUI. Never
			// treat Herdr's interactive readiness as proof that the VM started.
			if (!vmId) return publish({ status: "failed", text: "Gondolin VM did not start." });
			if (!ctx.model || !ctx.isIdle()) return publish({ status: "failed", text: "Pi is not ready." });
			// Programmatic input: no terminal escapes, @file, ! or /command dispatch.
			pi.sendUserMessage(task, { expandPromptTemplates: false });
		},
	});

	pi.on("agent_start", () => publish({ status: "running" }));
	pi.on("message_end", ({ message }) => {
		if (!job || message.role !== "assistant") return;
		reply = {
			status: message.stopReason === "stop" ? "done" : "failed",
			text: message.content.filter((part) => part.type === "text").map((part) => part.text).join("\n"),
		};
	});
	pi.on("agent_settled", ({ aborted }) => {
		publish(aborted ? { status: "aborted" } : reply ?? { status: "failed" });
	});
	pi.on("session_shutdown", () => publish({ status: "aborted" }));
}
