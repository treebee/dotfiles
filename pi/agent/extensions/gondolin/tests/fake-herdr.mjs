#!/usr/bin/env node
// A fresh CLI process per invocation, just like Herdr. The prompt path runs
// the actual worker against a minimal Pi event API, without a model or QEMU.
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const [group, verb, id, prompt] = args;
const dir = import.meta.dirname;
const paneId = "w7:p42";
const agent = { name: id, terminal_id: "term2", pane_id: paneId, agent: "pi" };
appendFileSync(join(dir, "calls"), JSON.stringify(args) + "\n");

let result;
switch (`${group} ${verb}`) {
	case "pane layout":
		result = { layout: { panes: [{ pane_id: "w7:p3", rect: { width: 80, height: 45 } }] } };
		break;
	case "pane split":
		result = { pane: { pane_id: paneId } };
		break;
	case "agent start":
		if (process.env.SCENARIO === "busy") process.exit(1);
		result = { agent };
		break;
	case "agent prompt": {
		const { default: worker } = await import("./herdr-worker.ts");
		const events = {};
		const commands = {};
		worker({
			on: (key, fn) => { events[key] = fn; },
			registerCommand: (key, cmd) => { commands[key] = cmd; },
			sendUserMessage(task, options) {
				writeFileSync(join(dir, "message"), JSON.stringify({ task, options }));
				events.agent_start();
				if (process.env.SCENARIO === "running") return;
				events.message_end({ message: { role: "assistant", stopReason: "stop", content: [
					{ type: "thinking", thinking: "private" }, { type: "text", text: "answer" },
				] } });
				events.agent_settled({ aborted: false });
			},
		});
		process.env.HERDR_PANE_ID = paneId;
		const [command, key] = prompt.slice(1).split(" ");
		await commands[command].handler(key, { model: {}, isIdle: () => true });
		result = { agent };
		break;
	}
	case "agent get":
		if (process.env.SCENARIO === "moved") agent.pane_id = "w8:p1";
		result = { agent };
		break;
	case "pane close":
		result = { ok: true };
		break;
	default: throw new Error(`Unexpected operation: ${group} ${verb}`);
}
console.log(JSON.stringify({ result }));
