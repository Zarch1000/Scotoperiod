#!/bin/sh
# Builds out/ScotoperiodSetup.dmg from the page in dist. Needs a Mac with Apple's command line tools.
# GitHub runs this after every push, so nobody has to own a Mac.
set -eu
cd "$(dirname "$0")/.."
version=$(node -p 'require("./package.json").version')
work=out/mac
app="$work/disk/Scotoperiod.app"
rm -rf "$work"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$work/icon.iconset"

for cpu in arm64 x86_64; do        # Apple silicon and Intel
  swiftc -O -swift-version 5 -target "$cpu-apple-macos13.0" mac/main.swift -o "$work/$cpu"
done
lipo -create "$work/arm64" "$work/x86_64" -output "$app/Contents/MacOS/Scotoperiod"
cp -R dist "$app/Contents/Resources/page"

node windows/icon.mjs "$work/256.png"
for size in 16 32 128 256; do
  sips -z $size $size "$work/256.png" --out "$work/icon.iconset/icon_${size}x$size.png" >/dev/null
done
for size in 16 128; do
  sips -z $((size * 2)) $((size * 2)) "$work/256.png" --out "$work/icon.iconset/icon_${size}x$size@2x.png" >/dev/null
done
iconutil -c icns "$work/icon.iconset" -o "$app/Contents/Resources/Scotoperiod.icns"

cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>io.github.zarch1000.Scotoperiod</string>
  <key>CFBundleName</key><string>Scotoperiod</string>
  <key>CFBundleExecutable</key><string>Scotoperiod</string>
  <key>CFBundleIconFile</key><string>Scotoperiod</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.healthcare-fitness</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST

# Apple silicon only runs signed apps. "-" signs without a paid developer account.
codesign --force --sign - "$app"
codesign --verify --strict "$app"

ln -s /Applications "$work/disk/Applications"
rm -f out/ScotoperiodSetup.dmg
hdiutil create -quiet -volname Scotoperiod -srcfolder "$work/disk" -format ULMO out/ScotoperiodSetup.dmg
ls -l out/ScotoperiodSetup.dmg
