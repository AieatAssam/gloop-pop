#!/bin/zsh
# Usage: zsh make-app.sh <path to a simulator App.app built with VITE_QA_HOOK=true>
# Makes Shots.app beside this script: the same app under its own ID, with the capture driver added. It never touches the real app or its saves.
set -e; cd "${0:a:h}"; rm -rf Shots.app; cp -R "$1" Shots.app; P=Shots.app/Info.plist
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier net.aieat.gloop-pop.shots" $P
/usr/libexec/PlistBuddy -c "Delete :NSAppTransportSecurity" $P 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" $P
cp shotdriver.js Shots.app/public/; perl -0pi -e 's|<script type="module"|<script src="./shotdriver.js"></script><script type="module"|' Shots.app/public/index.html
codesign -f -s - --deep Shots.app
