import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
	chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

async function connect(t, scenario = "normal") {
	const root = mkdtempSync(join(tmpdir(), "herdr-test-"));
	const runtime = join(root, "host");
	const cwd = scenario === "mounted" ? root : join(root, "a project 'with spaces'");
	mkdirSync(runtime);
	mkdirSync(cwd, { recursive: true });
	for (const name of ["herdr-worker.ts", "herdr-mcp.mjs"]) {
		copyFileSync(join(import.meta.dirname, "..", name), join(runtime, name));
	}
	symlinkSync(join(import.meta.dirname, "..", "node_modules"), join(runtime, "node_modules"));
	writeFileSync(join(runtime, "index.ts"), `export default (_, ready) => {
		if (process.env.SCENARIO !== 'no-vm') ready({ id: 'guest' });
	}`);
	copyFileSync(join(import.meta.dirname, "fake-herdr.mjs"), join(runtime, "herdr.mjs"));
	chmodSync(join(runtime, "herdr.mjs"), 0o700);
	symlinkSync("herdr.mjs", join(runtime, "herdr"));
	symlinkSync(process.execPath, join(runtime, "node"));
	const child = spawn(process.execPath, [join(runtime, "herdr-mcp.mjs")], {
		cwd, stdio: ["pipe", "pipe", "inherit"],
		// No fallback to a real Herdr binary, even if the fixture fails.
		env: { PATH: runtime, HERDR_ENV: scenario === "outside" ? "" : "1", HERDR_PANE_ID: "w7:p3", SCENARIO: scenario },
	});
	const exited = once(child, "exit");
	t.after(async () => {
		child.stdin.end();
		await exited;
		rmSync(root, { recursive: true, force: true });
	});
	const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
	let seq = 0;
	async function request(method, params) {
		const id = method.startsWith("notifications/") ? undefined : ++seq;
		child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n");
		if (!id) return;
		const reply = JSON.parse((await lines.next()).value);
		assert.equal(reply.id, id);
		assert.equal(reply.error, undefined);
		return reply.result;
	}
	await request("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
	await request("notifications/initialized", {});
	const tools = await request("tools/list", {});
	assert.deepEqual(tools.tools.map(tool => tool.name).sort(), ["close", "list", "result", "spawn"]);
	return {
		runtime, cwd,
		call: (name, args = {}) => request("tools/call", { name, arguments: args }),
		calls: () => readFileSync(join(runtime, "calls"), "utf8").trim().split("\n").map(line => JSON.parse(line)),
	};
}

test("host launches only the sandbox worker; task is data, never terminal input", async t => {
	const { call, calls, cwd, runtime } = await connect(t);
	const task = "/quit\n!echo $(not-a-command) 'quoted'\n@file --no-extensions";
	const response = await call("spawn", { task });
	assert.ok(!response.isError, JSON.stringify(response));
	const { id } = response.structuredContent;
	assert.match(id, /^pi-[a-f0-9]{16}$/);
	const [layout, split, start, prompt] = calls();
	assert.deepEqual(layout, ["pane", "layout", "--current"]);
	assert.deepEqual(split, ["pane", "split", "--current", "--direction", "down", "--cwd", cwd, "--no-focus"]);
	assert.deepEqual(start.slice(0, 7), ["agent", "start", id, "--kind", "pi", "--pane", "w7:p42"]);
	const flags = start.slice(start.indexOf("--") + 1);
	for (const flag of ["--no-approve", "--no-extensions", "--no-builtin-tools", "--no-mcp", "--no-session"]) {
		assert.ok(flags.includes(flag));
	}
	assert.equal(flags[flags.indexOf("--extension") + 1], join(runtime, "herdr-worker.ts"));
	assert.deepEqual(prompt, ["agent", "prompt", id, `/herdr-task ${id}`]);
	assert.deepEqual(JSON.parse(readFileSync(join(runtime, "message"))), { task, options: { expandPromptTemplates: false } });
	assert.equal((await call("list")).structuredContent.agents[0].id, id);
	assert.deepEqual((await call("result", { id })).structuredContent,
		{ id, paneId: "w7:p42", vmId: "guest", status: "done", text: "answer" });
	assert.equal((await call("close", { id })).structuredContent.status, "closed");
	assert.deepEqual(calls().at(-1), ["pane", "close", "w7:p42"]);
	assert.equal(existsSync(join(runtime, id)), false);
	assert.ok((await call("close", { id })).isError);
});

test("result waits for a running task's final answer", async t => {
	const { call, runtime } = await connect(t, "running");
	const { id, status } = (await call("spawn", { task: "test" })).structuredContent;
	assert.equal(status, "running");
	assert.equal((await call("result", { id })).structuredContent.status, "running");
	const pending = call("result", { id, waitSeconds: 2 });
	await sleep(50);
	const tmp = join(runtime, id, "state.tmp");
	writeFileSync(tmp, JSON.stringify({ status: "done", vmId: "guest", text: "ready" }));
	renameSync(tmp, join(runtime, id, "state.json"));
	assert.equal((await pending).structuredContent.text, "ready");
});

test("outside Herdr the server never invokes the CLI", async t => {
	const { call, runtime } = await connect(t, "outside");
	assert.match((await call("spawn", { task: "test" })).content[0].text, /inside a Herdr pane/);
	assert.equal(existsSync(join(runtime, "calls")), false);
});

test("refuses to spawn from a workspace containing the trusted runtime", async t => {
	const { call, runtime } = await connect(t, "mounted");
	assert.match((await call("spawn", { task: "test" })).content[0].text, /outside the mounted project/);
	assert.equal(existsSync(join(runtime, "calls")), false);
});

test("invalid arguments and unrelated targets never invoke the CLI", async t => {
	const { call, runtime } = await connect(t);
	assert.ok((await call("spawn", { task: "test", cwd: "/" })).isError);
	assert.ok((await call("spawn", { task: "  " })).isError);
	assert.ok((await call("spawn", { task: "text\x1b[0m" })).isError);
	assert.ok((await call("close", { id: "pi-1234567890abcdef" })).isError);
	assert.ok((await call("result", { id: "../../elsewhere" })).isError);
	assert.ok((await call("close", { id: "w7:p3" })).isError);
	assert.equal(existsSync(join(runtime, "calls")), false);
});

for (const scenario of ["busy", "no-vm"]) {
	test(`failed startup (${scenario}) releases only the fresh pane and never submits a task`, async t => {
		const { call, calls, runtime } = await connect(t, scenario);
		const response = await call("spawn", { task: "test" });
		assert.ok(response.isError);
		if (scenario === "no-vm") assert.match(response.content[0].text, /Gondolin/);
		assert.equal(existsSync(join(runtime, "message")), false);
		assert.deepEqual(calls().at(-1), ["pane", "close", "w7:p42"]);
		assert.deepEqual((await call("list")).structuredContent.agents, []);
	});
}

test("a moved agent is detached without closing any pane", async t => {
	const { call, calls } = await connect(t, "moved");
	const { id } = (await call("spawn", { task: "test" })).structuredContent;
	assert.equal((await call("close", { id })).structuredContent.status, "detached");
	assert.deepEqual(calls().at(-1), ["agent", "get", id]);
});
