/* ============================================================
   SUNSET CITY — HUD, menus, minimap, garage & map screens
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  const SCREENS = ['screenMenu', 'screenPause', 'screenSettings', 'screenLeaderboard', 'screenHelp', 'screenGarage', 'screenMap', 'screenDead', 'screenBusted'];

  class UI {
    constructor(game) {
      this.game = game;
      this.settingsReturn = 'menu';
      this.leaderboardReturn = 'menu';
      this.toastTimers = [];
      this.damageTimer = 0;
      this.minimapTimer = 0;
      this.cache = {};
      this.el = {};

      const ids = [
        'hud', 'hudCash', 'hudScore', 'healthFill', 'healthText', 'wantedStars',
        'missionTracker', 'missionTitle', 'missionObjective', 'missionTimer', 'missionProgress',
        'minimap', 'minimapWrap', 'clock', 'weatherTag', 'speedo', 'speedVal', 'speedFill',
        'nitroWrap', 'nitroFill', 'vehicleName', 'interactPrompt', 'promptText', 'toasts',
        'wantedFlash', 'damageVignette', 'loading', 'screenMenu', 'screenPause', 'screenSettings',
        'screenLeaderboard', 'screenLeaderboardList', 'screenHelp', 'screenGarage', 'screenMap',
        'screenDead', 'screenBusted', 'leaderboardList', 'upgradeList', 'garageCash',
        'pauseCash', 'pauseScore', 'pauseMissions', 'saveInfo', 'btnContinue',
        'deadInfo', 'bustedInfo', 'bigmap', 'setMaster', 'setSfx', 'setMusic', 'setDay',
        'setMasterVal', 'setSfxVal', 'setMusicVal', 'setDayVal', 'setShake', 'setMinimap',
        'setWeather'
      ];
      for (const id of ids) this.el[id] = document.getElementById(id);
      this.minimapCtx = this.el.minimap.getContext('2d');
      this.bigmapCtx = this.el.bigmap.getContext('2d');
      this.promptEl = document.querySelector('#interactPrompt kbd');

      this._bind();
      this.syncSettingsUI();
      this.refreshMenu();
    }

    $(id) { return document.getElementById(id); }

    _bind() {
      const click = (id, fn) => {
        const node = document.getElementById(id);
        if (!node) return;
        node.addEventListener('click', (e) => {
          this.game.ensureAudio();
          if (this.game.audio) this.game.audio.click();
          if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
          fn(e);
        });
      };
      click('btnContinue', () => this.game.startGame(true));
      click('btnNew', () => this.game.startGame(false));
      click('btnLeaderboard', () => this.game.openLeaderboard('menu'));
      click('btnSettings', () => this.game.openSettings('menu'));
      click('btnHelp', () => this.game.openHelp());
      click('btnResume', () => this.game.resume());
      click('btnPauseMap', () => this.game.openMap());
      click('btnPauseSettings', () => this.game.openSettings('pause'));
      click('btnRestart', () => this.game.restartRun());
      click('btnQuit', () => this.game.quitToMenu());
      click('btnSettingsBack', () => this.game.closeSettings());
      click('btnLeaderboardBack', () => this.game.closeLeaderboard());
      click('btnHelpBack', () => this.game.closeHelp());
      click('btnGarageClose', () => this.game.closeGarage());
      click('btnMapClose', () => this.game.closeMap());
      click('btnRespawn', () => this.game.respawnNow());
      click('btnBustedRespawn', () => this.game.respawnNow());

      const mm = this.el.minimapWrap;
      mm.addEventListener('click', (e) => {
        const r = this.el.minimap.getBoundingClientRect();
        const fx = (e.clientX - r.left) / r.width;
        const fy = (e.clientY - r.top) / r.height;
        this.game.setWaypoint(fx * this.game.city.world, fy * this.game.city.world);
      });
      mm.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.game.setWaypoint(null);
      });

      const bm = this.el.bigmap;
      bm.addEventListener('click', (e) => {
        const r = bm.getBoundingClientRect();
        const fx = (e.clientX - r.left) / r.width;
        const fy = (e.clientY - r.top) / r.height;
        this.game.setWaypoint(fx * this.game.city.world, fy * this.game.city.world);
        this.drawBigMap();
      });
      bm.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.game.setWaypoint(null);
        this.drawBigMap();
      });

      this._bindSettings();
      this.el.upgradeList.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-upgrade]');
        if (!btn) return;
        this.game.ensureAudio();
        this.game.buyUpgrade(btn.getAttribute('data-upgrade'));
      });
    }

    _bindSettings() {
      const s = this.game.save.data.settings;
      const bindRange = (el, valEl, key, scale, labelFn) => {
        if (!el) return;
        el.addEventListener('input', () => {
          const raw = +el.value;
          const value = scale ? raw / 100 : raw;
          s[key] = value;
          if (valEl) valEl.textContent = labelFn ? labelFn(value) : raw;
          this.game.save.persist();
          if (key === 'master' || key === 'sfx' || key === 'music') {
            this.game.audio.settings = s;
            this.game.audio.applyVolumes();
            if (key === 'music') {
              if (value > 0.001) { this.game.ensureAudio(); this.game.audio.startMusic(); }
              else this.game.audio.stopMusic();
            }
          }
          if (key === 'dayLength') this.game.dayLength = value;
        });
      };
      bindRange(this.el.setMaster, this.el.setMasterVal, 'master', true, (v) => Math.round(v * 100));
      bindRange(this.el.setSfx, this.el.setSfxVal, 'sfx', true, (v) => Math.round(v * 100));
      bindRange(this.el.setMusic, this.el.setMusicVal, 'music', true, (v) => Math.round(v * 100));
      bindRange(this.el.setDay, this.el.setDayVal, 'dayLength', false, (v) => Math.round(v / 60) + ' min');

      const toggle = (btn, key, onChange) => {
        if (!btn) return;
        btn.addEventListener('click', () => {
          const on = btn.getAttribute('data-on') !== '1';
          btn.setAttribute('data-on', on ? '1' : '0');
          btn.textContent = on ? 'ON' : 'OFF';
          s[key] = on;
          this.game.save.persist();
          if (onChange) onChange(on);
        });
      };
      toggle(this.el.setShake, 'shake');
      toggle(this.el.setMinimap, 'minimap', (on) => this.applyMinimapSetting());
      toggle(this.el.setWeather, 'weather', (on) => { this.game.weatherEnabled = on; });
    }

    syncSettingsUI() {
      const s = this.game.save.data.settings;
      if (this.el.setMaster) {
        this.el.setMaster.value = Math.round(s.master * 100);
        this.el.setMasterVal.textContent = Math.round(s.master * 100);
      }
      if (this.el.setSfx) {
        this.el.setSfx.value = Math.round(s.sfx * 100);
        this.el.setSfxVal.textContent = Math.round(s.sfx * 100);
      }
      if (this.el.setMusic) {
        this.el.setMusic.value = Math.round(s.music * 100);
        this.el.setMusicVal.textContent = Math.round(s.music * 100);
      }
      if (this.el.setDay) {
        this.el.setDay.value = s.dayLength;
        this.el.setDayVal.textContent = Math.round(s.dayLength / 60) + ' min';
      }
      const setToggle = (btn, on) => {
        if (!btn) return;
        btn.setAttribute('data-on', on ? '1' : '0');
        btn.textContent = on ? 'ON' : 'OFF';
      };
      setToggle(this.el.setShake, s.shake);
      setToggle(this.el.setMinimap, s.minimap);
      setToggle(this.el.setWeather, s.weather);
      this.applyMinimapSetting();
    }

    applyMinimapSetting() {
      const on = this.game.save.data.settings.minimap;
      this.el.minimapWrap.style.display = on ? '' : 'none';
    }

    /* ============================================================
       SCREENS
       ============================================================ */
    hideAllScreens() {
      for (const id of SCREENS) {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
      }
    }
    showScreen(id) {
      this.hideAllScreens();
      const el = document.getElementById(id);
      if (el) el.classList.remove('hidden');
    }
    showMenu() {
      this.refreshMenu();
      this.showScreen('screenMenu');
      this.setHUDVisible(false);
    }
    showPause() {
      this.refreshPause();
      this.showScreen('screenPause');
      this.setHUDVisible(true);
    }
    showSettings(returnTo) {
      this.settingsReturn = returnTo || 'menu';
      this.syncSettingsUI();
      this.showScreen('screenSettings');
      this.setHUDVisible(returnTo !== 'menu');
    }
    showLeaderboard(returnTo) {
      this.leaderboardReturn = returnTo || 'menu';
      this.refreshLeaderboard();
      this.showScreen('screenLeaderboard');
      this.setHUDVisible(returnTo !== 'menu');
    }
    showHelp() {
      this.showScreen('screenHelp');
      this.setHUDVisible(false);
    }
    showGarage() {
      this.refreshGarage();
      this.showScreen('screenGarage');
      this.setHUDVisible(true);
    }
    showMap() {
      this.showScreen('screenMap');
      this.setHUDVisible(true);
      this.drawBigMap();
    }
    showDead(info) {
      if (info && this.el.deadInfo) this.el.deadInfo.textContent = info;
      this.showScreen('screenDead');
      this.setHUDVisible(true);
    }
    showBusted(info) {
      if (info && this.el.bustedInfo) this.el.bustedInfo.textContent = info;
      this.showScreen('screenBusted');
      this.setHUDVisible(true);
    }
    hideLoading() {
      if (this.el.loading) this.el.loading.classList.add('hidden');
    }
    setHUDVisible(v) {
      if (this.el.hud) this.el.hud.classList.toggle('hidden', !v);
    }

    /* ============================================================
       MENU REFRESH
       ============================================================ */
    refreshMenu() {
      const save = this.game.save;
      if (this.el.btnContinue) this.el.btnContinue.classList.toggle('hidden', !save.hasRun());
      if (this.el.saveInfo) {
        if (save.hasRun()) {
          this.el.saveInfo.textContent = 'SAVED RUN · ' + U.money(save.data.cash) + ' · ' + U.num(save.data.score) + ' PTS';
        } else {
          this.el.saveInfo.textContent = 'NO SAVE DATA · START A NEW RUN';
        }
      }
    }

    refreshPause() {
      if (this.el.pauseCash) this.el.pauseCash.textContent = U.money(this.game.cash);
      if (this.el.pauseScore) this.el.pauseScore.textContent = U.num(this.game.score);
      if (this.el.pauseMissions) this.el.pauseMissions.textContent = String(this.game.save.data.stats.missions);
    }

    refreshLeaderboard() {
      const list = this.el.leaderboardList;
      if (!list) return;
      const scores = this.game.save.data.highscores || [];
      if (!scores.length) {
        list.innerHTML = '<li class="empty">NO RUNS RECORDED YET.<br>GET OUT THERE AND CAUSE SOME TROUBLE.</li>';
        return;
      }
      let html = '';
      scores.forEach((s, i) => {
        const d = new Date(s.date);
        const dateStr = isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        html += '<li><span class="rank">' + (i + 1).toString().padStart(2, '0') + '</span>' +
          '<span><span class="lscore">' + U.num(s.score) + ' PTS</span><span class="ldate">' +
          (s.missions || 0) + ' MISSIONS · ' + dateStr + '</span></span>' +
          '<span class="ldate">' + (i === 0 ? 'BEST' : '') + '</span></li>';
      });
      list.innerHTML = html;
    }

    /* ============================================================
       GARAGE
       ============================================================ */
    refreshGarage() {
      const save = this.game.save.data;
      if (this.el.garageCash) this.el.garageCash.textContent = U.money(this.game.cash);
      const defs = [
        { key: 'engine', name: 'ENGINE', base: 400, desc: '+8.5% top speed and +13% acceleration per level.' },
        { key: 'handling', name: 'HANDLING', base: 350, desc: 'Sharper steering and more grip in the corners.' },
        { key: 'armor', name: 'ARMOR', base: 500, desc: 'Reinforced chassis. +25% vehicle health per level.' },
        { key: 'nitro', name: 'NITRO', base: 550, desc: 'Hold SHIFT for a burst of speed. Refills over time.' }
      ];
      let html = '';
      for (const d of defs) {
        const lvl = save.upgrades[d.key] || 0;
        const maxed = lvl >= 3;
        const cost = d.base * (lvl + 1);
        const canBuy = !maxed && this.game.cash >= cost;
        let pips = '';
        for (let i = 0; i < 3; i++) pips += '<i class="' + (i < lvl ? 'on' : '') + '"></i>';
        html += '<div class="upgrade-item">' +
          '<div class="uname">' + d.name + ' <span style="color:#7d8aa3;font-size:9px">LV ' + lvl + '/3</span></div>' +
          '<button class="btn ubuy" data-upgrade="' + d.key + '"' + (canBuy ? '' : ' disabled') + '>' +
          (maxed ? 'MAXED' : 'BUY ' + U.money(cost)) + '</button>' +
          '<div class="udesc">' + d.desc + '</div>' +
          '<div class="upips">' + pips + '</div>' +
          '</div>';
      }
      if (this.el.upgradeList) this.el.upgradeList.innerHTML = html;
    }

    /* ============================================================
       TOASTS / FEEDBACK
       ============================================================ */
    toast(text, type, duration) {
      if (!this.el.toasts) return;
      while (this.el.toasts.children.length >= 4) this.el.toasts.removeChild(this.el.toasts.firstChild);
      const div = document.createElement('div');
      div.className = 'toast ' + (type || '');
      div.textContent = text;
      this.el.toasts.appendChild(div);
      const ms = (duration || 3.2) * 1000;
      const t = setTimeout(() => {
        div.classList.add('out');
        setTimeout(() => { if (div.parentNode) div.parentNode.removeChild(div); }, 320);
      }, ms);
      this.toastTimers.push(t);
    }

    damageFlash(amount) {
      this.damageTimer = 0.5;
      if (this.el.damageVignette) {
        this.el.damageVignette.style.opacity = String(U.clamp(amount / 45, 0.25, 0.9));
      }
    }

    /* ============================================================
       FRAME UPDATE
       ============================================================ */
    update(dt) {
      if (this.damageTimer > 0) {
        this.damageTimer -= dt;
        if (this.damageTimer <= 0 && this.el.damageVignette) this.el.damageVignette.style.opacity = '0';
      }
      if (this.el.wantedFlash) {
        const wf = this.game.wantedFlash || 0;
        this.el.wantedFlash.style.opacity = String(U.clamp(wf, 0, 1));
      }

      this.updateHUD(dt);

      this.minimapTimer -= dt;
      if (this.minimapTimer <= 0) {
        this.minimapTimer = 0.07;
        this.drawMinimap();
      }
    }

    setText(el, value) {
      if (!el) return;
      const key = el.id;
      if (this.cache[key] === value) return;
      this.cache[key] = value;
      el.textContent = value;
    }

    updateHUD(dt) {
      const g = this.game;
      const p = g.player;
      this.setText(this.el.hudCash, U.money(g.cash));
      this.setText(this.el.hudScore, U.num(g.score));

      const hp = U.clamp(p.health, 0, p.maxHealth);
      const pct = (hp / p.maxHealth) * 100;
      if (this.el.healthFill) {
        this.el.healthFill.style.width = pct.toFixed(1) + '%';
        this.el.healthFill.classList.toggle('low', pct < 25);
        this.el.healthFill.classList.toggle('mid', pct >= 25 && pct < 55);
      }
      this.setText(this.el.healthText, Math.ceil(hp).toString());

      const wanted = g.wanted || 0;
      if (this.cache.wanted !== wanted) {
        this.cache.wanted = wanted;
        let html = '';
        for (let i = 0; i < 5; i++) {
          html += '<span class="' + (i < wanted ? '' : 'off') + '">' + (i < wanted ? '\u2605' : '\u2606') + '</span>';
        }
        this.el.wantedStars.innerHTML = html;
      }

      const m = g.missions.active;
      if (m) {
        this.el.missionTracker.classList.remove('hidden');
        this.setText(this.el.missionTitle, m.title);
        let obj = m.objective;
        if (m.type === 'race' && m.countdown > 0) obj = 'GET READY… ' + Math.ceil(m.countdown);
        this.setText(this.el.missionObjective, obj);
        this.setText(this.el.missionTimer, (m.type === 'race' && m.countdown > 0) ? 'READY' : U.time(m.timer));
        if (this.el.missionTimer) this.el.missionTimer.classList.toggle('urgent', m.timer < 15);
        let prog;
        if (m.type === 'race') prog = (m.index / Math.max(1, m.checkpoints.length)) * 100;
        else prog = (1 - m.timer / m.timeLimit) * 100;
        if (this.el.missionProgress) this.el.missionProgress.style.width = U.clamp(prog, 0, 100).toFixed(1) + '%';
      } else {
        this.el.missionTracker.classList.add('hidden');
      }

      const veh = p.inVehicle;
      if (veh) {
        this.el.speedo.classList.remove('hidden');
        this.setText(this.el.speedVal, String(veh.getSpeedKmh()));
        const maxKmh = U.kmh(veh.getMaxSpeed());
        if (this.el.speedFill) this.el.speedFill.style.width = U.clamp(veh.getSpeedKmh() / Math.max(1, maxKmh) * 100, 0, 100) + '%';
        this.setText(this.el.vehicleName, veh.name + (veh.destroyed ? ' · WRECKED' : ''));
        if (veh.personal) {
          this.el.nitroWrap.classList.remove('hidden');
          if (this.el.nitroFill) this.el.nitroFill.style.width = veh.nitro.toFixed(0) + '%';
        } else {
          this.el.nitroWrap.classList.add('hidden');
        }
      } else {
        this.el.speedo.classList.add('hidden');
      }

      this.setText(this.el.clock, g.clockString());
      this.setText(this.el.weatherTag, g.weather.label);

      const prompt = g.prompt;
      if (prompt) {
        this.el.interactPrompt.classList.remove('hidden');
        if (this.promptEl) this.promptEl.textContent = prompt.key || '·';
        this.setText(this.el.promptText, prompt.text);
      } else {
        this.el.interactPrompt.classList.add('hidden');
      }
    }

    /* ============================================================
       MINIMAP
       ============================================================ */
    drawMinimap() {
      const g = this.game;
      const ctx = this.minimapCtx;
      const size = 360;
      const world = g.city.world;
      const scale = size / world;
      ctx.clearRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(g.city.minimap, 0, 0, size, size);

      // viewport rectangle
      const view = g.getViewBounds();
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(view.x0 * scale, view.y0 * scale, (view.x1 - view.x0) * scale, (view.y1 - view.y0) * scale);

      // static POIs
      const pois = [
        { p: g.city.spots.garage, c: '#3df0ff' },
        { p: g.city.spots.hospital, c: '#ff8fa0' },
        { p: g.city.spots.police, c: '#6f9dff' }
      ];
      for (const poi of pois) {
        ctx.fillStyle = poi.c;
        ctx.fillRect(poi.p.x * scale - 2, poi.p.y * scale - 2, 4, 4);
      }

      // mission markers
      for (const mk of g.missions.markers) {
        const x = mk.x * scale, y = mk.y * scale;
        const cd = g.missions.cooldowns[mk.type] > 0;
        ctx.globalAlpha = cd ? 0.3 : 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = mk.color;
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.strokeStyle = 'rgba(0,0,0,.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
        ctx.restore();
        ctx.globalAlpha = 1;
      }

      // active target
      const target = g.missions.getTarget();
      if (target) {
        const pulse = 4 + (Math.sin(g.time * 5) + 1) * 2;
        ctx.strokeStyle = '#56f28a';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(target.x * scale, target.y * scale, pulse + 2, 0, U.TAU); ctx.stroke();
        ctx.fillStyle = '#56f28a';
        ctx.beginPath(); ctx.arc(target.x * scale, target.y * scale, 2.4, 0, U.TAU); ctx.fill();
      }

      // custom waypoint
      if (g.waypoint) {
        const x = g.waypoint.x * scale, y = g.waypoint.y * scale;
        ctx.strokeStyle = '#ffb02e';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, U.TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x + 3, y); ctx.moveTo(x, y - 3); ctx.lineTo(x, y + 3); ctx.stroke();
      }

      // police
      for (const v of g.vehicles) {
        if (v.type !== 'police' || v.destroyed) continue;
        const flash = Math.floor(g.time * 7) % 2 === 0;
        ctx.fillStyle = flash ? '#ff4d5e' : '#6f9dff';
        ctx.beginPath(); ctx.arc(v.x * scale, v.y * scale, 2.8, 0, U.TAU); ctx.fill();
      }

      // player arrow
      const px = g.player.x * scale, py = g.player.y * scale;
      const ang = g.player.inVehicle ? g.player.inVehicle.angle : g.player.angle;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#061018';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, 0); ctx.lineTo(-5, 5); ctx.lineTo(-3, 0); ctx.lineTo(-5, -5);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();

      // compass
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('N', size - 14, 16);
      ctx.beginPath();
      ctx.moveTo(size - 14, 20); ctx.lineTo(size - 18, 26); ctx.lineTo(size - 10, 26); ctx.closePath();
      ctx.fill();
    }

    drawBigMap() {
      const g = this.game;
      const ctx = this.bigmapCtx;
      const size = 720;
      const world = g.city.world;
      const scale = size / world;
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(g.city.minimap, 0, 0, size, size);
      ctx.fillStyle = 'rgba(3,6,12,.18)';
      ctx.fillRect(0, 0, size, size);

      // grid labels
      ctx.strokeStyle = 'rgba(255,255,255,.09)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= g.city.grid; i++) {
        const p = i * g.city.block * scale;
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
      }

      // POIs labels
      ctx.font = 'bold 9px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const poi of g.city.pois) {
        const x = poi.x * scale, y = poi.y * scale;
        ctx.fillStyle = 'rgba(4,8,14,.75)';
        ctx.fillRect(x - 4, y - 4, 8, 8);
        ctx.fillStyle = poi.color;
        ctx.fillRect(x - 3, y - 3, 6, 6);
      }

      // mission markers with labels
      for (const mk of g.missions.markers) {
        const x = mk.x * scale, y = mk.y * scale;
        const cd = g.missions.cooldowns[mk.type] > 0;
        ctx.globalAlpha = cd ? 0.35 : 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = mk.color;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeStyle = '#05070d';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-5, -5, 10, 10);
        ctx.restore();
        ctx.globalAlpha = 1;
        ctx.fillStyle = mk.color;
        ctx.font = 'bold 9px "Courier New", monospace';
        ctx.fillText(mk.label, x, y - 13);
      }

      const target = g.missions.getTarget();
      if (target) {
        ctx.strokeStyle = '#56f28a';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(target.x * scale, target.y * scale, 9, 0, U.TAU); ctx.stroke();
        ctx.fillStyle = '#56f28a';
        ctx.font = 'bold 9px "Courier New", monospace';
        ctx.fillText(target.label, target.x * scale, target.y * scale - 14);
      }

      if (g.waypoint) {
        const x = g.waypoint.x * scale, y = g.waypoint.y * scale;
        ctx.strokeStyle = '#ffb02e';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 8, 0, U.TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.stroke();
      }

      for (const v of g.vehicles) {
        if (v.type !== 'police' || v.destroyed) continue;
        ctx.fillStyle = Math.floor(g.time * 7) % 2 === 0 ? '#ff4d5e' : '#6f9dff';
        ctx.beginPath(); ctx.arc(v.x * scale, v.y * scale, 4, 0, U.TAU); ctx.fill();
      }

      const px = g.player.x * scale, py = g.player.y * scale;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(g.player.inVehicle ? g.player.inVehicle.angle : g.player.angle);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#05070d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 0); ctx.lineTo(-7, 7); ctx.lineTo(-4, 0); ctx.lineTo(-7, -7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();

      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('SUNSET CITY — 7×7 DISTRICTS', 12, size - 12);
    }
  }

  G.UI = UI;
})(window.GTA);
