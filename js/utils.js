/* ============================================================
   SUNSET CITY — shared math / geometry / helpers
   ============================================================ */
window.GTA = window.GTA || {};
(function (G) {
  'use strict';

  const U = {};
  U.TAU = Math.PI * 2;

  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.damp = function (a, b, lambda, dt) { return U.lerp(a, b, 1 - Math.exp(-lambda * dt)); };
  U.smoothstep = function (t) { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  U.angleDiff = function (a, b) {
    let d = (b - a) % U.TAU;
    if (d > Math.PI) d -= U.TAU;
    if (d < -Math.PI) d += U.TAU;
    return d;
  };
  U.angleLerp = function (a, b, t) { return a + U.angleDiff(a, b) * t; };
  U.rotateTowards = function (a, b, maxStep) {
    const d = U.angleDiff(a, b);
    if (Math.abs(d) <= maxStep) return b;
    return a + Math.sign(d) * maxStep;
  };
  U.normalizeAngle = function (a) {
    a = a % U.TAU;
    if (a > Math.PI) a -= U.TAU;
    if (a < -Math.PI) a += U.TAU;
    return a;
  };

  U.dist2 = function (x1, y1, x2, y2) { const dx = x2 - x1, dy = y2 - y1; return dx * dx + dy * dy; };
  U.dist = function (x1, y1, x2, y2) { return Math.sqrt(U.dist2(x1, y1, x2, y2)); };
  U.len = function (x, y) { return Math.sqrt(x * x + y * y); };

  U.rand = function (min, max) { return min + Math.random() * (max - min); };
  U.randInt = function (min, max) { return Math.floor(U.rand(min, max + 1)); };
  U.pick = function (arr, rng) { const r = rng || Math.random; return arr[Math.floor(r() * arr.length)]; };
  U.chance = function (p, rng) { return (rng || Math.random)() < p; };
  U.shuffle = function (arr, rng) {
    const r = rng || Math.random;
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };
  U.chooseWeighted = function (items, rng) {
    let total = 0;
    for (const it of items) total += it.w;
    let roll = (rng || Math.random)() * total;
    for (const it of items) { roll -= it.w; if (roll <= 0) return it; }
    return items[items.length - 1];
  };

  U.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  U.hash2 = function (x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + (seed || 0) * 2147483647) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  /* ---------------- geometry ---------------- */
  U.rectContains = function (r, x, y) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  };

  // Returns {nx, ny, depth} that pushes the circle OUT of the rect.
  U.circleRect = function (cx, cy, r, rect) {
    const rx = rect.x, ry = rect.y, rw = rect.w, rh = rect.h;
    const px = U.clamp(cx, rx, rx + rw);
    const py = U.clamp(cy, ry, ry + rh);
    let dx = cx - px, dy = cy - py;
    const d2 = dx * dx + dy * dy;
    if (d2 > r * r) return null;
    if (d2 > 0.000001) {
      const d = Math.sqrt(d2);
      return { nx: dx / d, ny: dy / d, depth: r - d };
    }
    // centre is inside the rect — push out the nearest face
    const left = cx - rx, right = rx + rw - cx, top = cy - ry, bottom = ry + rh - cy;
    const m = Math.min(left, right, top, bottom);
    if (m === left) return { nx: -1, ny: 0, depth: left + r };
    if (m === right) return { nx: 1, ny: 0, depth: right + r };
    if (m === top) return { nx: 0, ny: -1, depth: top + r };
    return { nx: 0, ny: 1, depth: bottom + r };
  };

  // Pushes circle A out of circle B.
  U.circleCircle = function (ax, ay, ar, bx, by, br) {
    const dx = ax - bx, dy = ay - by;
    const rr = ar + br;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return null;
    const d = Math.sqrt(d2);
    if (d < 0.0001) return { nx: 1, ny: 0, depth: rr };
    return { nx: dx / d, ny: dy / d, depth: rr - d };
  };

  U.pointSegDist2 = function (px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const apx = px - ax, apy = py - ay;
    const len2 = abx * abx + aby * aby;
    let t = len2 > 0 ? (apx * abx + apy * aby) / len2 : 0;
    t = U.clamp(t, 0, 1);
    const dx = px - (ax + abx * t), dy = py - (ay + aby * t);
    return dx * dx + dy * dy;
  };

  /* ---------------- colour ---------------- */
  U.hexToRgb = function (hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    const n = parseInt(hex, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  U.rgba = function (hex, a) {
    const c = U.hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
  };
  U.shade = function (hex, pct) {
    const c = U.hexToRgb(hex);
    const f = pct < 0 ? 1 + pct / 100 : 1;
    const add = pct > 0 ? 255 * (pct / 100) : 0;
    const r = U.clamp(Math.round(c.r * f + add), 0, 255);
    const g = U.clamp(Math.round(c.g * f + add), 0, 255);
    const b = U.clamp(Math.round(c.b * f + add), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  };

  /* ---------------- formatting ---------------- */
  U.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  U.money = function (n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  U.num = function (n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  U.time = function (sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return U.pad2(m) + ':' + U.pad2(s);
  };
  U.kmh = function (pxPerSec) { return Math.round(pxPerSec * 0.36); };

  /* ---------------- canvas / DOM ---------------- */
  U.canvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };
  U.roundRect = function (ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  U.storage = {
    get: function (key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    remove: function (key) {
      try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    }
  };

  let uidCounter = 1;
  U.uid = function (prefix) { return (prefix || 'id') + '_' + (uidCounter++); };

  G.utils = U;
})(window.GTA);
