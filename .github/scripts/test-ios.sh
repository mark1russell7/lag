#!/usr/bin/env bash
# This launcher starts packages/scripts/src/ios/test-ios.ts, which operates the iOS tests in the current folder.
exec "$(dirname "$0")/../../node_modules/.bin/tsx" "$(dirname "$0")/../../packages/scripts/src/ios/test-ios.ts"
