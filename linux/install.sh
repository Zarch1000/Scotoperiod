#!/bin/sh
# Installs Scotoperiod for the current user, or updates it:
#   sh ScotoperiodSetup.sh
# Remove it again with:
#   sh ScotoperiodSetup.sh --uninstall
#
# linux/pack.mjs puts the app itself at the end of this file. Don't edit ScotoperiodSetup.sh by hand.
set -eu

app="${XDG_DATA_HOME:-$HOME/.local/share}/scotoperiod"
menu="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
id=io.github.zarch1000.Scotoperiod

say() { printf '%s\n' "$*"; }
stop() { say "$*" >&2; exit 1; }

# Everything the app needs from the system. The desktop has most of it already.
ready() {
  /usr/bin/python3 - 2>/dev/null <<'PY'
import gi
gi.require_version('Gtk', '3.0')
try:
    gi.require_version('WebKit2', '4.1')
except ValueError:
    gi.require_version('WebKit2', '4.0')
from gi.repository import Gtk, WebKit2
PY
}

admin() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi
}

add_missing() {
  say 'Installing the web view and tray libraries. Your password may be needed.'
  if command -v apt-get >/dev/null; then
    webkit=gir1.2-webkit2-4.1
    admin apt-get update -qq || true
    apt-cache show "$webkit" >/dev/null 2>&1 || webkit=gir1.2-webkit2-4.0
    admin apt-get install -y python3-gi gir1.2-gtk-3.0 "$webkit"
    admin apt-get install -y gir1.2-ayatanaappindicator3-0.1 || true
  elif command -v rpm-ostree >/dev/null; then
    stop "This system can't be changed while it runs. Run this, restart, then run setup again:
  rpm-ostree install python3-gobject gtk3 webkit2gtk4.1 libayatana-appindicator-gtk3"
  elif command -v dnf >/dev/null; then
    admin dnf install -y python3-gobject gtk3 webkit2gtk4.1
    admin dnf install -y libayatana-appindicator-gtk3 || true
  elif command -v pacman >/dev/null; then
    admin pacman -S --needed --noconfirm python-gobject gtk3 webkit2gtk-4.1 libayatana-appindicator
  elif command -v zypper >/dev/null; then
    admin zypper --non-interactive install python3-gobject python3-gobject-Gdk typelib-1_0-Gtk-3_0 typelib-1_0-WebKit2-4_1
    admin zypper --non-interactive install typelib-1_0-AyatanaAppIndicator3-0_1 || true
  fi
}

install_app() {
  [ "$(uname -s)" = Linux ] || stop 'This installer is for Linux. The README has the ones for Windows and Mac.'
  if ! ready; then
    add_missing
    ready || stop 'Scotoperiod needs Python 3 with PyGObject, GTK 3 and WebKitGTK 4.1. Install them, then run setup again.'
  fi

  fresh="$app.new"
  rm -rf "$fresh"
  mkdir -p "$fresh" "$menu" "$HOME/.local/bin"
  payload | base64 -d | tar -xzf - -C "$fresh"

  running=no
  if [ -x "$app/scotoperiod" ] && "$app/scotoperiod" --quit 2>/dev/null; then
    running=yes
    sleep 1
  fi
  rm -rf "$app"
  mv "$fresh" "$app"

  ln -sf "$app/scotoperiod" "$HOME/.local/bin/scotoperiod"
  cat > "$menu/$id.desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=Scotoperiod
Comment=Ancestral sleep timing, and a screen that dims with it
Exec="$app/scotoperiod"
Icon=$app/scotoperiod.png
Categories=Utility;
Keywords=sleep;blue light;night;screen;brightness;
StartupWMClass=$id
Actions=pause;quit;

[Desktop Action pause]
Name=Pause or resume the light
Exec="$app/scotoperiod" --pause
X-KDE-Shortcuts=Ctrl+Alt+L

[Desktop Action quit]
Name=Quit
Exec="$app/scotoperiod" --quit
ENTRY
  if command -v update-desktop-database >/dev/null; then update-desktop-database -q "$menu" || true; fi
  "$app/scotoperiod" --shortcut on 2>/dev/null || true

  if [ "$running" = yes ]; then
    (setsid "$app/scotoperiod" --tray >/dev/null 2>&1 &)
    say "Updated Scotoperiod to $(cat "$app/version")."
  else
    say "Installed Scotoperiod $(cat "$app/version"). Open it from your apps menu."
  fi
}

case "${1-}" in
  --uninstall)
    [ -f "$app/uninstall.sh" ] || stop "Scotoperiod isn't installed."
    exec sh "$app/uninstall.sh" ;;
  '') ;;
  *) stop 'Usage: sh ScotoperiodSetup.sh [--uninstall]' ;;
esac

payload() { cat <<'PAYLOAD'
@PAYLOAD@
PAYLOAD
}

# Last, so a download that was cut short does nothing at all.
install_app
