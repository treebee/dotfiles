# Sway on Ubuntu

From the dotfiles root on the work laptop (Ubuntu 24.04 or newer):

```sh
make bootstrap-sway    # Ubuntu packages and Monaspace Nerd Fonts
make install-sway      # Sway, Waybar, Wofi, SwayNC, us-prog and ~/bin/todos.py
sway -C -c ~/.config/sway/config
```

This assumes Ghostty is already installed. The install target replaces symlinks;
move any real config directories you want to keep aside first. Log out and back
into Sway to start the new session services. `Alt+Shift+C` reloads Sway itself.

Put a dark wallpaper at `~/Pictures/background.jpg` or leave it absent for a
solid Mocha desktop. Waybar is transparent. For a solid bar, change the
`window#waybar` background to `@base` in `waybar/style.css`.

## Controls

| Shortcut | Action |
| --- | --- |
| Alt+D / Alt+Shift+D | Applications / run a command |
| Alt+Shift+V | Pick an item from clipboard history, then paste normally |
| Alt+Shift+N | Notification history and quick settings |
| Alt+Shift+G / Print | Save a region / desktop as PNG and copy it |
| Alt+Shift+P | Lock |
| Alt+R | Resize with H/J/K/L or arrows; Escape to finish |

Screenshots go to `~/Pictures/screenshots/`. The session locks after five
minutes and powers down the displays after ten.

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
