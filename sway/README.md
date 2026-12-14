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

Waybar is started by Sway itself. `sway/session` only tells systemd the new
display and starts the GTK settings portal; it is not the bar process, because
a stuck `systemctl` call there kept Waybar from ever launching. On logout the
same script stops the portal frontend first. SwayNC is that user service, not
a second process started beside it.

Put a dark wallpaper at `~/Pictures/background.jpg` or leave it absent for a
solid Mocha desktop. Waybar is transparent. For a solid bar, change the
`window#waybar` background to `@base` in `waybar/style.css`.

## Test in Boxery

Create a dedicated **headless** Ubuntu 24.04 VM. This skips Boxery's XFCE and
TigerVNC image. Sway itself manages a 1600×1000 virtual display (`HEADLESS-1`).
XWayland is for X11 clients like Ubuntu's Rofi, not for running Sway.

If you already have an XFCE VM called `sway`, leave it alone. Starting it again
won't change its image. Use a fresh name like `sway-native`:

```sh
boxery new sway-native --headless --shape small
boxery sync sway-native
boxery run sway-native boxery/sway setup
boxery/sway view sway-native
```

Or, from an agent started in this checkout, use the `boxery-vm` MCP tools:

```text
vm_manage {"action":"new","vm":"sway-native","shape":"small","headless":true}
vm_sync   {"vm":"sway-native"}
vm_bash   {"vm":"sway-native","command":"boxery/sway setup","timeout":600}
```

`setup` installs the packages and configs, enables user lingering and starts
`boxery-sway.service`. Sway starts automatically on subsequent VM boots
(`boxery start sway-native`). The guest uses Foot for Ghostty and disables
locking because the account has no password. Hardware modules may be absent.

**Interactive use:** run `boxery/sway view [VM [HOST]]` on the host with
TigerVNC's `vncviewer` installed (defaults: `sway-native`, `local`). It forwards
WayVNC's private Unix socket over SSH. Closing the viewer leaves Sway running.
Boxery's `desktop`, `vm_screenshot`, `vm_key`, `vm_click` and browser tools
require its own desktop image and don't work on headless VMs.

**Edit and check:** edit locally, not in the guest. Sync copies the checkout
including local edits to `~/project`. Run
`boxery sync sway-native && boxery run sway-native boxery/sway check` or:

```text
vm_sync {"vm":"sway-native"}
vm_bash {"vm":"sway-native","command":"boxery/sway check"}
vm_read {"vm":"sway-native","path":"~/.cache/boxery-sway/desktop.png"}
vm_read {"vm":"sway-native","path":"~/.cache/boxery-sway/rofi.png"}
```

`check` validates the configs, restarts Sway, waits for Waybar and WayVNC,
then sends `Alt+D` and verifies Rofi's app grid. It leaves Rofi open. Both
PNGs and `sway.log` live in `~/.cache/boxery-sway/` in the guest.

Other guest commands via `vm_bash` or `boxery run sway-native`:

```sh
boxery/sway start                   # restart with the synced config, without opening Rofi
boxery/sway msg -p -t get_tree       # inspect windows
boxery/sway run wtype -k Escape     # send a key to Sway
boxery/sway run grim /tmp/view.png  # capture the current desktop without restarting
boxery/sway stop                    # stop Sway until start or the next VM boot
```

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
- **Brightness:** scroll to adjust. SwayNC's slider uses `amdgpu_bl1`. On
  another machine, check `ls /sys/class/backlight` and set
  `widget-config.backlight.device` in `swaync/config.json`.
- **CPU:** click for CPU, memory and temperature details in `btop`.
- **Spotify:** click to play/pause, scroll for next/previous.
- **Tasks:** `~/bin/todos.py add "Review PR"`; click to cycle, right-click to remove.
