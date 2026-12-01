// Browser-side helper for the dev player (tic80dev.js / tic80dev.wasm, built
// with -DBUILD_WASM_SHARED_MEMORY=ON -DBUILD_EDITORS=OFF).
//
//   const tic = await TicDev.start({canvas, player: 'tic80dev.js', assets, onError});
//   await tic.swapWasm(bytes);                // hot swap, console RAM and cart memory reset, BOOT runs
//   await tic.swapWasm(bytes, {keepMemory:true}); // hot swap, the old cart's memory is kept as it is
//   tic.setAssets(TicDev.packCart({sprites, map, ...})); // hot assets
//   await tic.restart();                      // fresh start of the current wasm
//
(function () {
  // chunk types of the .tic format (src/cart.c)
  const TYPES = {tiles: 1, sprites: 2, map: 4, code: 5, flags: 6, samples: 9, waveforms: 10,
                 palette: 12, music: 14, patterns: 15, screen: 18};

  function chunk(type, bank, data) {
    if (data.length > 0xffff) throw new Error('chunk too big: ' + type);
    const out = new Uint8Array(4 + data.length);
    out[0] = type | (bank << 5);
    out[1] = data.length & 255;
    out[2] = data.length >> 8;
    out.set(data, 4);
    return out;
  }

  // parts: {tiles, sprites, map, flags, samples, waveforms, palette, music, patterns, screen, code}
  // each a Uint8Array (bank 0) or an array of Uint8Array (one per bank, empty slots null);
  // code is a string. Sizes: tiles/sprites 8192, map 32640, flags 512, palette 48.
  // A cart with no `code` gets "-- script: wasm".
  function packCart(parts) {
    parts = parts || {};
    const chunks = [];
    for (const [name, type] of Object.entries(TYPES)) {
      if (name === 'code') continue;
      let v = parts[name];
      if (!v) continue;
      if (v instanceof Uint8Array) v = [v];
      v.forEach((d, bank) => { if (d) chunks.push(chunk(type, bank, d)); });
    }
    const code = typeof parts.code === 'string' ? parts.code : '-- script: wasm\n';
    chunks.push(chunk(TYPES.code, 0, new TextEncoder().encode(code)));
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  }

  // Starts the player on `canvas` with an empty wasm cart (assets optional) and
  // resolves with the dev API once the cart's VM is up (the player's splash
  // runs first, a couple of seconds).
  function start(o) {
    return new Promise((resolve, reject) => {
      const dev = {
        onError: o.onError || (m => console.error('[cart]', m)),
        onReady: () => resolve(dev),
      };
      window.Module = {
        canvas: o.canvas,
        arguments: ['dev.tic'],
        cartBytes: packCart(o.assets),
        ticDev: dev,
        print: o.print || (t => console.log(t)),
        printErr: o.printErr || (t => console.warn(t)),
      };
      const s = document.createElement('script');
      s.src = o.player || 'tic80dev.js';
      s.onerror = () => reject(new Error('cannot load the player: ' + s.src));
      document.head.appendChild(s);
    });
  }

  window.TicDev = {start, packCart};
})();
