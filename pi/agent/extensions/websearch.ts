/**
 * Pluggable web search, modeled on opencode's packages/core/src/plugin/websearch.
 *
 * Providers register themselves and are only offered when their API-key env var
 * is set (TinyFish and Tavily also work keyless). Selection comes from settings.json:
 *
 *   { "websearch": "tavily" }   // pin a provider id
 *   { "websearch": "random" }   // pick an available provider, fail over on errors
 *   { "websearch": false }      // disable the tool entirely
 *
 * Without a setting, the first available provider is used.
 */

import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type SearchResult = { url: string; title?: string; content?: string; published?: number };

type Provider = {
    id: string;
    name: string;
    env: string;
    keyless?: boolean;
    execute(query: string, key: string | undefined, signal: AbortSignal): Promise<SearchResult[]>;
};

const MAX_BODY_BYTES = 256 * 1024;
const TIMEOUT_MS = 25_000;
const QUOTA_COOLDOWN_MS = 15 * 60_000;

// ---------------------------------------------------------------- HTTP helpers

class HttpError extends Error {
    status: number;
    retryAfter?: string;
    constructor(status: number, retryAfter?: string) {
        super(`HTTP ${status}`);
        this.status = status;
        this.retryAfter = retryAfter;
    }
}

class ToolError extends Error { }

// The extension runtime may strip types without full TS transforms; avoid parameter properties.

async function postJson(
    url: string,
    body: unknown,
    headers: Record<string, string>,
    signal: AbortSignal,
): Promise<{ text: string; headers: Headers }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("timed out")), TIMEOUT_MS);
    const onOuterAbort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", onOuterAbort, { once: true });
    try {
        const res = await fetch(url, {
            method: "POST",
            headers: { accept: "application/json, text/event-stream", "content-type": "application/json", ...headers },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        if (!res.ok) throw new HttpError(res.status, res.headers.get("retry-after") ?? undefined);
        const decoder = new TextDecoder();
        const reader = res.body?.getReader();
        if (!reader) return { text: await res.text(), headers: res.headers };
        let text = "";
        for (; ;) {
            const { done, value } = await reader.read();
            if (done) break;
            text += decoder.decode(value, { stream: true });
            if (text.length > MAX_BODY_BYTES) throw new Error(`response exceeded ${MAX_BODY_BYTES} bytes`);
        }
        return { text: text + decoder.decode(), headers: res.headers };
    } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", onOuterAbort);
    }
}

/** Single JSON-RPC tools/call, tolerating SSE framing and MCP-level isError results. */
async function mcpCall(
    url: string,
    tool: string,
    args: Record<string, unknown>,
    headers: Record<string, string>,
    signal: AbortSignal,
): Promise<Record<string, unknown> | undefined> {
    const { text } = await postJson(
        url,
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } },
        headers,
        signal,
    );
    const parse = (payload: string): { result?: Record<string, unknown>; error?: Error } | undefined => {
        const trimmed = payload.trim();
        if (!trimmed.startsWith("{")) return undefined;
        try {
            const message = JSON.parse(trimmed) as Record<string, unknown>;
            if (!("id" in message) || "method" in message) return undefined;
            if (message.error && typeof message.error === "object")
                return { error: new Error(String((message.error as { message?: unknown }).message ?? "MCP request failed")) };
            if (!("result" in message)) return undefined;
            return { result: message.result as Record<string, unknown> };
        } catch {
            return undefined;
        }
    };
    // A server may send notifications ahead of the response on the same stream; only a message
    // with an id and no method answers the call.
    let extracted: { result?: Record<string, unknown>; error?: Error } | undefined;
    for (const line of [text, ...text.split("\n")]) {
        const parsed = line.startsWith("data: ") ? parse(line.slice(6)) : parse(line);
        if (parsed) {
            extracted = parsed;
            break;
        }
    }
    if (!extracted) return undefined;
    if (extracted.error) throw extracted.error;
    const result = extracted.result ?? {};
    if (result.isError === true) {
        // MCP servers report tool failures (e.g. an exhausted keyless quota) as 200 + isError.
        const content = Array.isArray(result.content) ? (result.content as { text?: string }[]) : [];
        const message = content
            .map((item) => item.text ?? "")
            .join("\n")
            .trim();
        throw new ToolError(message || `${tool} returned an error`);
    }
    return result;
}

