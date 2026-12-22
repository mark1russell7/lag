#!/usr/bin/env bash
# Operates the browser tests in Safari on iOS (pnpm run test:ios) in the
# current folder, and operates them again in two cases only.
#
# Safari in the iOS Simulator has two faults of its WebDriver session. No test
# can see either of them.
#  - A lost session: the session closes in the middle of a test file. Vitest
#    stops the run with "Browser connection was closed while running tests" and
#    "invalid session id", and the files after it do not operate. One more run
#    is allowed.
#  - An open failure: safaridriver gives up while it waits for Safari ("Could
#    not create a session: The session timed out while connecting to a Safari
#    instance"), and no test operates. Two more runs are allowed.
# If the run failed, its output has one of these messages, and no test failed,
# the script operates the tests again with a new safaridriver and a new Safari.
# It shows a warning with the reason. All other failures fail the step at once.
# At its end the script prints one line, "iOS session: runs=N opened=yes|no",
# which the weekly count (packages/scripts/src/results/ios-count.ts) reads.
# The same rules, with the same messages and the same numbers of runs, are in
# packages/scripts/src/results/session-loss.ts (a test holds the two equal).
# The results collector of the site uses that file for the iOS tests of the
# Pages workflow.
set -uo pipefail

SESSION_LOSS='Browser connection was closed while running tests|invalid session id'
SESSION_OPEN_FAILURE='Could not create a session|session timed out while connecting to a Safari instance|waiting for its RWIApplication to appear'
LOSS_RUNS=2
OPEN_RUNS=3
# A failed test in the summary of Vitest, or in the list of failed tests
FAILED_TEST='^ *FAIL |^ *Tests +[0-9]+ failed'

log=$(mktemp)
run=1
while true; do
  pnpm run test:ios 2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  # The output of Vitest has colors
  plain=$(perl -pe 's/\e\[[0-9;]*m//g' "$log")
  if grep -qE "$SESSION_OPEN_FAILURE" <<<"$plain"; then
    fault=open
    pattern=$SESSION_OPEN_FAILURE
    max=$OPEN_RUNS
  elif grep -qE "$SESSION_LOSS" <<<"$plain"; then
    fault=lost
    pattern=$SESSION_LOSS
    max=$LOSS_RUNS
  else
    fault=none
    max=1
  fi
  if [ "$status" -eq 0 ] || [ "$fault" = none ]; then
    break
  fi
  if grep -qE "$FAILED_TEST" <<<"$plain"; then
    echo "::error title=iOS tests::Safari lost or did not open its WebDriver session, but a test also failed. Thus the tests do not operate again."
    break
  fi
  if [ "$run" -ge "$max" ]; then
    echo "::error title=iOS tests::The tests had $run runs ($fault), and the session failed in each of them."
    break
  fi

  found=$(grep -oE "$pattern" <<<"$plain" | sort -u | paste -sd ';' -)
  reason="Safari in the iOS Simulator has a fault of its WebDriver session ($fault: $found), and no test failed. Thus the tests operate again, with a new safaridriver and a new Safari (run $((run + 1)) of at most $max)."
  echo "::warning title=iOS tests: run $((run + 1))::$reason"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    printf '### iOS tests: run %s\n\n%s\n' "$((run + 1))" "$reason" >> "$GITHUB_STEP_SUMMARY"
  fi

  # The safaridriver of the last run continues after Vitest stops, and it can keep the session of the simulator
  pkill -x safaridriver || true
  xcrun simctl terminate "${LAG_IOS_UDID:-booted}" com.apple.mobilesafari || true
  sleep 5
  echo "========== Run $((run + 1)) of the iOS tests: $reason"
  run=$((run + 1))
done

opened=yes
if [ "$fault" = open ] && [ "$status" -ne 0 ]; then
  opened=no
fi
echo "iOS session: runs=$run opened=$opened"
echo "========== The last run of the iOS tests ended with exit code $status"
exit "$status"
