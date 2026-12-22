#!/usr/bin/env bash
# This launcher starts packages/scripts/src/ios/boot-simulator.ts, which boots the newest iPhone simulator.
exec "$(dirname "$0")/../../node_modules/.bin/tsx" "$(dirname "$0")/../../packages/scripts/src/ios/boot-simulator.ts"
