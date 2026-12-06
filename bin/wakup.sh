#!/usr/bin/env bash
# Wake a monitor whose link was dropped by the Omarchy lock blanking the
# display (dpms off -> amdgpu loses HPD on HDMI).
#
# Usage: wakup.sh [connector]     (default: HDMI-A-1)

set -uo pipefail

connector=${1:-HDMI-A-1}
status_path="/sys/class/drm/card1-${connector}/status"

if [[ ! -e $status_path ]]; then
  echo "No such connector: card1-${connector}" >&2
  echo "Available: $(compgen -G '/sys/class/drm/card1-*' | xargs -n1 basename | tr '\n' ' ')" >&2
  exit 2
fi

# Force the GPU to re-probe the port; plain dpms on cannot revive a
# connector the kernel already considers disconnected.
echo detect | sudo tee "$status_path" >/dev/null

# Re-read the outputs so Hyprland picks the monitor back up.
hyprctl reload >/dev/null 2>&1 || true
sleep 1

state=$(cat "$status_path")
printf 'card1-%s: %s\n' "$connector" "$state"
hyprctl monitors -j 2>/dev/null |
  jq -r '.[] | "  \(.name) \(.width)x\(.height) dpms=\(.dpmsStatus)"'

# if [[ $state != connected ]]; then
#   echo >&2
#   echo "Still disconnected: the monitor is not asserting hot-plug." >&2
#   echo "Press its power button / switch input, replug the cable, or reboot:" >&2
#   echo "  sudo reboot" >&2
#   exit 1
# fi
