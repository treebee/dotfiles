/** Host-only, stdio MCP. The calling Pi process supplies cwd and Herdr context. */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";

const exec = promisify(execFile);
const runtime = import.meta.dirname;
const cwd = process.cwd();
const parent = process.env.HERDR_PANE_ID;
const jobs = new Map();

async function herdr(args, { signal, timeout = 5000 } = {}) {
	if (process.env.HERDR_ENV !== "1" || !parent) {
		throw new Error("Start the parent Pi session inside a Herdr pane on the host.");
	}
	const { stdout } = await exec("herdr", args, { timeout, signal });
	const { result, error } = JSON.parse(stdout);
	if (!result) throw new Error(error?.message ?? "Missing Herdr result");
	return result;
}

// A pane can outlive its agent, and a name can be reused after a move or exit.
async function stillOwned(job, signal) {
	try {
		const { agent } = await herdr(["agent", "get", job.id], { signal });
		return agent.name === job.id && agent.pane_id === job.paneId && agent.terminal_id === job.terminalId;
	} catch (error) {
		// Herdr reports API errors as JSON on stderr. Transport failures are
		// not evidence that the agent exited.
		let code;
		try { code = JSON.parse(error.stderr).error.code; } catch { throw error; }
		if (code === "agent_not_running" || code === "agent_not_found") return false;
		throw error;
	}
}

function state(job) {
	try {
		return JSON.parse(readFileSync(join(job.dir, "state.json"), "utf8"));
	} catch (error) {
		if (error.code === "ENOENT") return { status: "starting" };
		throw error;
	}
}

async function waitForChange(job, status, ms, signal) {
	const deadline = Date.now() + ms;
	while (jobs.has(job.id)) {
		const current = state(job);
		if (current.status !== status || Date.now() >= deadline) return current;
		await sleep(200, undefined, { signal });
	}
	throw new Error("Subagent closed");
}

function forget(job) {
	jobs.delete(job.id);
	rmSync(job.dir, { recursive: true, force: true });
}

// A reconnect has no authority over the previous session's panes. Leave them
// available to the user, but remove any private task/result files on exit.
process.on("exit", () => { for (const job of jobs.values()) forget(job); });

async function spawn(task, signal) {
	if (!relative(cwd, runtime).startsWith(`..${sep}`)) {
		throw new Error("The host runtime must be outside the mounted project. Start Pi in a project directory.");
	}
	if (jobs.size >= 4) throw new Error("Close a subagent first (maximum four per parent).");
	const id = `pi-${randomBytes(8).toString("hex")}`;
	const job = { id, dir: join(runtime, id) };
	mkdirSync(job.dir, { mode: 0o700 });
	jobs.set(id, job);
	try {
		const { layout } = await herdr(["pane", "layout", "--current"], { signal });
		const rect = layout.panes.find(p => p.pane_id === parent)?.rect;
		const direction = rect && rect.width < 3 * rect.height ? "down" : "right";
		const { pane } = await herdr([
			"pane", "split", "--current", "--direction", direction, "--cwd", cwd, "--no-focus",
		], { signal });
		if (!pane?.pane_id || pane.pane_id === parent || layout.panes.some(p => p.pane_id === pane.pane_id)) {
			throw new Error("Herdr did not return a new pane ID");
		}
		job.paneId = pane.pane_id;
		const { agent } = await herdr([
			"agent", "start", id, "--kind", "pi", "--pane", job.paneId, "--timeout", "45000", "--",
			"--no-approve", "--no-extensions", "--no-mcp", "--no-builtin-tools", "--no-session",
			"--no-context-files", "--no-skills", "--no-prompt-templates", "--no-themes",
			"--extension", join(runtime, "herdr-worker.ts"),
		], { signal, timeout: 50000 });
		if (agent?.name !== id || agent.pane_id !== job.paneId || !agent.terminal_id) {
			throw new Error("Herdr did not start the expected Pi agent");
		}
		job.terminalId = agent.terminal_id;
		// Only a generated ID reaches the terminal. The worker checks its cwd,
		// pane and VM before submitting the original text to Pi as a message.
		writeFileSync(join(job.dir, "task.json"), JSON.stringify({ cwd, paneId: job.paneId, task }), { mode: 0o600 });
		await herdr(["agent", "prompt", id, `/herdr-task ${id}`], { signal });
		const started = await waitForChange(job, "starting", 15000, signal);
		if (!started.vmId) throw new Error(started.text || "No Gondolin acknowledgement from Pi");
		job.started = true;
		return { id, paneId: job.paneId, ...started };
	} catch (error) {
		forget(job);
		try {
			if (job.paneId && (!job.terminalId || await stillOwned(job))) {
				await herdr(["pane", "close", job.paneId]);
			}
		} catch {
			throw new Error(`${error.message}. Check leftover pane ${job.paneId} on the host.`);
		}
		throw error;
	}
}

function owned(id) {
	const job = jobs.get(id);
	if (!job?.started) throw new Error("Unknown subagent for this connection");
	return job;
}

function response(value) {
	return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
}

serveStdio(() => {
	const server = new McpServer({ name: "herdr", version: "1.0.0" });
	const id = z.string().regex(/^pi-[a-f0-9]{16}$/).describe("Subagent ID returned by spawn on this connection");
	// Pi renders user messages in the pane. Allow multiline text but not terminal controls.
	const task = z.string().max(65536).regex(/\S/).refine(text => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(text),
		"Task contains terminal control characters");
	server.registerTool("spawn", {
		description: "Start a Pi subagent in a background Herdr pane on the host. Its own Gondolin VM shares the writable /workspace project. Use result to collect its answer, then close when finished.",
		inputSchema: z.strictObject({ task }),
	}, async ({ task }, ctx) => response(await spawn(task, ctx.mcpReq.signal)));

	server.registerTool("list", {
		description: "List only this connection's subagents and their task states.",
		inputSchema: z.strictObject({}),
	}, () => response({ agents: Array.from(jobs.values(), job => ({
		id: job.id, paneId: job.paneId, status: state(job).status,
	})) }));

	server.registerTool("result", {
		description: "Get a task's state and final reply. Optionally wait up to 30 seconds; poll again if running.",
		inputSchema: z.strictObject({ id, waitSeconds: z.number().int().min(0).max(30).optional() }),
	}, async ({ id, waitSeconds = 0 }, ctx) => {
		const job = owned(id);
		const result = await waitForChange(job, "running", waitSeconds * 1000, ctx.mcpReq.signal);
		if (result.status === "running" && !await stillOwned(job, ctx.mcpReq.signal)) {
			return response({ id, status: "lost", text: "Subagent exited or moved. Use close to forget it." });
		}
		return response({ id, paneId: job.paneId, ...result });
	});

	server.registerTool("close", {
		description: "Close a subagent pane and discard its result. This also stops unfinished work.",
		inputSchema: z.strictObject({ id }),
	}, async ({ id }, ctx) => {
		const job = owned(id);
		const live = await stillOwned(job, ctx.mcpReq.signal);
		if (live) await herdr(["pane", "close", job.paneId], { signal: ctx.mcpReq.signal });
		forget(job);
		return response({ id, status: live ? "closed" : "detached" });
	});
	return server;
});
