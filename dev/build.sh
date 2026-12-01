#!/bin/sh
# Builds the dev player (tic80dev.js / tic80dev.wasm) into this directory.
# Needs emsdk on the PATH (emcmake).
set -e
here="$(cd "$(dirname "$0")" && pwd)"
build="${BUILD_DIR:-$here/../build-dev}"
mkdir -p "$build" && cd "$build"
emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_WITH_ALL=OFF -DBUILD_WITH_WASM=ON -DBUILD_WASM_SHARED_MEMORY=ON \
  -DBUILD_EDITORS=OFF -DBUILD_SURF=OFF -DTIC80_TARGET=tic80dev "$here/.."
cmake --build . --parallel
cp bin/tic80dev.js bin/tic80dev.wasm "$here/"
echo "built: $here/tic80dev.js $here/tic80dev.wasm; serve this directory over http and open index.html"
