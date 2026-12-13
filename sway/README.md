# Sway on Ubuntu

From the dotfiles root on the work laptop (Ubuntu 24.04 or newer):

```sh
make bootstrap-sway    # Ubuntu packages and Monaspace Nerd Fonts
make install-sway      # Sway, Rofi, Waybar, Wofi, SwayNC, us-prog and ~/bin/todos.py
sway -C -c ~/.config/sway/config
```

This assumes Ghostty is already installed. The install target replaces symlinks;
move any real config directories you want to keep aside first. Log out and back
into Sway to start the new session services. `Alt+Shift+C` reloads Sway itself.

Put a dark wallpaper at `~/Pictures/background.jpg` or leave it absent for a
solid Mocha desktop. Waybar is transparent. For a solid bar, change the
`window#waybar` background to `@base` in `waybar/style.css`.

## Test in Boxery

Use a dedicated **desktop** VM (Ubuntu 24.04), not a headless VM. From an
agent started in this checkout, call the `boxery-vm` MCP tools in order:

```text
vm_manage {"action":"new","vm":"sway","shape":"small"}
vm_sync   {"vm":"sway"}
vm_bash   {"vm":"sway","command":"boxery/sway setup","timeout":600}
```

Create and provision it once. If `sway` already exists, use `vm_manage`
with `{"action":"start","vm":"sway"}` instead of `new`. `vm_sync` copies the
checkout, including local edits, to `~/project` in the VM. Edit locally, not
in the guest. After each change:

```text
vm_sync       {"vm":"sway"}
vm_bash       {"vm":"sway","command":"boxery/sway check"}
vm_read       {"vm":"sway","path":"~/.cache/boxery-sway/desktop.png"}
vm_screenshot {"vm":"sway"}
```

`check` validates Sway and `sway/apps.rasi`, restarts the nested session,
waits for Waybar, then presses `Alt+D` and checks for Rofi's app grid.
It leaves Rofi open. Inspect `desktop.png` and `rofi.png` for layout, icons
and colors; both PNGs and `sway.log` live in `~/.cache/boxery-sway/` in the VM.
Use `boxery/sway start` instead to open just the desktop.

- Try `vm_key {"vm":"sway","keys":"Escape"}`, then `vm_click` on the Ubuntu
  icon, or open `boxery desktop sway` on the host for direct control.
- Via `vm_bash`, run `boxery/sway msg -p -t get_tree` to inspect windows or
  `boxery/sway stop` to return to XFCE. `vm_manage {"action":"stop","vm":"sway"}`
  powers down the VM without losing setup.
- With the Boxery CLI, the same edit loop is `boxery sync sway && boxery run sway boxery/sway check`.

The preview runs fullscreen on Boxery's X11 desktop. It uses Foot for Ghostty
and disables locking only inside the preview. Laptop hardware modules may be
absent and XFCE may intercept some shortcuts.

## Test in Lima

From the repo root on Linux, with Lima 2, QEMU, SSH, rsync and `flock` installed:

```sh
lima/sway check                  # validate, run Sway + Waybar, save lima/.state/sway.png
lima/sway check /tmp/desktop.png # choose the screenshot path
lima/sway view                   # interactive window on a Wayland host with waypipe
lima/sway shell                  # Ubuntu shell
lima/sway shell cat sway-test/sway.log
lima/sway stop
```

`check`, `view` and `shell` start the Ubuntu 26.04 VM and sync local edits
automatically. `lima/sway up` does just that setup. First use downloads the
image, packages and fonts. The guest has a disposable copy in `~/sway-test`;
edit the host files and rerun the command. No host directories are mounted.
The VM and its SSH key live in the ignored `lima/.state/` directory. Stop it
before switching between a sandboxed agent and the host.

`check` exits nonzero if Sway validation fails or Waybar fails to start on
the virtual display. Inspect the PNG for layout and icon issues. Session
logs are in `lima/.state/check.log` and `lima/.state/view.log`. Hardware
modules like battery and backlight may be absent. Close the preview window
to end `view`; idle locking is disabled there.

## Controls

| Shortcut | Action |
| --- | --- |
| Alt+D / Alt+Shift+D | Search the app grid / run a command |
| Alt+Shift+V | Pick an item from clipboard history, then paste normally |
| Alt+Shift+N | Notification history and quick settings |
| Alt+Shift+G / Print | Save a region / desktop as PNG and copy it |
| Alt+Shift+P | Lock |
| Alt+R | Resize with H/J/K/L or arrows; Escape to finish |

Screenshots go to `~/Pictures/screenshots/`. The session locks after five
minutes and powers down the displays after ten.

- **Launcher:** click the Ubuntu icon or press `Alt+D`. Type to filter, use
  the arrow keys to select, then press Enter or click an app. Escape closes
  the grid. Rofi uses `sway/apps.rasi` and Papirus icons.
- **Clock:** hover for the calendar; click for the date and week number.
- **Bell:** click for the panel, right-click for Do Not Disturb.
- **Audio:** scroll for volume, click for the mixer, middle-click to mute output,
  right-click to mute the microphone.
- **Network:** click for `nmtui`, right-click for the connection editor.
- **Brightness:** scroll to adjust. If SwayNC's slider is missing, check
  `ls /sys/class/backlight` and set `widget-config.backlight.device` in
  `swaync/config.json` to the device name.
- **CPU:** click for CPU, memory and temperature details in `btop`.
- **Spotify:** click to play/pause, scroll for next/previous.
- **Tasks:** `~/bin/todos.py add "Review PR"`; click to cycle, right-click to remove.
