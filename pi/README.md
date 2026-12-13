# Pi with Gondolin

[The extension](agent/extensions/gondolin/index.ts) is based on the Gondolin example bundled with **Pi 1.10.0**, with a host environment allowlist and a VM-ready callback for Herdr workers.

## Setup

With Pi, Node.js 23.6+, npm and QEMU installed, run `make install-pi` from the dotfiles root.

Check `pi --version` in the project where you'll run Pi. If you use mise, `mise exec pi@1.10.0 -- pi` starts the tested version for one session without changing your default.

The installer links `extensions/`, `skills/`, `themes/`, `settings.json`, `keybindings.json` and `mcp.json` into `~/.pi/agent/` without replacing existing configuration. Credentials, sessions, `models.json` and npm state stay local. If `~/.pi/agent` itself is an old symlink, migrate it to a real directory first.

## Herdr subagents

1. On the **host**, run `make install-pi` after reviewing the changes. This also installs a private copy of the [stdio MCP server](agent/extensions/gondolin/herdr-mcp.mjs), [worker](agent/extensions/gondolin/herdr-worker.ts), Gondolin extension and dependencies in `~/.pi/agent/herdr-mcp/`. Re-run the installer after updating them. Children never import the extension from the writable checkout.
2. Start `pi` in a project directory inside Herdr. Use a Herdr version with `pane layout`, `pane split` and `agent start --kind pi`. The host pane shell must resolve `pi` to a compatible installation. Check `/mcp` for `herdr`. No separate daemon, guest socket or network port is needed.
3. Try: **“Spawn a Herdr subagent to run `pwd` and check whether `HERDR_ENV` is set. Collect its reply and close it.”** Expect `/workspace` and an unset variable. The **host** server checks `HERDR_ENV=1` and `HERDR_PANE_ID`; the guest shouldn't have either.

The parent can call `mcp__herdr__spawn({task})`, `mcp__herdr__list({})`, `mcp__herdr__result({id, waitSeconds: 30})` and `mcp__herdr__close({id})`. Poll `result` while `running`. Each connection owns at most four background panes. `close` stops unfinished work and discards the result. Close finished workers to release their VMs. Disconnecting or reloading the parent leaves the panes under manual control; a new connection cannot manage them.

Each child is an interactive host Pi with a fresh Gondolin VM, **not** a copy of the parent's guest filesystem. Only the writable project mount is shared; coordinate concurrent edits. Child Pi uses the host's default model, with project configuration, other extensions, built-in host tools and MCP disabled. The server accepts task text, not commands, launch flags, paths or arbitrary pane IDs. Only a generated ID goes through the terminal. The worker checks the pane, working directory and VM readiness before sending the task to Pi, then returns the final reply rather than terminal scrollback.

Run `npm test --prefix pi/agent/extensions/gondolin` to exercise the stdio protocol with a fake Herdr CLI and Pi runtime.

## Sandbox boundaries

Start `pi` **in the project directory**. Pi discovers the extension automatically. Use `/gondolin` to check the mount and `!pwd` to verify `/workspace`.

- The launch directory is mounted **read-write**, including ignored and untracked files. Edits and deletions are immediate. Keep secrets outside the mounted directory. When working in this repo, review changes to `pi/agent/extensions/` and `pi/agent/mcp.json` before reloading Pi: that code runs on the host.
- `HOST_ENV_ALLOWLIST` forwards only `LANG`, `LC_ALL`, `LC_CTYPE`, `TZ`, `TERM` and `COLORTERM` to sandboxed Bash, `!` and `!!` commands. The VM supplies its own `HOME` and `PATH`. Preserve the allowlist when updating the example.
- Gondolin's default networking is enabled. Pi, MCP servers and other extensions run on the host and are not restricted by the guest allowlist.
