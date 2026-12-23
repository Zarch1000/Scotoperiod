#!/bin/sh
# Installs out/ScotoperiodSetup.sh into an empty home, runs the app on a virtual screen, and removes it.
# Needs xvfb, xrandr, dbus and what the installer needs. Touches nothing of the person who runs it.
set -eu
cd "$(dirname "$0")/.."
dbus-run-session -- python3 linux/test_screens.py

home=$(mktemp -d)
export HOME="$home"
unset WAYLAND_DISPLAY XDG_CONFIG_HOME XDG_DATA_HOME DBUS_SESSION_BUS_ADDRESS
export XDG_SESSION_TYPE=x11 GSETTINGS_BACKEND=memory
sh out/ScotoperiodSetup.sh
app="$HOME/.local/bin/scotoperiod"
command -v desktop-file-validate >/dev/null && desktop-file-validate "$HOME"/.local/share/applications/*.desktop

cat > "$HOME/session.sh" <<'SESSION'
set -eu
gamma() { xrandr --verbose | awk '/Gamma:/ {print $2; exit}'; }
wait_for() { for _ in $(seq 60); do if eval "$1"; then return 0; fi; sleep 0.5; done; echo "Never happened: $1"; xrandr --verbose | head -20; exit 1; }

echo "The page loads and the screen takes a color:"
"$app" --check | tee "$HOME/check.json"
grep -q '"page": true, "screen": "XScreen", "color": \[1.*0.6, 0.2\], "blocked": false, "hotkey": true' "$HOME/check.json"
[ "$(gamma)" = 1.0:1.0:1.0 ] || { echo "Not put back: $(gamma)"; exit 1; }

echo "A saved light, pausing, and quitting:"
echo 300 > "$HOME/.config/scotoperiod/nits.txt"
cat > "$HOME/.config/scotoperiod/state.json" <<'STATE'
{"home":{"name":"Test","latitude":40,"longitude":-75,"timezone":null,"age":35},"light":{"auto":false,"edited":{"t":true,"b":true},"points":{"t":[{"t":600,"u":0}],"b":[{"t":600,"u":0.5}]},"paused":false}}
STATE
"$app" --tray &
wait_for '[ "$(gamma)" != 1.0:1.0:1.0 ]'
sleep 2; echo "tinted: $(gamma)"
"$app" --pause; wait_for '[ "$(gamma)" = 1.0:1.0:1.0 ]'; echo paused
"$app" --pause; wait_for '[ "$(gamma)" != 1.0:1.0:1.0 ]'; echo resumed
sh out/ScotoperiodSetup.sh | grep Updated    # an update reopens it
wait_for '[ "$(gamma)" != 1.0:1.0:1.0 ]'; echo "updated while running"
"$app" --quit; wait_for '[ "$(gamma)" = 1.0:1.0:1.0 ]'; echo quit
SESSION
export app
xvfb-run -a -s '-screen 0 1440x900x24' dbus-run-session -- sh "$HOME/session.sh"

sh out/ScotoperiodSetup.sh --uninstall
left=$(find "$HOME" -name '*coto*' ! -path '*/.config/scotoperiod*')
[ -z "$left" ] || { echo "Left behind: $left"; exit 1; }
rm -rf "$home"
echo 'All good.'
