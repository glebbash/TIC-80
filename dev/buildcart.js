#!/usr/bin/env node
// node buildcart.js out.tic cart.wasm [--desc "title"] [--tiles f.bin] [--sprites f.bin] [--map f.bin] [--flags f.bin] [--palette f.bin]
// Packs a wasm and raw asset files into a .tic cartridge, as the tic80 CLI would
// (tic80 --cli --cmd "load x.wasmp & import binary cart.wasm & save out.tic & exit").
const fs = require('fs');
const TicDev = require('./ticdev.js');
const [out, wasm, ...rest] = process.argv.slice(2);
if (!out || !wasm) { console.error('usage: node buildcart.js out.tic cart.wasm [--desc "title"] [--tiles f] [--sprites f] [--map f] [--flags f] [--palette f]'); process.exit(1); }
const assets = {};
let desc;
for (let i = 0; i < rest.length; i += 2) {
  const k = rest[i].replace(/^--/, '');
  if (k === 'desc') desc = rest[i + 1];
  else assets[k] = fs.readFileSync(rest[i + 1]);
}
const cart = TicDev.buildCart({wasm: fs.readFileSync(wasm), assets, desc});
fs.writeFileSync(out, cart);
console.log(out + ': ' + cart.length + ' bytes');
