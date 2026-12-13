# Pi with Gondolin

[The extension](agent/extensions/gondolin/index.ts) matches the Gondolin example bundled with **Pi 1.10.0**, except for a host environment allowlist.

## Setup

With Pi, Node.js 23.6+, npm and QEMU installed, run `make install-pi` from the dotfiles root.

Check `pi --version` in the project where you'll run Pi. If you use mise, `mise exec pi@1.10.0 -- pi` starts the tested version for one session without changing your default.

The installer links only `extensions/`, `skills/`, `themes/`, `settings.json`, `keybindings.json` and `mcp.json` into `~/.pi/agent/`. Credentials, sessions, `models.json` and npm state stay local. If `~/.pi/agent` itself is an old symlink, migrate it to a real directory first. The installer won't overwrite existing files.

## Sandbox boundaries

Start `pi` **in the project directory**. Pi discovers the extension automatically. Use `/gondolin` to check the mount and `!pwd` to verify `/workspace`.

- The launch directory is mounted **read-write**, including ignored and untracked files. Edits and deletions are immediate. Keep secrets outside the mounted directory. When working in this repo, review changes to `pi/agent/extensions/` before reloading Pi: that code runs on the host.
- `HOST_ENV_ALLOWLIST` forwards only `LANG`, `LC_ALL`, `LC_CTYPE`, `TZ`, `TERM` and `COLORTERM` to sandboxed Bash, `!` and `!!` commands. The VM supplies its own `HOME` and `PATH`. Preserve the allowlist when updating the example.
- Gondolin's default networking is enabled. Pi, MCP servers and other extensions run on the host and are not restricted by the guest allowlist.
