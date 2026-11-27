/* ============================================================
   SUNSET CITY — mission markers & mission logic
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  const TYPES = {
    delivery: {
      title: 'SPECIAL DELIVERY',
      label: 'DELIVERY',
      color: '#ff3d8b',
      icon: 'box',
      rewardBase: 260,
      bonusRate: 2,
      time: 105,
      text: 'Take the parcel to'
    },
    taxi: {
      title: 'TAXI FARE',
      label: 'TAXI',
      color: '#ffd54a',
      icon: 'taxi',
      rewardBase: 320,
      bonusRate: 2,
      time: 100,
      text: 'Drive the fare to'
    },
    race: {
      title: 'STREET RACE',
      label: 'RACE',
      color: '#3df0ff',
      icon: 'flag',
      rewardBase: 650,
      bonusRate: 5,
      time: 115,
      text: 'Hit every checkpoint'
    },
    rescue: {
      title: 'EMERGENCY RESCUE',
      label: 'RESCUE',
      color: '#ff4d5e',
      icon: 'cross',
      rewardBase: 420,
      bonusRate: 3,
      time: 80,
      text: 'Rush the patient to'
    }
  };

  class MissionManager {
    constructor(city) {
      this.city = city;
      this.active = null;
      this.cooldowns = { delivery: 0, taxi: 0, race: 0, rescue: 0 };
      this.completed = 0;
      this.markers = [
        this._marker('delivery', city.spots.delivery, 'DELIVERY'),
        this._marker('taxi', city.spots.taxi, 'TAXI STAND'),
        this._marker('race', city.spots.race, 'STREET RACE'),
        this._marker('rescue', city.spots.rescue, 'RESCUE')
      ];
      this.pulse = 0;
    }

    _marker(type, spot, label) {
      return {
        type: type,
        x: spot.x,
        y: spot.y,
        label: label || TYPES[type].label,
        color: TYPES[type].color,
        icon: TYPES[type].icon
      };
    }

    reset() {
      this.active = null;
      this.cooldowns = { delivery: 0, taxi: 0, race: 0, rescue: 0 };
    }

    update(dt, game) {
      this.pulse += dt;
      for (const k in this.cooldowns) {
        if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
      }
      const m = this.active;
      if (!m) return;

      if (m.type === 'race' && m.countdown > 0) {
        m.countdown -= dt;
        if (m.countdown <= 0) {
          m.countdown = 0;
          m.objective = 'Hit checkpoint 1 of ' + m.checkpoints.length + '.';
          game.ui.toast('GO!', 'gold');
          game.audio.pickup();
        }
        return;
      }

      m.timer -= dt;
      if (m.timer <= 0) {
        m.timer = 0;
        this._fail(game, 'Out of time.');
        return;
      }

      if (m.type === 'race') {
        if (!game.player.inVehicle) {
          this._fail(game, 'You left the race vehicle.');
          return;
        }
        const cp = m.checkpoints[m.index];
        if (cp && U.dist(game.player.x, game.player.y, cp.x, cp.y) < 88) {
          m.index++;
          game.addScore(25);
          game.audio.pickup();
          if (m.index >= m.checkpoints.length) {
            this._complete(game);
            return;
          }
          m.target = m.checkpoints[m.index];
          m.objective = 'Hit checkpoint ' + (m.index + 1) + ' of ' + m.checkpoints.length + '.';
          game.ui.toast('CHECKPOINT ' + m.index + ' / ' + m.checkpoints.length, 'success');
        }
        return;
      }

      // taxi/rescue: don't strand the passenger forever
      if ((m.type === 'taxi' || m.type === 'rescue')) {
        if (!game.player.inVehicle) {
          m.onFoot = (m.onFoot || 0) + dt;
          if (m.onFoot > 14) {
            this._fail(game, m.type === 'taxi' ? 'Your fare bailed out.' : 'The patient did not make it.');
            return;
          }
        } else {
          m.onFoot = 0;
        }
      }

      // mission target is completed via E; pulse is visual only
      m.progress = m.type === 'race'
        ? m.index / Math.max(1, m.checkpoints.length)
        : 1 - m.timer / m.timeLimit;
    }

    /* ============================================================
       INTERACTION
       ============================================================ */
    nearestMarker(x, y, range) {
      let best = null, bd = range * range;
      for (const mk of this.markers) {
        const d = U.dist2(x, y, mk.x, mk.y);
        if (d < bd) { bd = d; best = mk; }
      }
      return best;
    }

    isAtTarget(player) {
      if (!this.active || this.active.type === 'race') return false;
      const t = this.active.target;
      return U.dist2(player.x, player.y, t.x, t.y) < t.r * t.r;
    }

    tryInteract(game) {
      const p = game.player;

      // complete active objective
      if (this.active && this.active.type !== 'race') {
        const m = this.active;
        if (U.dist2(p.x, p.y, m.target.x, m.target.y) < m.target.r * m.target.r) {
          if ((m.type === 'taxi' || m.type === 'rescue')) {
            if (!p.inVehicle) {
              game.ui.toast('You need a vehicle to transport the passenger.', 'fail');
              return true;
            }
            if (p.inVehicle.speed > 45) {
              game.ui.toast('Stop the vehicle to drop off.', 'info');
              return true;
            }
          }
          this._complete(game);
          return true;
        }
      }

      if (this.active) return false;

      const mk = this.nearestMarker(p.x, p.y, 84);
      if (!mk) return false;

      if (this.cooldowns[mk.type] > 0) {
        game.ui.toast('That job is cooling down (' + Math.ceil(this.cooldowns[mk.type]) + 's).', 'info');
        return true;
      }

      if (mk.type === 'race' && !p.inVehicle) {
        game.ui.toast('You need a vehicle to enter the street race.', 'fail');
        return true;
      }

      this.start(mk.type, game);
      return true;
    }

    /* ============================================================
       START / COMPLETE / FAIL
       ============================================================ */
    start(type, game) {
      const cfg = TYPES[type];
      const p = game.player;
      const mission = {
        type: type,
        title: cfg.title,
        objective: '',
        timer: cfg.time,
        timeLimit: cfg.time,
        rewardBase: cfg.rewardBase,
        bonusRate: cfg.bonusRate,
        target: null,
        index: 0,
        progress: 0,
        countdown: 0,
        onFoot: 0
      };

      if (type === 'delivery') {
        const poi = this._randomPOI(game, p.x, p.y);
        mission.target = { x: poi.x, y: poi.y, r: 62, label: poi.name };
        mission.objective = cfg.text + ' ' + poi.name + '.';
      } else if (type === 'taxi') {
        const poi = this._randomPOI(game, p.x, p.y);
        mission.target = { x: poi.x, y: poi.y, r: 62, label: poi.name };
        mission.objective = cfg.text + ' ' + poi.name + '. Keep the cab in one piece.';
      } else if (type === 'rescue') {
        const hospital = this.city.pois.find(function (x) { return x.id === 'hospital'; });
        mission.target = { x: hospital.x, y: hospital.y, r: 64, label: hospital.name };
        mission.objective = 'Get the injured civilian to ' + hospital.name + '.';
      } else if (type === 'race') {
        mission.checkpoints = this._makeRaceRoute(game);
        mission.target = mission.checkpoints[0];
        mission.countdown = 3.0;
        mission.objective = 'Get ready… ' + mission.checkpoints.length + ' checkpoints.';
        mission.progress = 0;
      }

      this.active = mission;
      game.ui.toast(cfg.title + ' STARTED', 'gold');
      game.audio.pickup();
      game.save.persist();
    }

    _randomPOI(game, px, py) {
      const pool = this.city.pois.filter(function (p) {
        return p.id !== 'garage' && p.id !== 'precinct' && U.dist2(p.x, p.y, px, py) > 500 * 500;
      });
      return U.pick(pool.length ? pool : this.city.pois);
    }

    _makeRaceRoute(game) {
      const city = this.city;
      const cx = city.world / 2, cy = city.world / 2;
      const start = city.spots.race;
      let pool = city.intersections.filter(function (p) {
        return p.x > city.block && p.x < city.world - city.block &&
          p.y > city.block && p.y < city.world - city.block &&
          U.dist2(p.x, p.y, start.x, start.y) > 700 * 700;
      });
      if (pool.length < 6) pool = city.intersections.slice();
      pool = U.shuffle(pool.slice(), Math.random).slice(0, 7);
      pool.sort(function (a, b) {
        return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx);
      });
      return pool;
    }

    _complete(game) {
      const m = this.active;
      if (!m) return;
      const timeLeft = Math.max(0, m.timer);
      let reward = Math.round(m.rewardBase + timeLeft * m.bonusRate);
      if (m.type === 'taxi' && game.player.inVehicle) {
        const ratio = game.player.inVehicle.health / Math.max(1, game.player.inVehicle.maxHealth);
        reward += Math.round(60 * ratio);
      }
      this.active = null;
      this.completed++;
      this.cooldowns[m.type] = 12;
      game.missionComplete(m, reward);
    }

    _fail(game, reason) {
      const m = this.active;
      if (!m) return;
      this.active = null;
      this.cooldowns[m.type] = 8;
      game.missionFailed(m, reason);
    }

    abort(game, reason) {
      if (!this.active) return;
      this._fail(game, reason || 'Mission aborted.');
    }

    /* ============================================================
       HUD HELPERS
       ============================================================ */
    getTarget() {
      if (!this.active) return null;
      if (this.active.type === 'race') {
        const cp = this.active.checkpoints[this.active.index];
        if (!cp) return null;
        return { x: cp.x, y: cp.y, label: 'Checkpoint ' + (this.active.index + 1), color: '#3df0ff' };
      }
      const t = this.active.target;
      return { x: t.x, y: t.y, label: t.label, color: '#56f28a' };
    }

    getPrompt(game) {
      if (this.active) {
        if (this.active.type === 'race') {
          if (this.active.countdown > 0) return null;
          return null;
        }
        if (this.isAtTarget(game.player)) {
          if ((this.active.type === 'taxi' || this.active.type === 'rescue') && !game.player.inVehicle) {
            return { text: 'A vehicle is required' };
          }
          return { key: 'E', text: 'Complete ' + TYPES[this.active.type].label.toLowerCase() };
        }
        return null;
      }
      const mk = this.nearestMarker(game.player.x, game.player.y, 84);
      if (!mk) return null;
      if (this.cooldowns[mk.type] > 0) {
        return { key: null, text: mk.label + ' cooling down ' + Math.ceil(this.cooldowns[mk.type]) + 's' };
      }
      return { key: 'E', text: 'Start ' + mk.label.toLowerCase() + ' job' };
    }

    /* ============================================================
       RENDER
       ============================================================ */
    draw(ctx, game) {
      const time = game.time;
      for (const mk of this.markers) {
        this._drawStartMarker(ctx, mk, time, game);
      }
      const m = this.active;
      if (!m) return;

      if (m.type === 'race') {
        for (let i = 0; i < m.checkpoints.length; i++) {
          const cp = m.checkpoints[i];
          const isNext = i === m.index;
          const done = i < m.index;
          if (!isNext && !done) continue;
          ctx.save();
          ctx.translate(cp.x, cp.y);
          const col = done ? 'rgba(86,242,138,.25)' : '#3df0ff';
          ctx.strokeStyle = col;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, 54, 0, U.TAU); ctx.stroke();
          ctx.globalAlpha = 0.12;
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(0, 0, 54, 0, U.TAU); ctx.fill();
          ctx.globalAlpha = 1;
          if (isNext) {
            const pulse = (Math.sin(time * 5) + 1) / 2;
            ctx.globalAlpha = 0.25 + pulse * 0.3;
            ctx.beginPath(); ctx.arc(0, 0, 30 + pulse * 14, 0, U.TAU); ctx.stroke();
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#06131a';
            ctx.strokeStyle = '#3df0ff';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(0, 0, 16, 0, U.TAU); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#bffaff';
            ctx.font = 'bold 14px "Courier New", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(i + 1), 0, 1);
            ctx.font = 'bold 9px "Courier New", monospace';
            ctx.fillStyle = '#9deff8';
            ctx.fillText('CHECKPOINT', 0, -70);
          }
          ctx.restore();
        }
      } else {
        this._drawTarget(ctx, m, time);
      }
    }

    _drawStartMarker(ctx, mk, time, game) {
      const cd = this.cooldowns[mk.type] || 0;
      const pulse = (Math.sin(time * 3 + mk.x * 0.01) + 1) / 2;
      const r = 24 + pulse * 5;
      ctx.save();
      ctx.translate(mk.x, mk.y);
      ctx.globalAlpha = cd > 0 ? 0.22 : 0.85;
      ctx.strokeStyle = mk.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.stroke();
      ctx.globalAlpha = cd > 0 ? 0.08 : 0.16;
      ctx.fillStyle = mk.color;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
      ctx.globalAlpha = cd > 0 ? 0.4 : 1;
      // icon disc
      ctx.fillStyle = 'rgba(6,10,18,.92)';
      ctx.strokeStyle = mk.color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, U.TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = mk.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (mk.icon === 'box') {
        ctx.fillRect(-6, -5, 12, 10);
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.fillRect(-6, -1, 12, 2);
        ctx.fillRect(-1, -5, 2, 10);
      } else if (mk.icon === 'taxi') {
        ctx.font = 'bold 13px "Courier New", monospace';
        ctx.fillText('T', 0, 1);
      } else if (mk.icon === 'flag') {
        ctx.fillRect(-5, -8, 2, 16);
        ctx.beginPath(); ctx.moveTo(-3, -8); ctx.lineTo(8, -3); ctx.lineTo(-3, 1); ctx.closePath(); ctx.fill();
      } else if (mk.icon === 'cross') {
        ctx.fillRect(-2, -7, 4, 14);
        ctx.fillRect(-7, -2, 14, 4);
      }
      // label
      ctx.globalAlpha = 1;
      ctx.font = 'bold 9px "Courier New", monospace';
      const label = cd > 0 ? mk.label + ' ' + Math.ceil(cd) + 's' : mk.label;
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(4,8,14,.82)';
      ctx.fillRect(-tw / 2, 28, tw, 14);
      ctx.strokeStyle = U.rgba(mk.color, 0.45);
      ctx.lineWidth = 1;
      ctx.strokeRect(-tw / 2, 28, tw, 14);
      ctx.fillStyle = cd > 0 ? '#7d8aa3' : mk.color;
      ctx.fillText(label, 0, 35);
      ctx.restore();
    }

    _drawTarget(ctx, m, time) {
      const t = m.target;
      if (!t) return;
      const pulse = (Math.sin(time * 4) + 1) / 2;
      const r = t.r || 60;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.strokeStyle = 'rgba(86,242,138,.9)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, r * (0.72 + pulse * 0.08), 0, U.TAU); ctx.stroke();
      ctx.globalAlpha = 0.12 + pulse * 0.06;
      ctx.fillStyle = '#56f28a';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, U.TAU); ctx.fill();
      ctx.globalAlpha = 1;
      // vertical beacon
      const grad = ctx.createLinearGradient(0, -90, 0, 0);
      grad.addColorStop(0, 'rgba(86,242,138,0)');
      grad.addColorStop(1, 'rgba(86,242,138,.5)');
      ctx.fillStyle = grad;
      ctx.fillRect(-2, -90, 4, 90);
      // diamond
      ctx.fillStyle = '#56f28a';
      ctx.save();
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = t.label || 'TARGET';
      const tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = 'rgba(4,8,14,.85)';
      ctx.fillRect(-tw / 2, -122, tw, 16);
      ctx.strokeStyle = 'rgba(86,242,138,.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-tw / 2, -122, tw, 16);
      ctx.fillStyle = '#9dffbe';
      ctx.fillText(label, 0, -114);
      ctx.restore();
    }
  }

  MissionManager.TYPES = TYPES;
  G.MissionManager = MissionManager;
})(window.GTA);
