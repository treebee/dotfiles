-- Main modifier: ALT. Every SUPER chord below (and in Omarchy's defaults) is
-- rewritten to ALT when the config loads; see hypr/mainmod.lua for the rules
-- and for how chords that collide with an existing ALT binding are handled.
-- Write bindings with SUPER as usual, or with ALT directly if you prefer.

-- Keep only your personal keybinding overrides here. Add new bindings or
-- unbind defaults before replacing them.

-- See current bindings and descriptions:
--   omarchy menu keybindings --print

-- To disable every Omarchy default binding, set this in
-- ~/.config/hypr/hyprland.lua before require("default.hypr.omarchy"), then add
-- only the bindings you want below:
--   omarchy_default_bindings = false

-- To disable all preinstalled app/webapp bindings, set:
--   omarchy_preinstalled_bindings = false

-- Personal bindings, ported from the pre-Lua config (hypr/bindings.conf).
-- Written with ALT directly: these claim the plain chord, and an Omarchy
-- default that translates onto the same chord moves to ALT + SUPER (or stays
-- on SUPER when ALT + SUPER is taken).

o.bind("ALT + D", "Launch apps", { menu = "apps" })
o.bind("ALT + B", "Browser", { omarchy = "browser" })
o.bind("ALT + SHIFT + B", "Browser (private)", { omarchy = "browser --private" })
o.bind("ALT + F", "File manager", { omarchy = "nautilus" })
o.bind("ALT + M", "Music", { omarchy = "spotify" })
o.bind("ALT + N", "Editor", { omarchy = "editor" })
o.bind("ALT + T", "Activity", { tui = "btop" })
o.bind("ALT + G", "Signal", { omarchy = "signal" })
-- o.bind("ALT + O", "Obsidian", { launch = "obsidian", focus = "^obsidian$" })
-- o.bind("ALT + Y", "YouTube", { webapp = "https://youtube.com/" })
o.bind("ALT + X", "X", { webapp = "https://x.com/" })
o.bind("ALT + R", "Set tablet region", os.getenv("HOME") .. "/dotfiles/bin/hypr-tablet-region")
o.bind("ALT + SHIFT + G", "Screenshot region to png", "slurp | grim -g - \"$HOME/Pictures/screenshots/$(date +'%Y-%m-%d_%H:%M:%S').png\"")

o.bind("ALT + P", "Pin window", hl.dsp.window.pin())
o.bind("ALT + V", "Toggle window floating/tiling", hl.dsp.window.float({ action = "toggle" }))

-- Vim-style focus and window swapping.
o.bind("ALT + H", "Focus on left window", hl.dsp.focus({ direction = "l" }))
o.bind("ALT + J", "Focus on below window", hl.dsp.focus({ direction = "d" }))
o.bind("ALT + K", "Focus on above window", hl.dsp.focus({ direction = "u" }))
o.bind("ALT + L", "Focus on right window", hl.dsp.focus({ direction = "r" }))
o.bind("ALT + SHIFT + H", "Swap window to the left", hl.dsp.window.swap({ direction = "l" }))
o.bind("ALT + SHIFT + J", "Swap window down", hl.dsp.window.swap({ direction = "d" }))
o.bind("ALT + SHIFT + K", "Swap window up", hl.dsp.window.swap({ direction = "u" }))
o.bind("ALT + SHIFT + L", "Swap window to the right", hl.dsp.window.swap({ direction = "r" }))

-- Add a new binding.
-- o.bind("SUPER + SHIFT + R", "SSH", "alacritty -e ssh your-server")

-- Change an existing binding by unbinding it first, then binding the key again.
-- This example changes SUPER+SPACE from the launcher to the Omarchy root menu.
-- hl.unbind("SUPER + SPACE")
-- o.bind("SUPER + SPACE", "Omarchy menu", "omarchy-menu toggle root")

-- Disable a default binding without replacing it.
-- hl.unbind("SUPER + SHIFT + B")

-- Logitech MX Keys examples:
-- o.bind("SUPER + SHIFT + S", nil, "omarchy-capture-screenshot")
-- o.bind("SUPER + H", nil, "voxtype record toggle")
-- o.bind("SUPER + PERIOD", nil, "omarchy-shell shell toggle omarchy.emojis")
