#!/bin/sh
# Removes Scotoperiod. Leaves ~/.config/scotoperiod behind, so the home and lines survive a reinstall.
# The braces make the shell read all of this before the file is deleted.
{
  app="${XDG_DATA_HOME:-$HOME/.local/share}/scotoperiod"
  "$app/scotoperiod" --quit 2>/dev/null
  sleep 1
  "$app/scotoperiod" --restore 2>/dev/null
  "$app/scotoperiod" --shortcut off 2>/dev/null
  rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/autostart/scotoperiod.desktop"
  rm -f "${XDG_DATA_HOME:-$HOME/.local/share}/applications/io.github.zarch1000.Scotoperiod.desktop"
  if [ "$(readlink "$HOME/.local/bin/scotoperiod")" = "$app/scotoperiod" ]; then rm -f "$HOME/.local/bin/scotoperiod"; fi
  rm -rf "$app"
  echo 'Removed Scotoperiod.'
  exit
}
