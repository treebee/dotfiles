/**
 * Open /new sessions with the last-used model instead of the configured default.
 *
 * The active model is persisted to <agent-dir>/last-model.json whenever it
 * changes (model_select) or a session starts (covering resumed sessions, where
 * model_select doesn't fire). On /new (session_start with reason "new"), the
 * saved model is restored via pi.setModel() if it still exists in the registry.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type SavedModel = { provider: string; id: string };

function statePath(): string {
    const agentDir = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
    return join(agentDir, "last-model.json");
}

function save(ctx: ExtensionContext): void {
    if (!ctx.model) return;
    try {
        writeFileSync(statePath(), JSON.stringify({ provider: ctx.model.provider, id: ctx.model.id }));
    } catch {
        // Best effort; a failed write just means /new falls back to the default next time.
    }
}

function load(): SavedModel | undefined {
    try {
        const parsed = JSON.parse(readFileSync(statePath(), "utf8"));
        if (typeof parsed?.provider === "string" && typeof parsed?.id === "string") return parsed;
    } catch {
        // No or corrupt state; fall through to the default model.
    }
    return undefined;
}

export default function (pi: ExtensionAPI) {
    // Remember every explicit model change (the /model command, Ctrl+P cycling).
    pi.on("model_select", async (_event, ctx) => {
        save(ctx);
    });

    pi.on("session_start", async (event, ctx) => {
        // Keep the saved model accurate even when a session is resumed or forked
        // (model_select does not fire on restore).
        save(ctx);

        if (event.reason !== "new") return;
        const last = load();
        if (!last) return;
        const model = ctx.modelRegistry.find(last.provider, last.id);
        if (model && model !== ctx.model) {
            await pi.setModel(model);
        }
    });
}