# Dev player: run wasm carts you build in the browser, with hot swap

A TIC-80 web player with no console, no editors and no CLI, built for a page that compiles wasm itself
and keeps its assets in its own filesystem. The page owns the loop; the player only runs what it is given.

```
./build.sh                       # needs emsdk; writes tic80dev.js / tic80dev.wasm here
python3 -m http.server 8000      # then open http://localhost:8000/ (index.html is a demo)
```

It is the shared-memory build (`-DBUILD_WASM_SHARED_MEMORY=ON`): the cart is a real second wasm module over
the player's memory, cart bytes in, no `.tic` and no wasm3 in the way.

## API (`ticdev.js`)

```js
const tic = await TicDev.start({
  canvas,                       // the <canvas>
  player: 'tic80dev.js',
  assets: {sprites, map},       // optional, see packCart; can come later with setAssets
  onError: msg => ...,          // a trap or a bad wasm; see below
});

await tic.swapWasm(bytes);                    // hot swap
await tic.swapWasm(bytes, {keepMemory: true});// hot swap that keeps the cart's memory
tic.setAssets(TicDev.packCart({sprites, map, tiles, sfx..}));   // hot assets
await tic.restart();                          // fresh start of the current wasm
tic.isRunning();                              // false while halted by an error, or with no cart yet
```

`start` resolves when the player's cart VM is up (after the player's splash, about two seconds). There is
no cart yet: nothing runs until the first `swapWasm`.

### `swapWasm(bytes, {keepMemory = false, boot = !keepMemory})`

The swap is synchronous at the end (after an async compile), so it lands between two frames; the next
`TIC` is the new cart's.

- **default (reset)**: the cart's memory above the console RAM (96K..256K, its data, stack and heap) is
  cleared, the new module is instantiated (its data segments and start function run) and `BOOT` is
  called. The console RAM (sprites, map, sfx, palette, screen) is left as it is, so assets survive a
  code swap.
- **`keepMemory: true`**: the new code runs over the old cart's memory as it is: its data segments are
  stripped so they do not overwrite it, and `BOOT` is not called. State kept in globals survives, which
  is what you want for tweaking logic mid-run, but only while the new build lays out its statics the same
  way (a changed layout reads the old bytes as something else). Use the default when it does not.
- A wasm that does not compile or link rejects the promise and calls `onError`, and **the old cart keeps
  running**.

### Errors

A trap in `TIC`/`BOOT`/`SCN`/... (or in a `map()` remap callback) calls `onError(message)` and halts the
cart: the frame stays as last drawn and the player keeps running (audio, input, canvas), until the next
`swapWasm` or `restart`. It does not stop the player or open a console.

### Assets: `setAssets(bytes)` / `packCart`

`setAssets` takes a `.tic` image (the chunks of the cart format), replaces the live cart's banks with it
and syncs them into the console RAM right away. `packCart` builds one from raw asset bytes:

| key | bytes |
|---|---|
| `tiles`, `sprites` | 8192 (256 8x8 4bpp tiles) |
| `map` | 32640 (240x136) |
| `flags` | 512 |
| `palette` | 48 (16 RGB colors) |
| `samples`, `waveforms`, `music`, `patterns` | the TIC-80 sfx/music formats |
| `screen` | 16320 |

Each is a `Uint8Array` for bank 0 or an array of them, one per bank. Whatever is missing keeps TIC-80's
default (default palette, waveforms). Code and binary chunks in a `.tic` handed to `setAssets` are ignored,
so a whole cart works too (the demo uses `examples/wasmmark-assets.tic` that way).

## Cart requirements

Same as the shared-memory player: the cart imports its memory, reserves the first 96 KiB for TIC-80's RAM
and stays within 256 KiB (4 pages). `demos/wasm/build.zig` and the other templates already do. There is no
guard: reads or writes above 256 KiB, or `memory.grow`, corrupt the player instead of trapping. An import
the player does not provide fails the swap with `unknown import env.<name>` only when the cart calls it.

## Files

- `index.html`: demo page (stress cart, wasmmark with its assets, keepMemory swap, restart, a trapping cart)
- `examples/`: `stress-zig.wasm` (+ its source), `wasmmark.wasm`, `wasmmark-assets.tic`
- `ticdev.js`: `TicDev.start`, `TicDev.packCart`
