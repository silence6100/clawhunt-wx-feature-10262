#!/usr/bin/env bash
# 参考解：把实现后的消息页、通知设置页与接口封装覆盖到工作区（WORKSPACE 默认 /workspace）。
set -euo pipefail
SOL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WS="${WORKSPACE:-/workspace}"

cp "$SOL/fixed/services/notifications.js" "$WS/services/notifications.js"
cp "$SOL/fixed/pages/messages/index.js" "$WS/pages/messages/index.js"
cp "$SOL/fixed/pages/notify-settings/index.js" "$WS/pages/notify-settings/index.js"
echo "[solve] reference solution applied to $WS"
