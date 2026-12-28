#!/usr/bin/env bash
# 评测入口：容器内执行 bash tests/test.sh；结果写入 /logs/verifier/reward.txt（1 通过 / 0 失败）。
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "$HERE/run.js" "$@"
