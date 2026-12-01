// Browser (and Node, for buildCart) helper for the TIC-80 dev player
// (tic80dev.js / tic80dev.wasm). No build step, no prepacking:
//
//   const tic = await TicDev.start({canvas, onError});
//   await tic.load({wasm: 'cart.wasm', assets: {palette: ['#1a1c2c', ...], tiles: TicDev.packTiles(pixels, 128)}});
//   await tic.swapWasm(bytesOrUrl);                 // hot swap (also: {keepMemory: true})
//   tic.setAssets({map: mapBytes});                 // hot assets
//   const stop = tic.watchWasm('cart.wasm');        // swap on every change of the file served at that URL
//   const tic_file = TicDev.buildCart({wasm, assets});  // a .tic file, as the tic80 CLI would make
//
(function (root) {
  'use strict';

  // chunk types of the .tic format (src/cart.c)
  const T = {tiles: 1, sprites: 2, map: 4, code: 5, flags: 6, samples: 9, waveforms: 10,
             palette: 12, music: 14, patterns: 15, screen: 18, binary: 19};
  const SIZES = {tiles: 8192, sprites: 8192, map: 32640, flags: 512, palette: 48};
  const BANK_SIZE = 65536;

  const bytesOf = v => v instanceof Uint8Array ? v : new Uint8Array(v.buffer || v, v.byteOffset || 0, v.byteLength);

  function chunk(type, bank, data) {
    // a size of 0 reads as 64K in the code and binary chunks
    if (data.length > BANK_SIZE || (data.length === BANK_SIZE && type !== T.code && type !== T.binary))
      throw new Error('chunk ' + type + ' too big: ' + data.length);
    const out = new Uint8Array(4 + data.length);
    out[0] = type | (bank << 5);
    out[1] = data.length & 255;
    out[2] = (data.length >> 8) & 255;
    out.set(data, 4);
    return out;
  }

  function color(c) {
    if (typeof c === 'string') {
      const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
      if (!m) throw new Error('bad color: ' + c);
      c = parseInt(m[1], 16);
    }
    return typeof c === 'number' ? [c >> 16 & 255, c >> 8 & 255, c & 255] : [c[0], c[1], c[2]];
  }

  // palette: 16 colors, each '#rrggbb', 0xrrggbb or [r, g, b]
  function packPalette(colors) {
    if (colors.length !== 16) throw new Error('a palette has 16 colors, got ' + colors.length);
    return Uint8Array.from(colors.flatMap(color));
  }

  // A tile sheet from one color index (0..15) per pixel, row by row, `width` pixels
  // wide (a multiple of 8, at most 128): tile ids run left to right in rows of 16,
  // so a 128 wide image is the sheet as the sprite editor shows it.
  function packTiles(indexed, width) {
    if (width % 8 || width > 128) throw new Error('width must be a multiple of 8, at most 128');
    const height = Math.ceil(indexed.length / width);
    const out = new Uint8Array(8192);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const id = (y >> 3) * 16 + (x >> 3);
        if (id >= 256) throw new Error('the image does not fit 256 tiles');
        const at = id * 32 + (y & 7) * 4 + ((x & 7) >> 1);
        const px = indexed[y * width + x] & 15;
        out[at] |= (x & 1) ? px << 4 : px;
      }
    return out;
  }

  // assets: {tiles, sprites, map, flags, samples, waveforms, music, patterns, screen, palette}
  // Each section is bytes (bank 0), or an array of bytes, one per bank, null for none.
  // The palette may also be an array of 16 colors. A section left out is TIC-80's default.
  // Sizes: tiles and sprites 8192, map 32640 (240x136, a byte per cell), flags 512.
  function assetChunks(assets) {
    const chunks = [];
    for (const [name, v] of Object.entries(assets || {})) {
      if (!(name in T) || name === 'code' || name === 'binary') throw new Error('unknown asset: ' + name);
      if (v == null) continue;
      let banks;
      if (name === 'palette' && Array.isArray(v) && v.length === 16 && !(v[0] instanceof Uint8Array)) banks = [packPalette(v)];
      else banks = Array.isArray(v) ? v : [v];
      banks.forEach((d, bank) => {
        if (!d) return;
        d = bytesOf(d);
        if (SIZES[name] && d.length > SIZES[name]) throw new Error(name + ' is ' + d.length + ' bytes, at most ' + SIZES[name]);
        chunks.push(chunk(T[name], bank, d));
      });
    }
    return chunks;
  }

  function join(chunks) {
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  }

  // A .tic image of assets only (what the player's setAssets takes under the hood).
  function packAssets(assets) {
    return join([...assetChunks(assets), chunk(T.code, 0, new TextEncoder().encode('-- script: wasm\n'))]);
  }

  // A .tic cartridge file, as `tic80 ... import binary cart.wasm & save game.tic` would make it:
  //   buildCart({wasm, assets, desc, code})
  // wasm: bytes (at most 256K). desc: the cart's title line. code: text added under the
  // `-- script: wasm` header (the comment block a wasm cart shows in the editor).
  function buildCart(o) {
    const wasm = bytesOf(o.wasm);
    if (wasm.length > BANK_SIZE * 4) throw new Error('the wasm is ' + wasm.length + ' bytes, a cart takes 256K');
    const chunks = assetChunks(o.assets);

    // The loader joins the binary banks from the highest down, so the start of
    // the wasm goes in the highest bank used.
    const parts = [];
    for (let at = 0; at < wasm.length; at += BANK_SIZE) parts.push(wasm.subarray(at, at + BANK_SIZE));
    parts.forEach((p, i) => chunks.push(chunk(T.binary, parts.length - 1 - i, p)));

    const code = (o.desc ? '-- desc:   ' + o.desc + '\n' : '') + '-- script: wasm\n' + (o.code ? '\n' + o.code + '\n' : '');
    chunks.push(chunk(T.code, 0, new TextEncoder().encode(code)));
    return join(chunks);
  }

  const toBytes = async v => {
    if (typeof v === 'string') {
      const r = await fetch(v, {cache: 'no-store'});
      if (!r.ok) throw new Error('cannot load ' + v + ': ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    }
    if (v instanceof Response) return new Uint8Array(await v.arrayBuffer());
    return bytesOf(v);
  };

  // Starts the player on `canvas` with an empty wasm cart. Resolves with the API once
  // the cart's VM is up (the player's splash runs first, a couple of seconds); nothing
  // runs until the first swapWasm or load.
  //   {canvas, player = 'tic80dev.js', assets, onError, print, printErr}
  function start(o) {
    return new Promise((resolve, reject) => {
      const dev = {
        onError: o.onError || (m => console.error('[cart]', m)),
        onReady: () => resolve(api),
      };
      const state = Object.assign({}, o.assets); // the assets as last given
      const api = {
        // wasm: bytes or a URL. {keepMemory: true} keeps the old cart's memory (see README)
        swapWasm: async (wasm, opts) => dev.swapWasm(await toBytes(wasm), opts),
        // assets: an object (see packAssets), a .tic image or a URL to one.
        // An object is merged into the assets set so far, so a call can update just
        // the sprites or just the palette; a .tic image replaces them all.
        setAssets: async assets => {
          let bytes;
          if (assets && assets.constructor === Object) {
            Object.assign(state, assets);
            bytes = packAssets(state);
          } else {
            for (const k of Object.keys(state)) delete state[k];
            bytes = await toBytes(assets);
          }
          dev.setAssets(bytes);
        },
        // {wasm, assets}: assets first, then the wasm, as one fresh start
        load: async o2 => {
          if (o2.assets) await api.setAssets(o2.assets);
          if (o2.wasm) await api.swapWasm(o2.wasm, o2.opts);
        },
        restart: () => dev.restart(),
        isRunning: () => dev.isRunning(),
        // Polls `url` and swaps whenever the file changes; returns a function that stops it.
        watchWasm: (url, opts) => {
          opts = opts || {};
          let last = null, stopped = false;
          const tick = async () => {
            if (stopped) return;
            try {
              const b = await toBytes(url);
              const sig = b.length + ':' + b.reduce((h, x) => (h * 31 + x) | 0, 7);
              if (sig !== last) {
                const first = last === null;
                last = sig;
                await dev.swapWasm(b, {keepMemory: !!opts.keepMemory && !first});
                if (opts.onSwap) opts.onSwap(b);
              }
            } catch (e) { /* onError already told, or the server is busy: try again */ }
            if (!stopped) setTimeout(tick, opts.interval || 500);
          };
          tick();
          return () => { stopped = true; };
        },
      };
      root.Module = {
        canvas: o.canvas,
        arguments: ['dev.tic'],
        cartBytes: packAssets(o.assets),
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

  const TicDev = {start, packAssets, buildCart, packTiles, packPalette};
  if (typeof module !== 'undefined' && module.exports) module.exports = TicDev;
  else root.TicDev = TicDev;
})(typeof window !== 'undefined' ? window : globalThis);
