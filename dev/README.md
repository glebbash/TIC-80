# TIC-80 dev player: run wasm carts you build in the browser, with hot swap

A TIC-80 web player with no console, no editors and no CLI, for a page that compiles wasm itself and keeps
its assets in its own filesystem. The page owns the loop; the player only runs what it is given. The cart
is a real second wasm module over the player's memory (not interpreted), handed in as bytes.

## Use it in another project

Copy three files next to your page (the player finds `tic80dev.wasm` next to `tic80dev.js`):
`tic80dev.js`, `tic80dev.wasm`, `ticdev.js`. Serve over http (`./serve.sh` here; `index.html` is a demo).

```html
<canvas id="canvas" width="240" height="136" tabindex="0"></canvas>
<script src="ticdev.js"></script>
<script>
  const tic = await TicDev.start({
    canvas: document.getElementById('canvas'),
    onError: msg => console.error(msg),          // a trap in the cart, or a wasm that will not load
  });
  await tic.load({
    wasm: myCompiledBytes,                       // Uint8Array / ArrayBuffer, or a URL
    assets: {                                    // all optional, raw, no packing
      palette: ['#1a1c2c', '#5d275d', /* ... 16 colors: '#rrggbb', 0xrrggbb or [r,g,b] */],
      tiles: TicDev.packTiles(indexedPixels, 128),  // one color index (0..15) per pixel; or your own 8192 bytes
      map: mapBytes,                             // 240x136, one byte per cell
    },
  });

  // later, as you rebuild:
  await tic.swapWasm(newBytes);                  // hot swap
  tic.setAssets({tiles: newTiles});              // hot assets (merged into the assets so far)
</script>
```

`start()` resolves once the player's VM is up (its splash runs first, about two seconds). Nothing runs
until the first `swapWasm` / `load`.

## API

| call | |
|---|---|
| `TicDev.start({canvas, player = 'tic80dev.js', assets, onError, print, printErr})` | starts the player, returns the API below |
| `tic.load({wasm, assets, opts})` | assets, then the wasm: one fresh start |
| `tic.swapWasm(wasm, {keepMemory = false, boot = !keepMemory})` | hot swap; `wasm` is bytes or a URL |
| `tic.setAssets(assets)` | assets is an object (merged into what was given before, so you can send just the sprites), or a `.tic` image / URL (replaces everything) |
| `tic.restart()` | fresh start of the current wasm (assets back from the cart, cart memory cleared, `BOOT`) |
| `tic.watchWasm(url, {keepMemory, interval = 500, onSwap})` | polls `url`, swaps whenever the file changes; returns a function that stops it |
| `tic.isRunning()` | false while halted by an error, or before the first cart |
| `TicDev.buildCart({wasm, assets, desc, code})` | a `.tic` cartridge file (`Uint8Array`), the same as `tic80 ... import binary cart.wasm & save game.tic` makes. Works in Node too |
| `TicDev.packAssets(assets)` | assets as a `.tic` image without a wasm |
| `TicDev.packTiles(indexed, width)` | pixels (color index 0..15 each, `width` a multiple of 8, at most 128) to the 8192-byte tile sheet |
| `TicDev.packPalette(colors)` | 16 colors to the 48 palette bytes |

`node buildcart.js out.tic cart.wasm --desc "title" --tiles tiles.bin --palette pal.bin` does the cartridge
from the command line.

### Assets

`tiles` and `sprites` (8192 bytes each: 256 tiles of 8x8, 4 bits per pixel), `map` (32640: 240x136, a byte per
cell), `flags` (512), `palette` (48 bytes or 16 colors), and the sfx/music sections `samples`, `waveforms`,
`music`, `patterns` in TIC-80's own formats. Each is bytes for bank 0 or an array of bytes, one per bank. A
section you never give is TIC-80's default (default palette, waveforms, empty map).

### Swapping

A swap is synchronous at the end (after an async compile), so it lands between two frames: the next `TIC`
is the new cart's.

- **reset (default)**: the cart's memory above the console RAM (96K..256K: its data, stack, heap) is
  cleared, the new module is instantiated (data segments and start function run) and `BOOT` is called. The
  console RAM (tiles, map, sfx, palette, screen) is left as it is, so assets survive a code swap.
- **`keepMemory: true`**: the new code runs over the old cart's memory as it is: its data segments are
  stripped so they do not overwrite it, and `BOOT` is not called. State in globals survives, which suits
  tweaking logic mid-run, but only while the new build lays out its statics the same way (otherwise the old
  bytes read as something else). Use the default when it does not.
- A wasm that does not compile or link rejects the promise and calls `onError`; **the old cart keeps
  running**.

### Errors

A trap in `TIC`/`BOOT`/`SCN`/`BDR`/`MENU` (or in a `map()` remap callback) calls `onError(message)` and halts
the cart: the frame stays as last drawn and the player keeps running, until the next swap or restart.

## What a cart has to be

The same as for the shared-memory web player: it imports its memory, reserves the first 96 KiB for TIC-80's
RAM and stays within 256 KiB (4 pages); `demos/wasm/build.zig` and the other templates already do. Nothing
guards that: a read or write above 256 KiB, or `memory.grow`, corrupts the player instead of trapping. Cart
imports are the TIC-80 API under `env` (`btn`, `spr`, `print`, ...). One the player does not provide fails
with `unknown import env.<name>` when the cart calls it.

## Files

- `index.html`: demo page (stress cart, wasmmark with raw assets, keepMemory swap, restart, a trapping cart,
  palette swap, a file watcher)
- `examples/`: `stress-zig.wasm` (with its `main.zig`), `wasmmark.wasm` with `wasmmark.tiles.bin` and
  `wasmmark.palette.bin`, `wasmmark-assets.tic`
- `build.sh`: builds the player from this repository (needs emsdk)