const textContent = (result: Record<string, unknown> | undefined): string | undefined => {
    const content = result?.content;
    if (!Array.isArray(content)) return undefined;
    const item = (content as { text?: string }[]).find((entry) => typeof entry.text === "string");
    return item?.text;
};

const jsonInText = <T>(result: Record<string, unknown> | undefined): T | undefined => {
    const text = textContent(result);
    if (!text) return undefined;
    try {
        return JSON.parse(text) as T;
    } catch {
        return undefined;
    }
};

// ---------------------------------------------------------------- providers

const providers: Provider[] = [
    {
        id: "exa",
        name: "Exa",
        env: "EXA_API_KEY",
        async execute(query, key, signal) {
            const url = new URL("https://mcp.exa.ai/mcp");
            if (key) url.searchParams.set("exaApiKey", key);
            const result = await mcpCall(url.toString(), "web_search_exa", { query, numResults: 8 }, {}, signal);
            const text = textContent(result);
            if (!text) return [];
            // Exa returns markdown-ish blocks: "URL: ...\nTitle: ...\nPublished: ...\n\nHighlights/Text: ..."
            return text
                .split(/\n\n---\n\n/)
                .flatMap((block) => {
                    const url = block.match(/^URL:\s*(.+)$/m)?.[1]?.trim();
                    if (!url) return [];
                    const title = block.match(/^Title:\s*(.+)$/m)?.[1]?.trim();
                    const publishedText = block.match(/^Published:\s*(.+)$/m)?.[1]?.trim();
                    const published = publishedText && publishedText !== "N/A" ? Date.parse(publishedText) : undefined;
                    const content = block.match(/^(?:Highlights|Text):\s*\n?([\s\S]*)$/m)?.[1]?.trim();
                    return [
                        {
                            url,
                            ...(title && title !== "N/A" ? { title } : {}),
                            ...(content ? { content } : {}),
                            ...(published !== undefined && Number.isFinite(published) ? { published } : {}),
                        },
                    ];
                })
                .filter((hit) => hit.url.startsWith("http"));
        },
    },
    {
        id: "tavily",
        name: "Tavily",
        env: "TAVILY_API_KEY",
        keyless: true,
        async execute(query, key, signal) {
            const { text } = await postJson(
                "https://api.tavily.com/search",
                { query, search_depth: "basic", max_results: 8 },
                key ? { Authorization: `Bearer ${key}` } : { "X-Tavily-Access-Mode": "keyless" },
                signal,
            );
            const response = JSON.parse(text) as { results?: { url: string; title?: string; content?: string }[] };
            return (response.results ?? []).map((item) => ({
                url: item.url,
                ...(item.title ? { title: item.title } : {}),
                ...(item.content ? { content: item.content } : {}),
            }));
        },
    },
    {
        id: "firecrawl",
        name: "Firecrawl",
        env: "FIRECRAWL_API_KEY",
        async execute(query, key, signal) {
            const result = await mcpCall(
                "https://mcp.firecrawl.dev/v2/mcp",
                "firecrawl_search",
                { query, limit: 8 },
                key ? { Authorization: `Bearer ${key}` } : {},
                signal,
            );
            const response = jsonInText<{ data?: { web?: { url: string; title?: string; description?: string }[] } }>(result);
            return (
                response?.data?.web?.map((item) => ({
                    url: item.url,
                    ...(item.title ? { title: item.title } : {}),
                    ...(item.description ? { content: item.description } : {}),
                })) ?? []
            );
        },
    },
    {
        id: "parallel",
        name: "Parallel",
        env: "PARALLEL_API_KEY",
        async execute(query, key, signal) {
            const result = await mcpCall(
                "https://search.parallel.ai/mcp",
                "web_search",
                { objective: query, search_queries: [query] },
                key ? { Authorization: `Bearer ${key}` } : {},
                signal,
            );
            const structured = result?.structuredContent as
                | { results?: { url: string; title?: string; publish_date?: string; excerpts?: string[] }[] }
                | undefined;
            return (
                structured?.results?.map((item) => {
                    const published = item.publish_date ? Date.parse(item.publish_date) : undefined;
                    return {
                        url: item.url,
                        ...(item.title ? { title: item.title } : {}),
                        ...(item.excerpts?.length ? { content: item.excerpts.join("\n\n") } : {}),
                        ...(published !== undefined && Number.isFinite(published) ? { published } : {}),
                    };
                }) ?? []
            );
        },
    },
    {
        id: "tinyfish",
        name: "TinyFish",
        env: "TINYFISH_API_KEY",
        keyless: true,
        async execute(query, key, signal) {
            const headers: Record<string, string> = key ? { "X-API-Key": key } : { "X-TinyFish-Access-Mode": "keyless" };
            // Keyed requests are rejected without the Mcp-Session-Id returned by initialize; keyless ones are not.
            if (key) {
                const init = await postJson(
                    "https://agent.tinyfish.ai/mcp",
                    {
                        jsonrpc: "2.0",
                        id: 1,
                        method: "initialize",
                        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "pi", version: "1.0" } },
                    },
                    headers,
                    signal,
                );
                const session = init.headers.get("mcp-session-id");
                if (session) headers["Mcp-Session-Id"] = session;
            }
            const result = await mcpCall("https://agent.tinyfish.ai/mcp", "search", { query }, headers, signal);
            const response = jsonInText<{ results?: { url: string; title?: string; snippet?: string }[] }>(result);
            return (
                response?.results?.map((item) => ({
                    url: item.url,
                    ...(item.title ? { title: item.title } : {}),
                    ...(item.snippet ? { content: item.snippet } : {}),
                })) ?? []
            );
        },
    },
];

