#!/bin/bash
set -uo pipefail

plugin="$(cd "$(dirname "$0")" && pwd)"
perf_repo=""
run_evals=false
failures=0

usage() {
  echo "usage: release-check.sh --perf-repo <path of a large git repository> [--evals]"
  exit 2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --perf-repo) perf_repo="$2"; shift 2 ;;
    --evals) run_evals=true; shift ;;
    *) usage ;;
  esac
done
[ -n "$perf_repo" ] || usage

check() {
  local name="$1"
  shift
  if "$@"; then
    echo "PASS  $name"
  else
    echo "FAIL  $name"
    failures=$((failures + 1))
  fi
}

validate() {
  claude plugin validate "$plugin" > /dev/null 2>&1
}

unit_tests() {
  node --test "$plugin/tests/" > "$TMPDIR/mouth-soap-tests.log" 2>&1 || { tail -40 "$TMPDIR/mouth-soap-tests.log"; return 1; }
}

timed_scan() {
  local started ended status
  started=$(date +%s)
  (cd "$perf_repo" && node "$plugin/scripts/scan.mjs" "$@" > /dev/null 2>&1)
  status=$?
  ended=$(date +%s)
  echo "      scan $* in $perf_repo: $((ended - started)) seconds, exit $status"
  [ $((ended - started)) -lt 10 ] && [ "$status" -le 1 ]
}

dogfood() {
  local output
  output=$(cd "$plugin" && for path in README.md agents skills; do node scripts/scan.mjs --path "$path"; done | grep '^\[' | grep -v '^\[S1\]')
  [ -z "$output" ] || { echo "$output"; return 1; }
}

evals() {
  (cd "$plugin" && claude plugin eval . --scaffold --no-publish --trust-plugin --allow-tools Bash --judge-model sonnet --max-cost-usd 40 -j 4)
}

check "1 plugin validate" validate
check "2 unit tests" unit_tests
check "3 timing: branch scan of 5 commits" timed_scan --branch HEAD~5
check "3 timing: worktree scan" timed_scan --worktree
check "5 own docs: no finding except S1" dogfood
if [ "$run_evals" = true ]; then
  check "6 eval suite" evals
else
  echo "SKIP  6 eval suite: pass --evals before a push"
fi

echo "failures: $failures"
[ "$failures" -eq 0 ]
