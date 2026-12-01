const std = @import("std");
const tic = @import("tic80.zig");

const MAX = 8000;
const WORK = 24; // filler math per particle, so the cart is CPU bound

var px: [MAX]f32 = undefined;
var py: [MAX]f32 = undefined;
var vx: [MAX]f32 = undefined;
var vy: [MAX]f32 = undefined;

var count: usize = 500;
var smooth_ms: f32 = 0;
var prng = std.Random.DefaultPrng.init(12345);

export fn BOOT() void {
    const rnd = prng.random();
    for (0..MAX) |i| {
        px[i] = rnd.float(f32) * 240;
        py[i] = rnd.float(f32) * 136;
        vx[i] = rnd.float(f32) * 2 - 1;
        vy[i] = rnd.float(f32) * 2 - 1;
    }
}

export fn TIC() void {
    const t0 = tic.time();

    if (tic.btn(0)) count = @min(count + 200, MAX);
    if (tic.btn(1)) count -|= 200;

    tic.cls(0);

    for (0..count) |i| {
        var x = px[i];
        var y = py[i];
        var dx = vx[i];
        var dy = vy[i];

        // attraction towards the centre
        var ax = 120 - x;
        var ay = 68 - y;
        for (0..WORK) |k| {
            const kf: f32 = @floatFromInt(k);
            const d = ax * ax + ay * ay + 1;
            const f = 0.0004 / (1 + d * 0.001);
            dx += ax * f;
            dy += ay * f;
            dx *= 0.9995;
            dy *= 0.9995;
            ax = 120 - (x + dx * kf * 0.01);
            ay = 68 - (y + dy * kf * 0.01);
        }

        x += dx;
        y += dy;
        if (x < 0 or x >= 240) {
            dx = -dx;
            x += dx * 2;
        }
        if (y < 0 or y >= 136) {
            dy = -dy;
            y += dy * 2;
        }
        px[i] = x;
        py[i] = y;
        vx[i] = dx;
        vy[i] = dy;

        tic.pix(@intFromFloat(x), @intFromFloat(y), @intCast(1 + (i & 14)));
    }

    smooth_ms = smooth_ms * 0.9 + (tic.time() - t0) * 0.1;

    tic.rect(0, 0, 240, 8, 1);
    _ = tic.printf("N:{d} cart ms:{d:.1}", .{ count, smooth_ms }, 1, 1, .{ .color = 12, .fixed = true });
}
