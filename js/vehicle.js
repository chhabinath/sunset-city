/* ============================================================
   SUNSET CITY — vehicles & arcade driving physics
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  const SPECS = {
    sedan: {
      w: 44, h: 22, maxSpeed: 330, accel: 240, brake: 540, reverse: 130,
      turn: 2.55, grip: 6.2, mass: 1, health: 120, name: 'SEDAN'
    },
    sports: {
      w: 47, h: 21, maxSpeed: 420, accel: 330, brake: 580, reverse: 150,
      turn: 2.85, grip: 6.9, mass: 0.92, health: 105, name: 'SPORTS'
    },
    taxi: {
      w: 45, h: 22, maxSpeed: 340, accel: 250, brake: 530, reverse: 135,
      turn: 2.6, grip: 6.1, mass: 1, health: 130, name: 'TAXI'
    },
    van: {
      w: 51, h: 25, maxSpeed: 285, accel: 195, brake: 470, reverse: 115,
      turn: 2.2, grip: 5.4, mass: 1.45, health: 185, name: 'VAN'
    },
    truck: {
      w: 58, h: 27, maxSpeed: 250, accel: 170, brake: 440, reverse: 100,
      turn: 2.0, grip: 5.0, mass: 1.8, health: 240, name: 'TRUCK'
    },
    police: {
      w: 46, h: 23, maxSpeed: 435, accel: 345, brake: 620, reverse: 170,
      turn: 3.0, grip: 7.3, mass: 1.15, health: 175, name: 'POLICE CRUISER'
    },
    ambulance: {
      w: 53, h: 26, maxSpeed: 320, accel: 215, brake: 490, reverse: 130,
      turn: 2.35, grip: 5.9, mass: 1.6, health: 210, name: 'AMBULANCE'
    },
    personal: {
      w: 48, h: 21, maxSpeed: 400, accel: 315, brake: 590, reverse: 150,
      turn: 2.9, grip: 7.1, mass: 0.95, health: 125, name: 'SUNSET GT'
    }
  };

  const BODY_COLORS = {
    sedan: ['#b8454c', '#3f6fb5', '#c7a53f', '#4f8f62', '#7b56a8', '#b9bec7', '#3f4a5c', '#c06a34'],
    sports: ['#e04646', '#36c2c9', '#e0b03a', '#8a52d6', '#e05a9a'],
    taxi: ['#e0b93e'],
    van: ['#9aa0a8', '#b0673c', '#4e7c8c', '#c7c2b4'],
    truck: ['#8a5c3c', '#4c5f74', '#7a7a7a'],
    police: ['#e7ecf2'],
    ambulance: ['#eef2f6'],
    personal: ['#32d6e6']
  };

  // pre-rendered headlight cone
  let coneSprite = null;
  function getCone() {
    if (coneSprite) return coneSprite;
    const c = U.canvas(256, 180);
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 90, 256, 90);
    grd.addColorStop(0, 'rgba(255,240,190,.42)');
    grd.addColorStop(0.35, 'rgba(255,235,170,.18)');
    grd.addColorStop(1, 'rgba(255,230,160,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, 90);
    g.lineTo(256, 8);
    g.lineTo(256, 172);
    g.closePath();
    g.fill();
    coneSprite = c;
    return c;
  }

  class Vehicle {
    constructor(x, y, angle, type, opts) {
      opts = opts || {};
      this.type = type || 'sedan';
      this.spec = SPECS[this.type] || SPECS.sedan;
      this.id = U.uid('car');
      this.x = x;
      this.y = y;
      this.angle = angle || 0;
      this.vx = 0;
      this.vy = 0;
      this.speed = 0;
      this.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      this.driver = null;
      this.ai = null;
      this.aiState = null;
      this.parked = !!opts.parked;
      this.personal = !!opts.personal;
      this.color = opts.color || U.pick(BODY_COLORS[this.type] || BODY_COLORS.sedan);
      this.upgrades = opts.upgrades || { engine: 0, handling: 0, armor: 0, nitro: 0 };
      this.maxHealth = this.spec.health * (1 + 0.25 * this.upgrades.armor);
      this.health = opts.health != null ? opts.health : this.maxHealth;
      this.destroyed = false;
      this.nitro = 100;
      this.nitroActive = false;
      this.braking = false;
      this.steerVisual = 0;
      this.wheelSpin = 0;
      this.damageFlash = 0;
      this.smokeTimer = 0;
      this.skidTimer = 0;
      this.honkCooldown = 0;
      this.name = this.personal ? 'SUNSET GT' : this.spec.name;
      this.parkedByAI = false;
      this.stuckTime = 0;
      this.reverseTime = 0;
      this.lastX = x;
      this.lastY = y;
    }

    getMaxSpeed() {
      const boost = 1 + 0.085 * this.upgrades.engine;
      return this.spec.maxSpeed * boost;
    }
    getAccel() {
      return this.spec.accel * (1 + 0.13 * this.upgrades.engine);
    }
    getTurn() {
      return this.spec.turn * (1 + 0.055 * this.upgrades.handling);
    }
    getGrip() {
      return this.spec.grip * (1 + 0.075 * this.upgrades.handling);
    }
    getMaxHealth() {
      return this.spec.health * (1 + 0.25 * this.upgrades.armor);
    }
    getSpeedKmh() { return U.kmh(this.speed); }

    getForward() { return { x: Math.cos(this.angle), y: Math.sin(this.angle) }; }
    getRight() { return { x: -Math.sin(this.angle), y: Math.cos(this.angle) }; }

    getCircles() {
      const f = this.getForward();
      const off = this.spec.w * 0.24;
      const r = this.spec.h * 0.54;
      return [
        { x: this.x + f.x * off, y: this.y + f.y * off, r: r },
        { x: this.x - f.x * off, y: this.y - f.y * off, r: r }
      ];
    }

    update(dt, game) {
      if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 3);
      if (this.honkCooldown > 0) this.honkCooldown -= dt;

      if (this.destroyed) {
        const d = Math.exp(-2.5 * dt);
        this.vx *= d; this.vy *= d;
        this.x += this.vx * dt; this.y += this.vy * dt;
        this.speed = U.len(this.vx, this.vy);
        return;
      }

      const c = this.controls || { throttle: 0, steer: 0, handbrake: false, nitro: false };
      const hasControl = this.driver === 'player' || !!this.ai;
      if (!hasControl) {
        c.throttle = 0; c.steer = 0; c.handbrake = false; c.nitro = false;
      }

      let f = this.getForward();
      let r = this.getRight();
      let vf = this.vx * f.x + this.vy * f.y;
      let vl = this.vx * r.x + this.vy * r.y;

      this.nitroActive = false;
      let maxSpeed = this.getMaxSpeed();
      if (this.personal && c.nitro && this.nitro > 0.5 && vf > 20) {
        this.nitroActive = true;
        maxSpeed *= 1.35;
        this.nitro = Math.max(0, this.nitro - 32 * dt);
      } else {
        this.nitro = Math.min(100, this.nitro + 6 * dt);
      }

      if (c.throttle > 0) {
        if (vf < -4) vf += this.spec.brake * dt;
        else vf += this.getAccel() * c.throttle * (this.nitroActive ? 1.75 : 1) * dt;
        this.braking = false;
      } else if (c.throttle < 0) {
        if (vf > 6) { vf -= this.spec.brake * dt; this.braking = true; }
        else { vf += this.getAccel() * 0.55 * c.throttle * dt; this.braking = false; }
      } else {
        this.braking = false;
      }

      // rolling resistance
      vf *= Math.exp(-0.42 * dt);
      if (c.handbrake) vf *= Math.exp(-1.7 * dt);
      vf = U.clamp(vf, -this.spec.reverse, maxSpeed);

      // lateral grip
      let grip = this.getGrip();
      if (game && game.weather) grip *= game.weather.grip;
      if (c.handbrake) grip *= 0.28;
      if (this.destroyed) grip *= 0.2;
      vl *= Math.exp(-grip * dt);

      // steering
      const steerFactor = U.clamp(Math.abs(vf) / 110, 0, 1);
      const dir = vf < -2 ? -1 : 1;
      this.angle += c.steer * this.getTurn() * dt * steerFactor * dir;
      this.steerVisual = U.damp(this.steerVisual, c.steer, 12, dt);
      this.wheelSpin += vf * dt * 0.2;

      f = this.getForward();
      r = this.getRight();
      this.vx = f.x * vf + r.x * vl;
      this.vy = f.y * vf + r.y * vl;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.speed = U.len(this.vx, this.vy);
      this.drift = Math.abs(vl);

      // skid marks
      if (game && game.skids && !this.destroyed) {
        if ((c.handbrake || this.drift > 55) && this.speed > 70 && this.driver) {
          this.skidTimer -= dt;
          if (this.skidTimer <= 0) {
            game.skids.add(this.x, this.y, this.angle);
            this.skidTimer = 0.035;
          }
        } else {
          this.skidTimer = 0;
        }
      }

      // damage smoke / fire
      if (game && game.particles && !this.parked) {
        this.smokeTimer -= dt;
        const ratio = this.health / Math.max(1, this.maxHealth);
        if (ratio < 0.4 && this.smokeTimer <= 0) {
          game.particles.smoke(this.x + f.x * 10, this.y + f.y * 10, 1, ratio < 0.2 ? 'rgba(45,45,50,.6)' : 'rgba(95,100,110,.42)');
          if (ratio < 0.16) {
            game.particles.spawn(this.x - f.x * 8, this.y - f.y * 8, {
              vx: U.rand(-25, 25), vy: U.rand(-45, -10), life: U.rand(0.2, 0.5),
              size: U.rand(2, 5), color: U.pick(['#ffb02e', '#ff5a2e', '#ffd54a']),
              type: 'circle', glow: true, drag: 1
            });
          }
          this.smokeTimer = 0.09;
        }
      }
    }

    takeDamage(amount, game) {
      if (this.destroyed || amount <= 0) return;
      this.health -= amount;
      this.damageFlash = 1;
      if (this.health <= 0) {
        this.health = 0;
        this.destroyed = true;
        this.controls.throttle = 0;
        if (game) game.explodeVehicle(this);
      }
    }

    repair() {
      this.destroyed = false;
      this.health = this.getMaxHealth();
      this.damageFlash = 0;
    }

    reset(x, y, angle) {
      this.x = x; this.y = y; this.angle = angle || 0;
      this.vx = this.vy = 0; this.speed = 0;
      this.health = this.getMaxHealth();
      this.destroyed = false;
      this.driver = null;
      this.ai = null;
      this.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      this.nitro = 100;
      this.damageFlash = 0;
    }

    /* ============================================================
       RENDER
       ============================================================ */
    draw(ctx, game) {
      const w = this.spec.w, h = this.spec.h;
      const t = this.type;

      // shadow
      ctx.save();
      ctx.translate(this.x + 3, this.y + 4);
      ctx.rotate(this.angle);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      U.roundRect(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);

      // wheels
      const wheelSteer = this.steerVisual * 0.45;
      const wheelPositions = [
        { x: w * 0.3, y: -h / 2, s: wheelSteer },
        { x: w * 0.3, y: h / 2, s: wheelSteer },
        { x: -w * 0.3, y: -h / 2, s: 0 },
        { x: -w * 0.3, y: h / 2, s: 0 }
      ];
      ctx.fillStyle = '#111419';
      for (const wp of wheelPositions) {
        ctx.save();
        ctx.translate(wp.x, wp.y);
        ctx.rotate(wp.s);
        ctx.fillRect(-5, -2, 10, 4);
        ctx.restore();
      }

      // body
      const body = this.destroyed ? '#2a2b2f' : this.color;
      ctx.fillStyle = U.shade(body, -18);
      U.roundRect(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.fillStyle = body;
      U.roundRect(ctx, -w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, 5);
      ctx.fill();
      // body highlight
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.fillRect(-w * 0.32, -h / 2 + 2.5, w * 0.5, 2);
      // lower shade
      ctx.fillStyle = 'rgba(0,0,0,.22)';
      ctx.fillRect(-w * 0.34, h / 2 - 4, w * 0.68, 2.5);

      // roof / cabin
      ctx.fillStyle = U.shade(body, -30);
      U.roundRect(ctx, -w * 0.16, -h * 0.32, w * 0.34, h * 0.64, 4);
      ctx.fill();
      // windscreen
      ctx.fillStyle = 'rgba(30,52,70,.95)';
      U.roundRect(ctx, w * 0.16, -h * 0.3, w * 0.12, h * 0.6, 3);
      ctx.fill();
      // rear window
      ctx.fillStyle = 'rgba(22,38,54,.9)';
      U.roundRect(ctx, -w * 0.25, -h * 0.26, w * 0.07, h * 0.52, 2);
      ctx.fill();
      // roof highlight
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      ctx.fillRect(-w * 0.12, -h * 0.2, w * 0.2, 2);

      // police livery
      if (t === 'police') {
        ctx.fillStyle = '#2e4a8a';
        ctx.fillRect(-w * 0.36, -h / 2 + 2, w * 0.18, h - 4);
        ctx.fillStyle = '#dbe6f5';
        ctx.fillRect(-w * 0.16, -h / 2 + 2, w * 0.06, h - 4);
        // light bar
        const flash = Math.floor((game ? game.time : 0) * 8) % 2 === 0;
        ctx.fillStyle = '#101319';
        ctx.fillRect(-3, -h * 0.22, 7, h * 0.44);
        ctx.fillStyle = flash ? '#ff2d4a' : '#3a63ff';
        ctx.fillRect(-2, -h * 0.2, 5, h * 0.19);
        ctx.fillStyle = flash ? '#3a63ff' : '#ff2d4a';
        ctx.fillRect(-2, h * 0.01, 5, h * 0.19);
      }

      // taxi livery
      if (t === 'taxi') {
        ctx.fillStyle = '#1c1e22';
        ctx.fillRect(-w * 0.05, -3, 8, 6);
        ctx.fillStyle = '#ffe27a';
        ctx.fillRect(-w * 0.05 + 1, -2, 6, 4);
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        for (let i = 0; i < 4; i++) ctx.fillRect(-w * 0.34 + i * 6, h / 2 - 6, 3, 3);
      }

      // ambulance
      if (t === 'ambulance') {
        ctx.fillStyle = '#d63a4a';
        ctx.fillRect(-w * 0.1, -h / 2 + 2, w * 0.2, h - 4);
        ctx.fillStyle = '#fff';
        ctx.fillRect(-1.5, -4, 3, 8);
        ctx.fillRect(-4, -1.5, 8, 3);
      }

      // headlights / tail lights
      ctx.fillStyle = '#fff2b8';
      ctx.fillRect(w / 2 - 3.5, -h * 0.34, 3, 3);
      ctx.fillRect(w / 2 - 3.5, h * 0.34 - 3, 3, 3);
      ctx.fillStyle = this.braking ? '#ff5566' : '#b32b38';
      ctx.fillRect(-w / 2 + 1, -h * 0.34, 2.5, 3);
      ctx.fillRect(-w / 2 + 1, h * 0.34 - 3, 2.5, 3);

      // damage flash
      if (this.damageFlash > 0) {
        ctx.globalAlpha = this.damageFlash * 0.45;
        ctx.fillStyle = '#ff5a5a';
        U.roundRect(ctx, -w / 2, -h / 2, w, h, 6);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (this.destroyed) {
        ctx.strokeStyle = 'rgba(255,90,40,.5)';
        ctx.lineWidth = 1.5;
        U.roundRect(ctx, -w / 2, -h / 2, w, h, 6);
        ctx.stroke();
      }

      // driver marker
      if (this.driver === 'player' && !this.personal) {
        ctx.fillStyle = 'rgba(61,240,255,.6)';
        ctx.fillRect(-1.5, -1.5, 3, 3);
      }

      ctx.restore();

      // headlights at night
      if (game && game.darkness > 0.25 && !this.parked && !this.destroyed && this.driver) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = U.clamp(game.darkness, 0, 0.75) * 0.8;
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        ctx.drawImage(getCone(), w / 2 - 4, -78, 210, 156);
        ctx.restore();
      }

      // police siren glow
      if (t === 'police' && game && game.wanted > 0 && !this.destroyed) {
        const flash = Math.floor((game.time || 0) * 8) % 2 === 0;
        const g = flash ? game.city.glows.red : game.city.glows.blue;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.7;
        ctx.drawImage(g, this.x - 70, this.y - 70, 140, 140);
        ctx.restore();
      }

      // personal car underglow
      if (this.personal && game && game.darkness > 0.2 && !this.destroyed) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35 * game.darkness;
        ctx.drawImage(game.city.glows.cyan, this.x - 60, this.y - 60, 120, 120);
        ctx.restore();
      }
    }
  }

  Vehicle.SPECS = SPECS;
  G.Vehicle = Vehicle;
})(window.GTA);
