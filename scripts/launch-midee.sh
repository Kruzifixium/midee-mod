#!/bin/sh
set -eu
PROJECT="/home/kruzi/Work/Projects/pianox-research/competitors/midee"
URL="http://127.0.0.1:5173/"

if ! curl -fsS --max-time 1 "$URL" >/dev/null 2>&1; then
  cd "$PROJECT"
  nohup npm run dev -- --host 127.0.0.1 > /tmp/midee-vite.log 2>&1 &
  sleep 2
fi

xdg-open "$URL" >/dev/null 2>&1 &
