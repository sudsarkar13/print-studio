#!/bin/sh
# Builds "Print Studio Link.app" next to this script.
set -e
cd "$(dirname "$0")"
APP="Print Studio Link.app"
mkdir -p "$APP/Contents/MacOS"
cat > "$APP/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.printstudio.link</string>
<key>CFBundleName</key><string>Print Studio Link</string>
<key>CFBundleExecutable</key><string>link</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
<key>NSBluetoothAlwaysUsageDescription</key><string>Print Studio uses Bluetooth to wake your thermal printer before it prints.</string>
</dict></plist>
P
swiftc -O main.swift -o "$APP/Contents/MacOS/link"
codesign -s - --force "$APP" 2>/dev/null
