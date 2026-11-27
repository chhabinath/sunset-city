/* ============================================================
   SUNSET CITY — particles, skid marks, floating text
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  class Particles {
    constructor(max) {
      this.max = max || 420;
      this.items = [];
    }

    spawn(x, y, o) {
      if (this.items.length >= this.max) this.items.shift();
      const life = o.life || 0.6;
      this.items.push({
        x: x, y: y,
        vx: o.vx || 0, vy: o.vy || 0,
        life: life, maxLife: life,
        size: o.size || 3,
        color: o.color || '#ffffff',
        type: o.type || 'square',
        gravity: o.gravity || 0,
        drag: o.drag == null ? 1.8 : o.drag,
        grow: o.grow || 0,
        glow: !!o.glow,
        angle: o.angle || 0,
        spin: o.spin || 0
      });
    }

    burst(x, y, n, o) {
      o = o || {};
      for (let i = 0; i < n; i++) {
        const a = Math.random() * U.TAU;
        const sp = U.rand(o.speedMin || 20, o.speedMax || 140);
        this.spawn(x, y, {
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: U.rand(o.lifeMin || 0.25, o.lifeMax || 0.8),
          size: U.rand(o.sizeMin || 1.5, o.sizeMax || 4),
          color: o.colors ? U.pick(o.colors) : (o.color || '#ffd54a'),
          type: o.type || 'spark',
          drag: o.drag == null ? 2.4 : o.drag,
          gravity: o.gravity || 0,
          glow: o.glow !== false,
          grow: o.grow || 0
        });
      }
    }

    smoke(x, y, n, color) {
      for (let i = 0; i < n; i++) {
        this.spawn(x + U.rand(-4, 4), y + U.rand(-4, 4), {
          vx: U.rand(-18, 18), vy: U.rand(-30, -6),
          life: U.rand(0.6, 1.4),
          size: U.rand(3, 7),
          color: color || 'rgba(90,95,105,0.5)',
          type: 'smoke', drag: 0.8, grow: 8, glow: false
        });
      }
    }

    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const p = this.items[i];
        p.life -= dt;
        if (p.life <= 0) { this.items.splice(i, 1); continue; }
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vy *= d;
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += p.grow * dt;
        p.angle += p.spin * dt;
      }
    }

    draw(ctx) {
      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        const a = U.clamp(p.life / p.maxLife, 0, 1);
        ctx.globalAlpha = p.type === 'smoke' ? a * 0.5 : a;
        if (p.glow) ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color;
        if (p.type === 'circle') {
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, U.TAU); ctx.fill();
        } else if (p.type === 'smoke') {
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, U.TAU); ctx.fill();
        } else if (p.type === 'spark') {
          const len = Math.max(2, p.size * 2);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.fillRect(-len, -p.size * 0.35, len, Math.max(1, p.size * 0.7));
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        }
        if (p.glow) ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;
    }

    clear() { this.items.length = 0; }
  }

  class FloatingTexts {
    constructor() { this.items = []; }
    add(x, y, text, color, size) {
      this.items.push({
        x: x, y: y, text: text, color: color || '#ffd54a',
        size: size || 12, life: 1.3, maxLife: 1.3
      });
      if (this.items.length > 24) this.items.shift();
    }
    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const t = this.items[i];
        t.life -= dt;
        t.y -= 26 * dt;
        if (t.life <= 0) this.items.splice(i, 1);
      }
    }
    draw(ctx) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of this.items) {
        const a = U.clamp(t.life / t.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.font = 'bold ' + t.size + 'px "Courier New", monospace';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,.75)';
        ctx.strokeText(t.text, t.x, t.y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    }
    clear() { this.items.length = 0; }
  }

  class SkidMarks {
    constructor(max) {
      this.max = max || 420;
      this.items = [];
    }
    add(x, y, angle) {
      // two rear-wheel marks
      const rx = -Math.sin(angle), ry = Math.cos(angle);
      const fx = Math.cos(angle), fy = Math.sin(angle);
      for (let s = -1; s <= 1; s += 2) {
        if (this.items.length >= this.max) this.items.shift();
        this.items.push({
          x: x - fx * 12 + rx * 9 * s,
          y: y - fy * 12 + ry * 9 * s,
          angle: angle,
          life: 7, maxLife: 7
        });
      }
    }
    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        this.items[i].life -= dt;
        if (this.items[i].life <= 0) this.items.splice(i, 1);
      }
    }
    draw(ctx) {
      for (const m of this.items) {
        ctx.globalAlpha = (m.life / m.maxLife) * 0.35;
        ctx.fillStyle = '#0b0d11';
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(m.angle);
        ctx.fillRect(-4, -1.6, 8, 3.2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    clear() { this.items.length = 0; }
  }

  G.Particles = Particles;
  G.FloatingTexts = FloatingTexts;
  G.SkidMarks = SkidMarks;
})(window.GTA);
