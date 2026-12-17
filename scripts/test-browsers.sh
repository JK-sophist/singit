#!/usr/bin/env bash
# Firefox·WebKit(사파리 계열)에서 브라우저 테스트를 돌린다. 사용: bash scripts/test-browsers.sh [playwright 인자…]
# 먼저 scripts/test.sh로 .next-test 빌드와 검사용 DB를 준비한다(이 스크립트는 빌드하지 않는다).
# 관리자 권한 없이 동작하도록:
#  - WebKit에 필요한 Ubuntu 라이브러리가 없으면 apt 저장소에서 받아 .run/browser-libs에만 푼다(시스템 설치 안 함).
#  - 소리 장치가 없는 컴퓨터에서는 재생이 실패하므로 가상 출력만 있는 별도 PipeWire를 띄웠다가 끝낸다.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd -P)
[ -f "${SINGIT_DIST_DIR:-.next-test}/BUILD_ID" ] || { echo "[browsers] 검사용 빌드가 없습니다. 먼저 bash scripts/test.sh" >&2; exit 1; }
export SINGIT_DIST_DIR=${SINGIT_DIST_DIR:-.next-test}

# 브라우저 파일만 받는다. 라이브러리 확인 실패(종료코드 1)는 아래에서 보완한다
npx playwright install firefox webkit >/dev/null 2>&1 || true

LIBS=$ROOT/.run/browser-libs
LIBDIR=$LIBS/x/usr/lib/x86_64-linux-gnu
PKGS=(libavif16 libgav1-1 libyuv0 libgstreamer-plugins-bad1.0-0)
missing=0
for so in libavif.so.16 libgstcodecparsers-1.0.so.0; do ldconfig -p | grep -q "$so" || missing=1; done
if [ $missing = 1 ]; then
  if [ ! -e "$LIBDIR/libavif.so.16" ]; then
    echo "[browsers] WebKit 라이브러리를 .run/browser-libs에 준비합니다."
    mkdir -p "$LIBS"
    (cd "$LIBS" && apt-get download "${PKGS[@]}" >/dev/null && for d in *.deb; do dpkg -x "$d" x; done)
  fi
  # Playwright의 실행 스크립트는 LD_LIBRARY_PATH를 덮어쓰므로 우리 경로를 덧붙인 실행 스크립트를 쓴다
  wk=$(dirname "$(node -p 'require("@playwright/test").webkit.executablePath()')")/minibrowser-wpe
  cat >"$LIBS/webkit.sh" <<SH
#!/bin/sh
export WEBKIT_EXEC_PATH="$wk/bin" WEBKIT_INJECTED_BUNDLE_PATH="$wk/lib" WEBKIT_INSPECTOR_RESOURCES_PATH="$wk/share"
export LD_LIBRARY_PATH="$wk/lib:$wk/sys/lib:$LIBDIR"
exec "$wk/bin/MiniBrowser" "\$@"
SH
  chmod +x "$LIBS/webkit.sh"
  export E2E_WEBKIT_PATH=$LIBS/webkit.sh PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
fi

pids=()
AUDIO=""
cleanup() {
  for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done
  [ -z "$AUDIO" ] || rm -rf "$AUDIO"
}
trap cleanup EXIT
if command -v pipewire >/dev/null && command -v dbus-run-session >/dev/null && ! timeout 3 pactl info >/dev/null 2>&1; then
  AUDIO=$(mktemp -d)
  chmod 700 "$AUDIO"
  cat >"$AUDIO/pw.conf" <<'CONF'
context.properties = { core.daemon = true core.name = pipewire-0 }
context.spa-libs = { audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }
context.modules = [
  { name = libpipewire-module-protocol-native }
  { name = libpipewire-module-metadata }
  { name = libpipewire-module-spa-node-factory }
  { name = libpipewire-module-client-node }
  { name = libpipewire-module-access }
  { name = libpipewire-module-adapter }
  { name = libpipewire-module-link-factory }
]
context.objects = [
  { factory = spa-node-factory args = { factory.name = support.node.driver node.name = Dummy-Driver node.group = pipewire.dummy priority.driver = 20000 } }
  { factory = adapter args = { factory.name = support.null-audio-sink node.name = singit-null media.class = Audio/Sink object.linger = true audio.position = [ FL FR ] } }
]
CONF
  XDG_RUNTIME_DIR=$AUDIO pipewire -c "$AUDIO/pw.conf" >"$ROOT/.run/browser-audio.log" 2>&1 & pids+=($!)
  sleep 1 # wireplumber는 D-Bus 세션이 있어야 소리가 실제로 흐른다
  XDG_RUNTIME_DIR=$AUDIO GVFS_DISABLE_FUSE=1 dbus-run-session -- wireplumber >>"$ROOT/.run/browser-audio.log" 2>&1 & pids+=($!)
  XDG_RUNTIME_DIR=$AUDIO pipewire -c pipewire-pulse.conf >>"$ROOT/.run/browser-audio.log" 2>&1 & pids+=($!)
  export PULSE_SERVER=unix:$AUDIO/pulse/native
  for _ in 1 2 3 4 5 6 7 8 9 10; do timeout 2 pactl list short sinks 2>/dev/null | grep -q singit-null && break; sleep 0.5; done
  timeout 3 pactl list short sinks | grep -q singit-null || { echo "[browsers] 가상 소리 출력을 만들지 못했습니다(.run/browser-audio.log)." >&2; exit 1; }
  echo "[browsers] 가상 소리 출력 사용"
fi

projects=(--project=firefox --project=webkit)
for a in "$@"; do [[ "$a" == --project* ]] && projects=(); done
E2E_BROWSERS=all npx playwright test "${projects[@]}" "$@"
