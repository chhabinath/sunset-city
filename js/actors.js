/* ============================================================
   SUNSET CITY — player & pedestrian actors
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  const SKIN = ['#e8b98a', '#c98e63', '#8f5d3e', '#f0cba4', '#6f452e', '#d9a273'];
  const SHIRTS = ['#c74b50', '#4b7bc7', '#d8b34a', '#5aa06a', '#8b5fb5', '#3aa0a0', '#d07a3a', '#c9c9c9', '#e05a9a', '#4e5a6b'];
  const PANTS = ['#2c3444', '#3c3a33', '#222833', '#4a3f38', '#2e3b4a'];
  const HAIR = ['#2a1f1a', '#4a3424', '#151515', '#7a5a34', '#b0a08a'];

  class Player {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.angle = -Math.PI / 2;
      this.vx = 0;
      this.vy = 0;
      this.radius = 9;
      this.maxHealth = 100;
      this.health = 100;
      this.inVehicle = null;
      this.walkPhase = 0;
      this.sinceDamage = 99;
      this.hurtFlash = 0;
      this.sprinting = false;
      this.dead = false;
      this.skin = '#e8b98a';
      this.shirt = '#2e9fd0';
      this.pants = '#2c3444';
      this.hair = '#2a1f1a';
    }

    reset(x, y) {
      this.x = x; this.y = y;
      this.vx = this.vy = 0;
      this.angle = -Math.PI / 2;
      this.health = this.maxHealth;
      this.inVehicle = null;
      this.dead = false;
      this.sinceDamage = 99;
      this.hurtFlash = 0;
    }

    update(dt, input, game) {
      if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2);
      this.sinceDamage += dt;
      if (this.sinceDamage > 8 && this.health < this.maxHealth) {
        this.health = Math.min(this.maxHealth, this.health + 2.2 * dt);
      }

      if (this.inVehicle) {
        const v = this.inVehicle;
        this.x = v.x; this.y = v.y; this.angle = v.angle;
        this.vx = v.vx; this.vy = v.vy;
        this.walkPhase += dt * 2;
        return;
      }

      let ix = input ? input.axisX() : 0;
      let iy = input ? input.axisY() : 0;
      const mag = Math.hypot(ix, iy);
      if (mag > 1) { ix /= mag; iy /= mag; }
      this.sprinting = !!(input && input.sprint()) && mag > 0.1;
      const speed = this.sprinting ? 248 : 158;
      const targetVx = ix * speed;
      const targetVy = iy * speed;

      this.vx = U.damp(this.vx, targetVx, 14, dt);
      this.vy = U.damp(this.vy, targetVy, 14, dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      const res = game.city.resolveCircle(this.x, this.y, this.radius);
      this.x = res.x; this.y = res.y;
      this.x = U.clamp(this.x, 12, game.city.world - 12);
      this.y = U.clamp(this.y, 12, game.city.world - 12);

      const moving = Math.hypot(this.vx, this.vy);
      if (moving > 12) {
        this.angle = U.angleLerp(this.angle, Math.atan2(this.vy, this.vx), 1 - Math.exp(-12 * dt));
        this.walkPhase += moving * dt * 0.085;
      } else {
        this.walkPhase += dt * 1.5;
      }
    }

    damage(amount, game, sourceX, sourceY) {
      if (this.dead) return;
      this.health -= amount;
      this.sinceDamage = 0;
      this.hurtFlash = 1;
      if (game) {
        game.shake(4 + amount * 0.2);
        if (game.ui) game.ui.damageFlash(amount);
      }
      if (sourceX != null) {
        const a = Math.atan2(this.y - sourceY, this.x - sourceX);
        this.vx += Math.cos(a) * 90;
        this.vy += Math.sin(a) * 90;
      }
      if (this.health <= 0) {
        this.health = 0;
        this.dead = true;
        if (game) game.playerWasted();
      }
    }

    draw(ctx, game) {
      if (this.inVehicle || this.dead) return;
      const x = this.x, y = this.y;
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 3, 8, 5, 0, 0, U.TAU);
      ctx.fill();

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.angle);

      const walk = Math.sin(this.walkPhase) * (this.sprinting ? 5 : 3.4);
      const walk2 = Math.sin(this.walkPhase + Math.PI) * (this.sprinting ? 5 : 3.4);

      // legs
      ctx.fillStyle = this.pants;
      ctx.fillRect(-8 + walk, -5, 8, 4);
      ctx.fillRect(-8 + walk2, 1, 8, 4);
      // shoes
      ctx.fillStyle = '#15181e';
      ctx.fillRect(-9 + walk, -5, 3, 4);
      ctx.fillRect(-9 + walk2, 1, 3, 4);

      // arms
      ctx.fillStyle = U.shade(this.shirt, -12);
      ctx.fillRect(0 + walk2 * 0.5, -7, 6, 3);
      ctx.fillRect(0 + walk * 0.5, 4, 6, 3);

      // torso
      ctx.fillStyle = this.shirt;
      U.roundRect(ctx, -5, -6, 11, 12, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.16)';
      ctx.fillRect(-3, -5, 6, 2);
      // backpack
      ctx.fillStyle = '#31394a';
      ctx.fillRect(-7, -4, 3, 8);

      // head
      ctx.fillStyle = this.skin;
      ctx.beginPath();
      ctx.arc(4, 0, 5.2, 0, U.TAU);
      ctx.fill();
      // hair
      ctx.fillStyle = this.hair;
      ctx.beginPath();
      ctx.arc(2.8, 0, 4.6, Math.PI * 0.55, Math.PI * 1.45);
      ctx.fill();
      ctx.fillRect(1, -4.5, 2.5, 9);
      // eye hint
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(7, -2.2, 1.3, 1.3);
      ctx.fillRect(7, 1, 1.3, 1.3);

      if (this.hurtFlash > 0) {
        ctx.globalAlpha = this.hurtFlash * 0.5;
        ctx.fillStyle = '#ff4d5e';
        ctx.beginPath(); ctx.arc(0, 0, 10, 0, U.TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();

      // sprint dust
      if (this.sprinting && game && game.particles && Math.random() < 0.15) {
        game.particles.spawn(x - Math.cos(this.angle) * 8, y - Math.sin(this.angle) * 8, {
          vx: U.rand(-10, 10), vy: U.rand(-10, 10), life: 0.35,
          size: 2, color: 'rgba(170,175,185,.35)', type: 'circle', glow: false, drag: 2
        });
      }
    }
  }

  class Pedestrian {
    constructor(x, y, city, opts) {
      opts = opts || {};
      this.x = x;
      this.y = y;
      this.city = city;
      this.state = 'walk';
      this.angle = U.rand(0, U.TAU);
      this.speed = U.rand(28, 52);
      this.phase = U.rand(0, U.TAU);
      this.id = U.uid('ped');
      this.skin = U.pick(SKIN);
      this.shirt = U.pick(SHIRTS);
      this.pants = U.pick(PANTS);
      this.hair = U.pick(HAIR);
      this.hat = Math.random() < 0.18;
      this.scale = U.rand(0.9, 1.08);
      this.downTimer = 0;
      this.fleeTimer = 0;
      this.idleTimer = 0;
      this.threat = { x: 0, y: 0 };
      this.route = null;
      this.routeIdx = 0;
      this.target = null;
      this.panicCooldown = 0;
      this.dead = false;
      this._makeRoute();
      if (opts.state) this.state = opts.state;
      if (opts.angle != null) this.angle = opts.angle;
    }

    _makeRoute() {
      const city = this.city;
      const B = city.block;
      const rng = Math.random;
      const i = Math.floor(rng() * city.grid);
      const j = Math.floor(rng() * city.grid);
      const bx = i * B + city.roadHalf;
      const by = j * B + city.roadHalf;
      const bs = B - city.roadHalf * 2;
      const inset = 10;
      const x0 = bx + inset, y0 = by + inset;
      const x1 = bx + bs - inset, y1 = by + bs - inset;
      this.route = [
        { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }
      ];
      // spawn on a random edge, then head to the next corner
      const edge = Math.floor(rng() * 4);
      const t = rng();
      let sx, sy;
      if (edge === 0) { sx = U.lerp(x0, x1, t); sy = y0; }
      else if (edge === 1) { sx = x1; sy = U.lerp(y0, y1, t); }
      else if (edge === 2) { sx = U.lerp(x0, x1, 1 - t); sy = y1; }
      else { sx = x0; sy = U.lerp(y0, y1, 1 - t); }
      this.x = sx; this.y = sy;
      const cw = rng() < 0.5;
      this.routeIdx = (edge + (cw ? 1 : 3)) % 4;
      this.target = this.route[this.routeIdx];
      this.angle = Math.atan2(this.target.y - sy, this.target.x - sx);
    }

    fleeFrom(x, y, game) {
      if (this.state === 'downed' || this.dead) return;
      this.state = 'flee';
      this.fleeTimer = U.rand(3.2, 5.5);
      this.threat.x = x;
      this.threat.y = y;
      this.phase = 0;
    }

    knockDown(game) {
      if (this.state === 'downed' || this.dead) return;
      this.state = 'downed';
      this.downTimer = U.rand(4.5, 6.5);
      if (game) {
        game.particles.burst(this.x, this.y, 10, {
          colors: ['#ffd54a', '#ffffff', '#ff9a5a'], speedMin: 30, speedMax: 120,
          sizeMin: 1.5, sizeMax: 3.5, lifeMin: 0.3, lifeMax: 0.7, glow: true
        });
      }
    }

    update(dt, game) {
      if (this.dead) return;
      this.phase += dt * (this.state === 'flee' ? 14 : 7);

      if (this.state === 'downed') {
        this.downTimer -= dt;
        if (this.downTimer <= 0) {
          this.state = 'walk';
          this._makeRoute();
        }
        return;
      }

      if (this.state === 'flee') {
        this.fleeTimer -= dt;
        const a = Math.atan2(this.y - this.threat.y, this.x - this.threat.x) + Math.sin(this.phase * 0.5) * 0.2;
        const sp = 105;
        this.x += Math.cos(a) * sp * dt;
        this.y += Math.sin(a) * sp * dt;
        this.angle = a;
        const res = game.city.resolveCircle(this.x, this.y, 7);
        this.x = res.x; this.y = res.y;
        this.x = U.clamp(this.x, 20, game.city.world - 20);
        this.y = U.clamp(this.y, 20, game.city.world - 20);
        if (this.fleeTimer <= 0) {
          this.state = 'walk';
          this._makeRoute();
        }
        return;
      }

      if (this.state === 'idle') {
        this.idleTimer -= dt;
        if (this.idleTimer <= 0) this.state = 'walk';
        return;
      }

      // walking
      if (!this.target) { this._makeRoute(); return; }
      const dx = this.target.x - this.x, dy = this.target.y - this.y;
      const d = Math.hypot(dx, dy);
      if (d < 4) {
        this.routeIdx = (this.routeIdx + 1) % 4;
        this.target = this.route[this.routeIdx];
        if (Math.random() < 0.1) { this.state = 'idle'; this.idleTimer = U.rand(0.8, 2.2); }
        return;
      }
      const a = Math.atan2(dy, dx);
      this.angle = U.angleLerp(this.angle, a, 1 - Math.exp(-8 * dt));
      const sp = this.speed;
      this.x += Math.cos(a) * sp * dt;
      this.y += Math.sin(a) * sp * dt;
    }

    draw(ctx) {
      const s = this.scale;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath();
      ctx.ellipse(this.x + 2, this.y + 3, 7 * s, 4.2 * s, 0, 0, U.TAU);
      ctx.fill();

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);

      if (this.state === 'downed') {
        ctx.fillStyle = this.shirt;
        U.roundRect(ctx, -9, -4, 15, 8, 3);
        ctx.fill();
        ctx.fillStyle = this.skin;
        ctx.beginPath(); ctx.arc(7, 0, 4, 0, U.TAU); ctx.fill();
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(6, -2); ctx.lineTo(8, 0); ctx.moveTo(8, -2); ctx.lineTo(6, 0); ctx.stroke();
        ctx.restore();
        return;
      }

      const running = this.state === 'flee';
      const walk = Math.sin(this.phase) * (running ? 5 : 3) * s;
      const walk2 = Math.sin(this.phase + Math.PI) * (running ? 5 : 3) * s;

      // legs
      ctx.fillStyle = this.pants;
      ctx.fillRect(-7 * s + walk, -4 * s, 7 * s, 3.4 * s);
      ctx.fillRect(-7 * s + walk2, 0.8 * s, 7 * s, 3.4 * s);
      // arms
      ctx.fillStyle = U.shade(this.shirt, -14);
      if (running) {
        ctx.fillRect(1, -8 * s, 5 * s, 2.6 * s);
        ctx.fillRect(1, 5.5 * s, 5 * s, 2.6 * s);
      } else {
        ctx.fillRect(walk2 * 0.4, -6.5 * s, 5 * s, 2.6 * s);
        ctx.fillRect(walk * 0.4, 4 * s, 5 * s, 2.6 * s);
      }
      // torso
      ctx.fillStyle = this.shirt;
      U.roundRect(ctx, -4.5 * s, -5 * s, 10 * s, 10 * s, 2.5 * s);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.fillRect(-3 * s, -4 * s, 5 * s, 1.8 * s);
      // head
      ctx.fillStyle = this.skin;
      ctx.beginPath(); ctx.arc(4.5 * s, 0, 4.4 * s, 0, U.TAU); ctx.fill();
      // hair
      ctx.fillStyle = this.hair;
      ctx.beginPath(); ctx.arc(3.4 * s, 0, 3.9 * s, Math.PI * 0.55, Math.PI * 1.45); ctx.fill();
      if (this.hat) {
        ctx.fillStyle = '#d8b34a';
        ctx.beginPath(); ctx.arc(3.6 * s, 0, 3.6 * s, 0, U.TAU); ctx.fill();
        ctx.fillStyle = '#a8812c';
        ctx.fillRect(3.6 * s, -3.4 * s, 3.2 * s, 6.8 * s);
      }
      ctx.restore();
    }
  }

  G.Player = Player;
  G.Pedestrian = Pedestrian;
})(window.GTA);