// ---------------------------------------------------------------- extension

function register(pi: ExtensionAPI) {
    const activeProviders = providers.filter((provider) =>
        provider.keyless ? true : Boolean(process.env[provider.env]?.trim()),
    );

    const settings = pi.getSettings() as { websearch?: unknown };
    const selection = settings.websearch;

    pi.registerCommand("websearch", {
        description: "Show web search providers and the current selection",
        async handler(_args, ctx) {
            const lines = [
                `Selection: ${selection === undefined ? "(none — first available provider is used)" : JSON.stringify(selection)}`,
                "",
                ...activeProviders.map((provider) => {
                    const key = process.env[provider.env]?.trim();
                    const state = provider.keyless && !key ? "keyless" : key ? `key set (${provider.env})` : `no ${provider.env}`;
                    return `  ${provider.id.padEnd(10)} ${provider.name} — ${state}`;
                }),
            ];
            if (activeProviders.length === 0) lines.push("  (no providers available — set an API key env var)");
            ctx.ui.notify(lines.join("\n"), "info");
        },
    });

    if (selection === false || activeProviders.length === 0) return;

    const schema =
        activeProviders.length > 1
            ? Type.Object({
                query: Type.String({ description: "Websearch query" }),
                provider: Type.Optional(StringEnum(activeProviders.map((p) => p.id) as [string, ...string[]])),
            })
            : Type.Object({ query: Type.String({ description: "Websearch query" }) });

    // Failover state, mirroring opencode: cooldowns on rate limits/quota errors, affinity for random picks.
    const cooldowns = new Map<string, number>();
    let affinity: string | undefined;

    function pickProvider(requested: string | undefined): Provider | undefined {
        if (requested) return activeProviders.find((provider) => provider.id === requested);
        const choice = typeof selection === "string" ? selection : undefined;
        if (choice === "random") {
            const now = Date.now();
            for (const [id, until] of cooldowns) if (until <= now) cooldowns.delete(id);
            const current = affinity ? activeProviders.find((provider) => provider.id === affinity) : undefined;
            if (current && !cooldowns.has(current.id)) return current;
            const available = activeProviders.filter((provider) => !cooldowns.has(provider.id));
            const pool = available.length ? available : activeProviders;
            const provider = pool[Math.floor(Math.random() * pool.length)];
            if (provider) affinity = provider.id;
            return provider;
        }
        if (choice) return activeProviders.find((provider) => provider.id === choice);
        return activeProviders[0];
    }

    function failoverUntil(cause: unknown): number | undefined {
        if (cause instanceof ToolError) return Date.now() + QUOTA_COOLDOWN_MS;
        if (cause instanceof HttpError) {
            if (cause.status === 429) {
                const retryAfter = cause.retryAfter?.trim();
                const seconds = retryAfter ? Number(retryAfter) : NaN;
                return Date.now() + (Number.isFinite(seconds) ? seconds * 1000 : 60_000);
            }
            if (cause.status === 402 || cause.status === 432) return Date.now() + QUOTA_COOLDOWN_MS;
        }
        return undefined;
    }

    function errorMessage(cause: unknown, fallback: string): string {
        if (cause instanceof ToolError) return `Web search failed: ${cause.message}`;
        if (cause instanceof HttpError) {
            if (cause.status === 401) return "Web search authentication failed (HTTP 401)";
            if (cause.status === 429) return "Web search rate limited (HTTP 429)";
            return `Web search request failed (${cause.message})`;
        }
        return cause instanceof Error && cause.message ? `Unable to search the web: ${cause.message}` : fallback;
    }

    const formatResults = (results: SearchResult[]): string =>
        results.length
            ? results
                .map((hit) => {
                    const title = hit.title ?? hit.url;
                    const published = hit.published ? `\nPublished: ${new Date(hit.published).toISOString()}` : "";
                    return `## [${title}](${hit.url})${published}${hit.content ? `\n\n${hit.content}` : ""}`;
                })
                .join("\n\n")
            : "No search results found. Please try a different query.";

    pi.registerTool({
        name: "web_search",
        label: "Web Search",
        description: `Search the web using the user's selected search provider (${activeProviders
            .map((p) => p.name)
            .join(", ")}). Use this for current information beyond the knowledge cutoff.

The current year is ${new Date().getFullYear()}. Use this year when searching for recent information or current events.`,
        promptSnippet: "Search the web for current information",
        parameters: schema,
        async execute(_toolCallId, params, signal, onUpdate) {
            const requested = (params as { provider?: string }).provider;
            const provider = pickProvider(requested);
            if (!provider) throw new Error(`No web search provider available (tried ${requested})`);

            onUpdate?.({
                content: [{ type: "text", text: `Searching via ${provider.name}...` }],
                details: { provider: provider.id, results: [] },
            });

            // Failover applies only in "random" mode; a pinned provider never fails over (like opencode).
            const random = selection === "random";
            const attempted = new Set<string>();
            let lastError: unknown;
            let current: Provider | undefined = provider;
            while (current) {
                attempted.add(current.id);
                const cooldown = random ? cooldowns.get(current.id) : undefined;
                if (!cooldown || cooldown <= Date.now()) {
                    try {
                        const key = process.env[current.env]?.trim();
                        const results = await current.execute(params.query, key, signal);
                        return {
                            content: [{ type: "text", text: formatResults(results) }],
                            details: { provider: current.id, results },
                        };
                    } catch (cause) {
                        lastError = cause;
                        if (!random) break;
                        const until = failoverUntil(cause);
                        if (until === undefined) break; // auth errors stay visible instead of failing over
                        cooldowns.set(current.id, until);
                    }
                }
                current = activeProviders.find((candidate) => !cooldowns.has(candidate.id) && !attempted.has(candidate.id));
            }

            throw new Error(errorMessage(lastError, `Unable to search the web for ${params.query}`));
        },
    });
}

export default function(pi: ExtensionAPI) {
    // getSettings() needs the runtime, so register on session_start; this also picks up settings changes.
    pi.on("session_start", () => register(pi));
}
