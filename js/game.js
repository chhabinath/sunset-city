/* ============================================================
   SUNSET CITY — game controller / simulation / renderer
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;
  const STEP = 1 / 60;

  class Game {
    constructor() {
      this.save = new G.SaveManager();
      this.city = new G.City(90210);
      this.audio = new G.AudioEngine(this.save.data.settings);
      this.input = new G.Input();
      this.particles = new G.Particles(520);
      this.floats = new G.FloatingTexts();
      this.skids = new G.SkidMarks(520);
      this.missions = new G.MissionManager(this.city);

      this.canvas = document.getElementById('game');
      this.ctx = this.canvas.getContext('2d');
      this.viewW = window.innerWidth;
      this.viewH = window.innerHeight;
      this.dpr = 1;

      this.mode = 'menu';
      this.returnMode = 'menu';
      this.settingsReturn = 'menu';
      this.time = 0;
      this.acc = 0;
      this.last = performance.now();

      this.camera = { x: this.city.world / 2, y: this.city.world / 2, zoom: 1 };
      this.shakeAmt = 0;
      this.menuT = 0;

      this.cash = this.save.data.cash;
      this.score = this.save.data.score;
      this.upgrades = this.save.data.upgrades;
      this.runId = this.save.data.currentRunId;
      this.runRecorded = false;

      this.dayLength = this.save.data.settings.dayLength || 360;
      this.dayTime = 8 * 3600;
      this.darkness = 0;

      this.weatherEnabled = !!this.save.data.settings.weather;
      this.weather = {
        type: 'clear', label: 'CLEAR', rain: 0, fog: 0, grip: 1,
        targetRain: 0, targetFog: 0, timer: 85
      };
      this.rainDrops = [];
      this.lightning = 0;
      this.lightningTimer = 12;
      this.flash = 0;

      this.wanted = 0;
      this.wantedCooldown = 0;
      this.wantedDropTimer = 0;
      this.wantedFlash = 0;
      this.policeSpawnTimer = 0;
      this.arrestTimer = 0;
      this._arrestWarned = false;

      this.waypoint = null;
      this.prompt = null;
      this.deathTimer = 0;
      this.personalRespawnTimer = 0;
      this.distanceScore = 0;
      this.driftScoreTimer = 0;
      this.autosaveTimer = 6;

      this.playerControls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      this.player = new G.Player(this.city.spots.home.x, this.city.spots.home.y);
      this.vehicles = [];
      this.peds = [];
      this.personalCar = null;

      this.spawnWorld();
      this.snapCamera();
      this._initRain();

      this.ui = new G.UI(this);
      this.resize();
      this._bindEvents();
      this.last = performance.now();
      requestAnimationFrame((ts) => this._loop(ts));
    }

    /* ============================================================
       SETUP / WORLD SPAWNING
       ============================================================ */
    _bindEvents() {
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('beforeunload', () => {
        this.persist();
        this.finalizeRunScore();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.persist();
      });
      const unlock = () => this.ensureAudio();
      window.addEventListener('pointerdown', unlock, { once: true });
      window.addEventListener('keydown', unlock, { once: true });
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.viewW = window.innerWidth;
      this.viewH = window.innerHeight;
      this.canvas.width = Math.floor(this.viewW * this.dpr);
      this.canvas.height = Math.floor(this.viewH * this.dpr);
      this.canvas.style.width = this.viewW + 'px';
      this.canvas.style.height = this.viewH + 'px';
      this.camera.zoom = Math.min(this.viewW, this.viewH) < 720 ? 0.84 : 1;
      this.clampCamera();
    }

    _initRain() {
      this.rainDrops = [];
      for (let i = 0; i < 280; i++) {
        this.rainDrops.push({
          x: Math.random() * Math.max(1, this.viewW),
          y: Math.random() * Math.max(1, this.viewH),
          speed: U.rand(620, 1050),
          len: U.rand(9, 20)
        });
      }
    }

    spawnWorld() {
      const home = this.city.spots.homeCar;
      this.vehicles = [];
      this.personalCar = new G.Vehicle(home.x, home.y, home.angle, 'personal', {
        personal: true,
        upgrades: this.upgrades,
        color: '#32d6e6'
      });
      this.vehicles.push(this.personalCar);

      for (const p of this.city.parked) {
        if (U.dist2(p.x, p.y, home.x, home.y) < 100 * 100) continue;
        this.vehicles.push(new G.Vehicle(p.x, p.y, p.angle, p.type, {
          parked: true,
          color: p.color
        }));
      }

      for (let i = 0; i < 16; i++) this.spawnTrafficCar(true);

      this.peds = [];
      for (let i = 0; i < 52; i++) {
        this.peds.push(new G.Pedestrian(0, 0, this.city));
      }
    }

    spawnTrafficCar(initial) {
      const p = this.city.roadPointAwayFrom(
        this.player.x, this.player.y,
        initial ? 260 : 550,
        initial ? 1500 : 1300
      );
      const roll = Math.random();
      let type = 'sedan';
      if (roll > 0.82) type = 'van';
      else if (roll > 0.7) type = 'sports';
      else if (roll > 0.55) type = 'taxi';
      else if (roll > 0.5) type = 'truck';
      const v = new G.Vehicle(p.x, p.y, p.angle, type, {});
      v.driver = 'ai';
      this.initTrafficAI(v);
      this.vehicles.push(v);
      return v;
    }

    initTrafficAI(v) {
      const B = this.city.block, GRID = this.city.grid;
      const a = U.normalizeAngle(v.angle);
      let dir;
      if (Math.abs(Math.cos(a)) >= Math.abs(Math.sin(a))) {
        dir = { x: Math.cos(a) >= 0 ? 1 : -1, y: 0 };
      } else {
        dir = { x: 0, y: Math.sin(a) >= 0 ? 1 : -1 };
      }
      const ix = U.clamp(Math.round(v.x / B), 0, GRID);
      const iy = U.clamp(Math.round(v.y / B), 0, GRID);
      const options = [dir, { x: -dir.x, y: -dir.y }, { x: -dir.y, y: dir.x }, { x: dir.y, y: -dir.x }];
      let chosen = dir;
      for (const d of options) {
        const nx = ix + d.x, ny = iy + d.y;
        if (nx >= 0 && nx <= GRID && ny >= 0 && ny <= GRID) { chosen = d; break; }
      }
      v.ai = {
        type: 'traffic',
        dir: chosen,
        target: null,
        cruise: U.rand(92, 158),
        stuck: 0,
        reverse: 0,
        relocate: 3
      };
      this.setTrafficTarget(v, ix, iy, chosen);
    }

    setTrafficTarget(v, ix, iy, dir) {
      const B = this.city.block, GRID = this.city.grid;
      let nx = ix + dir.x, ny = iy + dir.y;
      if (nx < 0 || nx > GRID || ny < 0 || ny > GRID) {
        dir = { x: -dir.x, y: -dir.y };
        nx = ix + dir.x;
        ny = iy + dir.y;
      }
      if (nx < 0 || nx > GRID || ny < 0 || ny > GRID) {
        dir = { x: -dir.y, y: dir.x };
        nx = ix + dir.x;
        ny = iy + dir.y;
      }
      if (nx < 0 || nx > GRID || ny < 0 || ny > GRID) {
        dir = { x: dir.y, y: -dir.x };
        nx = ix + dir.x;
        ny = iy + dir.y;
      }
      const right = { x: -dir.y, y: dir.x };
      v.ai.dir = dir;
      v.ai.target = {
        x: nx * B + right.x * 32,
        y: ny * B + right.y * 32,
        ix: nx,
        iy: ny
      };
    }

    chooseTrafficDirection(v) {
      const t = v.ai.target;
      if (!t) { this.initTrafficAI(v); return; }
      const base = v.ai.dir;
      const candidates = [
        { d: base, w: 5 },
        { d: { x: -base.y, y: base.x }, w: 2.4 },
        { d: { x: base.y, y: -base.x }, w: 2.4 }
      ];
      const GRID = this.city.grid;
      const valid = candidates.filter(function (c) {
        const nx = t.ix + c.d.x, ny = t.iy + c.d.y;
        return nx >= 0 && nx <= GRID && ny >= 0 && ny <= GRID;
      });
      if (!valid.length) {
        this.setTrafficTarget(v, t.ix, t.iy, { x: -base.x, y: -base.y });
        return;
      }
      const pick = U.chooseWeighted(valid);
      this.setTrafficTarget(v, t.ix, t.iy, pick.d);
    }

    relocateTraffic(v) {
      const p = this.city.roadPointAwayFrom(this.player.x, this.player.y, 650, 1200);
      v.x = p.x; v.y = p.y; v.angle = p.angle;
      v.vx = v.vy = 0; v.speed = 0;
      v.damageFlash = 0;
      v.health = Math.max(v.health, v.maxHealth * 0.6);
      this.initTrafficAI(v);
    }

    spawnPolice() {
      const p = this.city.roadPointAwayFrom(this.player.x, this.player.y, 560, 1050);
      const v = new G.Vehicle(p.x, p.y, p.angle, 'police', { color: '#e7ecf2' });
      v.driver = 'ai';
      v.ai = { type: 'police', stuck: 0, reverse: 0, leave: null };
      this.vehicles.push(v);
      return v;
    }

    resetPersonalCar() {
      if (!this.personalCar) return;
      const home = this.city.spots.homeCar;
      this.personalCar.reset(home.x, home.y, home.angle);
      this.personalCar.upgrades = this.upgrades;
      this.personalCar.maxHealth = this.personalCar.getMaxHealth();
      this.personalCar.health = this.personalCar.maxHealth;
      this.personalCar.destroyed = false;
      this.personalCar._exploded = false;
    }

    /* ============================================================
       RUN LIFECYCLE
       ============================================================ */
    ensureAudio() {
      this.audio.ensure();
      if (this.save.data.settings.music > 0.001) this.audio.startMusic();
    }

    startGame(continueRun) {
      this.ensureAudio();
      if (continueRun && this.save.hasRun()) {
        this.cash = this.save.data.cash;
        this.score = this.save.data.score;
        this.upgrades = this.save.data.upgrades;
      } else {
        this.finalizeRunScore();
        this.save.resetRun();
        this.cash = 500;
        this.score = 0;
        this.upgrades = this.save.data.upgrades;
      }
      this.save.beginRun();
      this.runId = this.save.data.currentRunId;
      this.runRecorded = false;
      this.save.data.started = true;

      this.resetRunWorld();
      this.mode = 'playing';
      this.ui.hideAllScreens();
      this.ui.setHUDVisible(true);
      this.ui.refreshMenu();
      this.ui.toast(
        continueRun && this.save.hasRun()
          ? 'Welcome back to Sunset City. Your ride is outside.'
          : 'Welcome to Sunset City. Find a glowing marker to get paid.',
        'gold', 4.5
      );
      this.persist();
    }

    resetRunWorld() {
      this.missions.reset();
      this.player.reset(this.city.spots.home.x, this.city.spots.home.y);
      this.wanted = 0;
      this.wantedCooldown = 0;
      this.wantedDropTimer = 0;
      this.wantedFlash = 0;
      this.arrestTimer = 0;
      this._arrestWarned = false;
      this.policeSpawnTimer = 0;
      this.waypoint = null;
      this.prompt = null;
      this.deathTimer = 0;
      this.personalRespawnTimer = 0;
      this.distanceScore = 0;
      this.driftScoreTimer = 0;
      this.particles.clear();
      this.floats.clear();
      this.skids.clear();
      this.dayTime = 8 * 3600;
      this.setWeather('clear', true);
      this.spawnWorld();
      this.snapCamera();
      this.acc = 0;
      this.autosaveTimer = 8;
      this.persist();
    }

    restartRun() {
      this.finalizeRunScore();
      this.save.resetRun();
      this.cash = 500;
      this.score = 0;
      this.upgrades = this.save.data.upgrades;
      this.save.beginRun();
      this.runId = this.save.data.currentRunId;
      this.runRecorded = false;
      this.resetRunWorld();
      this.mode = 'playing';
      this.ui.hideAllScreens();
      this.ui.setHUDVisible(true);
      this.ui.toast('Fresh start. The city is yours.', 'gold', 3.5);
      this.persist();
    }

    quitToMenu() {
      this.finalizeRunScore();
      this.persist();
      this.mode = 'menu';
      this.wanted = 0;
      this.arrestTimer = 0;
      this.prompt = null;
      this.menuT = 0;
      this.ui.showMenu();
    }

    pause() {
      if (this.mode !== 'playing') return;
      this.mode = 'paused';
      this.ui.showPause();
    }

    resume() {
      if (this.mode !== 'paused') return;
      this.mode = 'playing';
      this.ui.hideAllScreens();
      this.ui.setHUDVisible(true);
      this.acc = 0;
    }

    openSettings(returnTo) {
      this.settingsReturn = returnTo || 'menu';
      this.mode = 'settings';
      this.ui.showSettings(this.settingsReturn);
    }

    closeSettings() {
      if (this.settingsReturn === 'pause') {
        this.mode = 'paused';
        this.ui.showPause();
      } else {
        this.mode = 'menu';
        this.ui.showMenu();
      }
    }

    openLeaderboard(returnTo) {
      this.leaderboardReturn = returnTo || 'menu';
      this.mode = 'leaderboard';
      this.ui.showLeaderboard(returnTo || 'menu');
    }

    closeLeaderboard() {
      this.mode = 'menu';
      this.ui.showMenu();
    }

    openHelp() {
      this.mode = 'help';
      this.ui.showHelp();
    }

    closeHelp() {
      this.mode = 'menu';
      this.ui.showMenu();
    }

    openMap() {
      if (this.mode === 'playing') this.returnMode = 'playing';
      else if (this.mode === 'paused') this.returnMode = 'paused';
      else return;
      this.mode = 'map';
      this.ui.showMap();
    }

    closeMap() {
      if (this.returnMode === 'paused') {
        this.mode = 'paused';
        this.ui.showPause();
      } else {
        this.mode = 'playing';
        this.ui.hideAllScreens();
        this.ui.setHUDVisible(true);
        this.acc = 0;
      }
    }

    openGarage() {
      if (this.mode !== 'playing') return;
      this.mode = 'garage';
      this.ui.showGarage();
    }

    closeGarage() {
      if (this.mode !== 'garage') return;
      this.mode = 'playing';
      this.ui.hideAllScreens();
      this.ui.setHUDVisible(true);
      this.acc = 0;
    }

    /* ============================================================
       INTERACTIONS
       ============================================================ */
    nearestVehicle(range) {
      let best = null, bd = range * range;
      for (const v of this.vehicles) {
        if (v.destroyed) continue;
        const d = U.dist2(this.player.x, this.player.y, v.x, v.y);
        if (d < bd) { bd = d; best = v; }
      }
      return best;
    }

    interact() {
      if (this.mode !== 'playing') return;
      const p = this.player;

      if (this.missions.tryInteract(this)) { this.computePrompt(); return; }

      if (U.dist2(p.x, p.y, this.city.spots.garage.x, this.city.spots.garage.y) < 82 * 82) {
        this.openGarage();
        return;
      }
      if (U.dist2(p.x, p.y, this.city.spots.hospital.x, this.city.spots.hospital.y) < 82 * 82 && p.health < p.maxHealth) {
        this.heal();
        this.computePrompt();
        return;
      }

      if (p.inVehicle) {
        this.exitVehicle();
        this.computePrompt();
        return;
      }

      const v = this.nearestVehicle(86);
      if (v) {
        this.enterVehicle(v);
        this.computePrompt();
      }
    }

    enterVehicle(v) {
      const p = this.player;
      if (p.inVehicle || v.destroyed) return;
      const wasTraffic = v.ai && v.ai.type === 'traffic';
      const wasPolice = v.ai && v.ai.type === 'police';
      v.ai = null;
      v.driver = 'player';
      v.parked = false;
      v.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      p.inVehicle = v;
      p.x = v.x;
      p.y = v.y;
      p.angle = v.angle;
      p.vx = v.vx;
      p.vy = v.vy;
      if (wasTraffic) this.addWanted(1, 'Grand theft auto');
      else if (wasPolice) this.addWanted(2, 'Police cruiser stolen');
      this.audio.engineStart();
      this.ui.toast('You got in the ' + v.name.toLowerCase() + '.', 'info', 2.2);
    }

    exitVehicle() {
      const p = this.player;
      const v = p.inVehicle;
      if (!v) return;
      const r = v.getRight(), f = v.getForward();
      const dist = v.spec.h / 2 + 15;
      const candidates = [
        { x: v.x + r.x * dist, y: v.y + r.y * dist },
        { x: v.x - r.x * dist, y: v.y - r.y * dist },
        { x: v.x + f.x * (v.spec.w / 2 + 15), y: v.y + f.y * (v.spec.w / 2 + 15) },
        { x: v.x - f.x * (v.spec.w / 2 + 15), y: v.y - f.y * (v.spec.w / 2 + 15) }
      ];
      let spot = null;
      for (const c of candidates) {
        if (!this.city.isBlocked(c.x, c.y, p.radius + 2)) { spot = c; break; }
      }
      if (!spot) spot = candidates[0];
      const speed = v.speed;
      p.inVehicle = null;
      p.x = spot.x;
      p.y = spot.y;
      p.angle = v.angle;
      p.vx = 0;
      p.vy = 0;
      v.driver = null;
      v.braking = true;
      v.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      if (speed > 190) p.damage(8, this, v.x, v.y);
      this.computePrompt();
    }

    horn() {
      const v = this.player.inVehicle;
      if (!v || v.destroyed) return;
      this.audio.horn();
      for (const ped of this.peds) {
        if (ped.state !== 'downed' && U.dist2(ped.x, ped.y, v.x, v.y) < 220 * 220) {
          ped.fleeFrom(v.x, v.y, this);
        }
      }
    }

    computePrompt() {
      let prompt = this.missions.getPrompt(this);
      const p = this.player;
      if (!prompt) {
        if (U.dist2(p.x, p.y, this.city.spots.garage.x, this.city.spots.garage.y) < 82 * 82) {
          prompt = { key: 'E', text: 'Tune your ride' };
        } else if (U.dist2(p.x, p.y, this.city.spots.hospital.x, this.city.spots.hospital.y) < 82 * 82 && p.health < p.maxHealth) {
          prompt = { key: 'E', text: 'Heal for $100' };
        } else if (!p.inVehicle) {
          const v = this.nearestVehicle(86);
          if (v) prompt = { key: 'E', text: 'Enter ' + v.name.toLowerCase() };
        } else {
          prompt = { key: 'E', text: 'Exit vehicle' };
        }
      }
      this.prompt = prompt;
    }

    heal() {
      const p = this.player;
      if (p.health >= p.maxHealth) {
        this.ui.toast('You are already at full health.', 'info');
        return;
      }
      if (this.cash < 100) {
        this.ui.toast('You need $100 for medical treatment.', 'fail');
        this.audio.fail();
        return;
      }
      this.cash -= 100;
      p.health = p.maxHealth;
      p.sinceDamage = 0;
      this.audio.cash();
      this.ui.toast('Patched up. -$100', 'success');
      this.persist();
    }

    setWaypoint(x, y) {
      if (x == null || y == null || isNaN(x) || isNaN(y)) {
        this.waypoint = null;
        this.ui.toast('Waypoint cleared.', 'info', 1.5);
      } else {
        this.waypoint = {
          x: U.clamp(x, 0, this.city.world),
          y: U.clamp(y, 0, this.city.world)
        };
        this.ui.toast('Waypoint set. Follow the arrow.', 'gold', 1.8);
      }
      if (this.mode === 'map') this.ui.drawBigMap();
    }

    buyUpgrade(key) {
      if (this.mode !== 'garage') return;
      const costs = { engine: 400, handling: 350, armor: 500, nitro: 550 };
      if (!(key in costs)) return;
      const lvl = this.upgrades[key] || 0;
      if (lvl >= 3) {
        this.ui.toast('That part is already maxed out.', 'info');
        return;
      }
      const cost = costs[key] * (lvl + 1);
      if (this.cash < cost) {
        this.ui.toast('Not enough cash. Complete more jobs.', 'fail');
        this.audio.fail();
        return;
      }
      this.cash -= cost;
      this.upgrades[key] = lvl + 1;
      if (this.personalCar) {
        this.personalCar.upgrades = this.upgrades;
        this.personalCar.maxHealth = this.personalCar.getMaxHealth();
        this.personalCar.repair();
        this.personalCar.health = this.personalCar.maxHealth;
      }
      this.audio.cash();
      this.ui.toast(key.toUpperCase() + ' UPGRADED TO LV ' + (lvl + 1) + '  -' + U.money(cost), 'success', 3.2);
      this.ui.refreshGarage();
      this.persist();
    }

    /* ============================================================
       LOOP
       ============================================================ */
    _loop(ts) {
      let raw = (ts - this.last) / 1000;
      this.last = ts;
      if (!isFinite(raw) || raw < 0) raw = 0;
      raw = Math.min(raw, 0.05);
      this.frame(raw);
      requestAnimationFrame((t) => this._loop(t));
    }

    frame(raw) {
      this.handleKeys();

      if (this.mode === 'playing') {
        this.acc += raw;
        let steps = 0;
        while (this.acc >= STEP && steps < 5 && this.mode === 'playing') {
          this.step(STEP);
          this.acc -= STEP;
          steps++;
        }
        if (steps >= 5) this.acc = 0;
      } else if (this.mode === 'menu') {
        this.ambientStep(raw);
      } else if (this.mode === 'dead' || this.mode === 'busted') {
        this.deathTimer -= raw;
        this.updateEffects(raw);
        this.updateDayNight(raw * 0.15);
        this.updateWeather(raw * 0.15);
        if (this.deathTimer <= 0) this.respawnNow();
      } else {
        this.acc = 0;
      }

      this.render();
      this.ui.update(raw);
      this.audio.update(raw, this.audioState());
      this.input.endFrame();
    }

    handleKeys() {
      const i = this.input;
      if (this.mode === 'playing') {
        if (i.wasPressed('Escape')) { this.pause(); return; }
        if (i.wasPressed('KeyM')) { this.openMap(); return; }
        if (i.wasPressed('KeyE')) { this.interact(); return; }
        if (i.wasPressed('KeyH')) { this.horn(); }
      } else if (this.mode === 'paused') {
        if (i.wasPressed('Escape')) this.resume();
        else if (i.wasPressed('KeyM')) this.openMap();
      } else if (this.mode === 'map') {
        if (i.wasPressed('Escape') || i.wasPressed('KeyM')) this.closeMap();
      } else if (this.mode === 'garage') {
        if (i.wasPressed('Escape')) this.closeGarage();
      } else if (this.mode === 'settings') {
        if (i.wasPressed('Escape')) this.closeSettings();
      } else if (this.mode === 'leaderboard') {
        if (i.wasPressed('Escape')) this.closeLeaderboard();
      } else if (this.mode === 'help') {
        if (i.wasPressed('Escape')) this.closeHelp();
      } else if (this.mode === 'menu') {
        if (i.wasPressed('Enter') || i.wasPressed('NumpadEnter')) {
          this.startGame(this.save.hasRun());
        }
      } else if (this.mode === 'dead' || this.mode === 'busted') {
        if (i.wasPressed('Enter') || i.wasPressed('Space')) this.respawnNow();
      }
    }

    /* ============================================================
       SIMULATION
       ============================================================ */
    step(dt) {
      this.time += dt;
      this.updateDayNight(dt);
      this.updateWeather(dt);
      this.wantedFlash = Math.max(0, this.wantedFlash - dt * 1.6);
      this.flash = Math.max(0, this.flash - dt * 2.2);

      this.updateWanted(dt);
      this.updatePlayer(dt);
      this.updateAI(dt);
      this.updateVehicles(dt);
      this.collideAll();

      if (this.mode !== 'playing') {
        this.updateEffects(dt);
        return;
      }

      this.updatePeds(dt);
      this.updatePoliceCatch(dt);

      if (this.mode !== 'playing') {
        this.updateEffects(dt);
        return;
      }

      this.missions.update(dt, this);
      this.updateScore(dt);
      this.updateCamera(dt);
      this.updateEffects(dt);
      this.computePrompt();
      this.autosave(dt);
    }

    ambientStep(dt) {
      dt = Math.min(dt, 0.05);
      this.time += dt;
      this.updateDayNight(dt);
      this.updateWeather(dt);
      this.flash = Math.max(0, this.flash - dt * 2.2);

      for (const v of this.vehicles) {
        if (v.destroyed) { v.update(dt, this); continue; }
        if (v.ai && v.ai.type === 'traffic') this.updateTrafficAI(v, dt);
        v.update(dt, this);
        this.collideVehicleWorld(v);
      }
      for (const ped of this.peds) {
        if (ped.state !== 'downed') {
          for (const v of this.vehicles) {
            if (v.destroyed || v.speed < 90) continue;
            if (U.dist2(ped.x, ped.y, v.x, v.y) < 100 * 100) { ped.fleeFrom(v.x, v.y, this); break; }
          }
        }
        ped.update(dt, this);
      }
      this.updateEffects(dt);
      this.menuCamera(dt);
    }

    updatePlayer(dt) {
      const p = this.player;
      if (p.dead) return;
      const i = this.input;
      this.playerControls = {
        throttle: (i.isDown('KeyW') || i.isDown('ArrowUp') ? 1 : 0) - (i.isDown('KeyS') || i.isDown('ArrowDown') ? 1 : 0),
        steer: (i.isDown('KeyD') || i.isDown('ArrowRight') ? 1 : 0) - (i.isDown('KeyA') || i.isDown('ArrowLeft') ? 1 : 0),
        handbrake: i.isDown('Space'),
        nitro: i.sprint()
      };
      if (p.inVehicle) {
        const v = p.inVehicle;
        if (v.destroyed) {
          p.inVehicle = null;
        } else {
          v.controls = this.playerControls;
          p.update(dt, i, this);
          return;
        }
      }
      p.update(dt, i, this);
    }

    updateAI(dt) {
      for (const v of this.vehicles) {
        if (v.destroyed) continue;
        if (v.ai && v.ai.type === 'traffic') this.updateTrafficAI(v, dt);
        else if (v.ai && v.ai.type === 'police') this.updatePoliceAI(v, dt);
      }
      // remove police that have driven away
      for (let i = this.vehicles.length - 1; i >= 0; i--) {
        if (this.vehicles[i].remove) this.vehicles.splice(i, 1);
      }
    }

    updateTrafficAI(v, dt) {
      const ai = v.ai;
      if (!ai || !ai.target) { this.initTrafficAI(v); return; }

      if (U.dist2(v.x, v.y, ai.target.x, ai.target.y) < 30 * 30) {
        this.chooseTrafficDirection(v);
      }

      ai.relocate = (ai.relocate || 3) - dt;
      if (ai.relocate <= 0) {
        ai.relocate = 3;
        if (U.dist2(v.x, v.y, this.player.x, this.player.y) > 2400 * 2400) {
          this.relocateTraffic(v);
          return;
        }
      }

      const t = ai.target;
      const desired = Math.atan2(t.y - v.y, t.x - v.x);
      let diff = U.angleDiff(v.angle, desired);
      let steer = U.clamp(diff * 2.4, -1, 1);
      let cruise = ai.cruise * (1 - U.clamp(Math.abs(diff) * 0.25, 0, 0.5));

      const f = v.getForward();
      let blocked = false;
      for (const other of this.vehicles) {
        if (other === v || other.destroyed) continue;
        const dx = other.x - v.x, dy = other.y - v.y;
        const fwd = dx * f.x + dy * f.y;
        if (fwd > 8 && fwd < 100 + v.speed * 0.45) {
          const side = Math.abs(-dx * f.y + dy * f.x);
          if (side < 36) { blocked = true; break; }
        }
      }
      if (!blocked && !this.player.inVehicle) {
        const dx = this.player.x - v.x, dy = this.player.y - v.y;
        const fwd = dx * f.x + dy * f.y;
        if (fwd > 5 && fwd < 80 && Math.abs(-dx * f.y + dy * f.x) < 30) blocked = true;
      }
      if (!blocked) {
        for (const ped of this.peds) {
          if (ped.state === 'downed') continue;
          const dx = ped.x - v.x, dy = ped.y - v.y;
          const fwd = dx * f.x + dy * f.y;
          if (fwd > 0 && fwd < 55 && Math.abs(-dx * f.y + dy * f.x) < 20) { blocked = true; break; }
        }
      }
      if (blocked) cruise = 0;

      let throttle = 0;
      if (v.speed < cruise - 4) throttle = 1;
      else if (v.speed > cruise + 28) throttle = -0.6;

      if (v.speed < 7 && throttle > 0) ai.stuck += dt; else ai.stuck = 0;
      if (ai.reverse > 0) {
        ai.reverse -= dt;
        throttle = -1;
        steer = -steer;
      } else if (ai.stuck > 2.2) {
        ai.reverse = 1.1;
        ai.stuck = 0;
      }
      v.controls = { throttle: throttle, steer: steer, handbrake: false, nitro: false };
    }

    updatePoliceAI(v, dt) {
      const ai = v.ai;
      if (!ai) return;
      const p = this.player;

      if (this.wanted <= 0) {
        if (ai.leave == null) ai.leave = 5;
        ai.leave -= dt;
        v.controls = { throttle: 0.3, steer: 0, handbrake: false, nitro: false };
        if (ai.leave <= 0) v.remove = true;
        return;
      }

      const dist = U.dist(v.x, v.y, p.x, p.y);
      const desired = Math.atan2(p.y - v.y, p.x - v.x);
      const diff = U.angleDiff(v.angle, desired);
      let steer = U.clamp(diff * 2.6, -1, 1);
      let targetSpeed = v.getMaxSpeed() * 0.94;
      if (!p.inVehicle && dist < 170) targetSpeed = 75;
      if (p.inVehicle && dist < 95) targetSpeed = Math.min(targetSpeed, 230);

      let throttle = 0;
      if (v.speed < targetSpeed - 10) throttle = 1;
      else if (v.speed > targetSpeed + 30) throttle = -0.5;

      if (v.speed < 10) ai.stuck += dt; else ai.stuck = 0;
      if (ai.reverse > 0) {
        ai.reverse -= dt;
        throttle = -1;
        steer = -steer;
      } else if (ai.stuck > 2.5) {
        ai.reverse = 1.2;
        ai.stuck = 0;
      }
      if (ai.stuck > 7) {
        const rp = this.city.roadPointAwayFrom(p.x, p.y, 480, 900);
        v.x = rp.x; v.y = rp.y; v.angle = rp.angle;
        v.vx = v.vy = 0;
        ai.stuck = 0;
        ai.reverse = 0;
      }
      v.controls = { throttle: throttle, steer: steer, handbrake: false, nitro: false };
    }

    updateVehicles(dt) {
      for (const v of this.vehicles) {
        v._crashCd = Math.max(0, (v._crashCd || 0) - dt);
        v._pedCd = Math.max(0, (v._pedCd || 0) - dt);
        v._hitCd = Math.max(0, (v._hitCd || 0) - dt);
        v._playerCd = Math.max(0, (v._playerCd || 0) - dt);
        v.update(dt, this);
      }
    }

    /* ============================================================
       COLLISIONS
       ============================================================ */
    collideAll() {
      for (const v of this.vehicles) {
        if (v.destroyed && !v.driver && v.parked) continue;
        if (!v.driver && v.speed < 2) continue;
        this.collideVehicleWorld(v);
      }
      this.collideVehicles();
      this.collidePlayerVehicles();
      this.collidePedestrians();

      // wreck cleanup / personal car recovery
      for (let i = this.vehicles.length - 1; i >= 0; i--) {
        const v = this.vehicles[i];
        if (v.destroyed && !v.personal) {
          v.wreckTimer = (v.wreckTimer || 0) - STEP;
          if (v.wreckTimer <= 0 && !v.driver) this.vehicles.splice(i, 1);
        }
      }
      if (this.personalCar && this.personalCar.destroyed && !this.player.inVehicle) {
        this.personalRespawnTimer -= STEP;
        if (this.personalRespawnTimer <= 0) {
          this.resetPersonalCar();
          this.ui.toast('Your Sunset GT was recovered at home.', 'info');
        }
      }
    }

    collideVehicleWorld(v) {
      const circles = v.getCircles();
      for (let iter = 0; iter < 2; iter++) {
        const cs = v.getCircles();
        for (const c of cs) {
          for (const b of this.city.buildings) {
            const hit = U.circleRect(c.x, c.y, c.r, b);
            if (!hit) continue;
            v.x += hit.nx * hit.depth;
            v.y += hit.ny * hit.depth;
            const vn = v.vx * hit.nx + v.vy * hit.ny;
            if (vn < 0) {
              const impact = -vn;
              v.vx -= vn * hit.nx * 1.28;
              v.vy -= vn * hit.ny * 1.28;
              if (impact > 80) this.vehicleCrash(v, impact, hit);
            }
          }
          for (const o of this.city.obstacles) {
            const hit = U.circleCircle(c.x, c.y, c.r, o.x, o.y, o.r);
            if (!hit) continue;
            v.x += hit.nx * hit.depth;
            v.y += hit.ny * hit.depth;
            const vn = v.vx * hit.nx + v.vy * hit.ny;
            if (vn < 0) {
              const impact = -vn;
              v.vx -= vn * hit.nx * 1.2;
              v.vy -= vn * hit.ny * 1.2;
              if (impact > 110) this.vehicleCrash(v, impact, hit);
            }
          }
        }
      }
      if (v.x < 20) { v.x = 20; if (v.vx < 0) v.vx *= -0.25; }
      if (v.y < 20) { v.y = 20; if (v.vy < 0) v.vy *= -0.25; }
      if (v.x > this.city.world - 20) { v.x = this.city.world - 20; if (v.vx > 0) v.vx *= -0.25; }
      if (v.y > this.city.world - 20) { v.y = this.city.world - 20; if (v.vy > 0) v.vy *= -0.25; }
    }

    vehicleCrash(v, impact, normal) {
      if ((v._crashCd || 0) > 0) return;
      v._crashCd = 0.3;
      const isPlayer = v.driver === 'player';
      const near = U.dist2(v.x, v.y, this.player.x, this.player.y) < 900 * 900;
      if (!isPlayer && !near) return;

      v.takeDamage(impact * 0.055, this);
      if (isPlayer) {
        this.player.damage(impact * 0.024, this, v.x - normal.nx * 20, v.y - normal.ny * 20);
        this.save.data.stats.crashes++;
        this.shake(Math.min(9, impact * 0.03));
        this.audio.crash(Math.min(1.6, impact / 220));
        this.particles.burst(
          v.x - v.getForward().x * 18,
          v.y - v.getForward().y * 18,
          5,
          { colors: ['#ffd54a', '#ffffff', '#ff9a4a'], speedMin: 30, speedMax: 150, lifeMin: 0.2, lifeMax: 0.5, glow: true }
        );
      }
    }

    collideVehicles() {
      const list = this.vehicles;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (U.dist2(a.x, a.y, b.x, b.y) > 130 * 130) continue;
          const ca = a.getCircles(), cb = b.getCircles();
          for (const c1 of ca) {
            for (const c2 of cb) {
              const hit = U.circleCircle(c1.x, c1.y, c1.r, c2.x, c2.y, c2.r);
              if (!hit) continue;
              const m1 = Math.max(0.5, a.spec.mass);
              const m2 = Math.max(0.5, b.spec.mass);
              const total = m1 + m2;
              a.x += hit.nx * hit.depth * (m2 / total) * 0.72;
              a.y += hit.ny * hit.depth * (m2 / total) * 0.72;
              b.x -= hit.nx * hit.depth * (m1 / total) * 0.72;
              b.y -= hit.ny * hit.depth * (m1 / total) * 0.72;

              const rvx = a.vx - b.vx, rvy = a.vy - b.vy;
              const vn = rvx * hit.nx + rvy * hit.ny;
              if (vn < 0) {
                const e = 0.22;
                const imp = -(1 + e) * vn / (1 / m1 + 1 / m2);
                a.vx += (imp / m1) * hit.nx;
                a.vy += (imp / m1) * hit.ny;
                b.vx -= (imp / m2) * hit.nx;
                b.vy -= (imp / m2) * hit.ny;
                const impact = -vn;
                if (impact > 70) {
                  const playerInvolved = a.driver === 'player' || b.driver === 'player';
                  if (playerInvolved) {
                    const pv = a.driver === 'player' ? a : b;
                    this.player.damage(impact * 0.018, this, pv.x, pv.y);
                    this.shake(Math.min(8, impact * 0.025));
                    this.audio.crash(Math.min(1.4, impact / 260));
                    this.particles.burst((a.x + b.x) / 2, (a.y + b.y) / 2, 6, {
                      colors: ['#ffd54a', '#ffffff', '#ff9a4a'],
                      speedMin: 20, speedMax: 130, lifeMin: 0.2, lifeMax: 0.5, glow: true
                    });
                  }
                  if ((a._hitCd || 0) <= 0) { a.takeDamage(impact * 0.05, this); a._hitCd = 0.3; }
                  if ((b._hitCd || 0) <= 0) { b.takeDamage(impact * 0.05, this); b._hitCd = 0.3; }
                }
              }
            }
          }
        }
      }
    }

    collidePlayerVehicles() {
      const p = this.player;
      if (p.inVehicle || p.dead) return;
      for (const v of this.vehicles) {
        const cs = v.getCircles();
        for (const c of cs) {
          const hit = U.circleCircle(p.x, p.y, p.radius, c.x, c.y, c.r);
          if (!hit) continue;
          p.x += hit.nx * hit.depth;
          p.y += hit.ny * hit.depth;
          if (!v.destroyed && v.speed > 85 && (v._playerCd || 0) <= 0) {
            v._playerCd = 0.8;
            p.damage(12 + v.speed * 0.07, this, v.x, v.y);
            this.audio.hit();
            this.shake(5);
          }
        }
      }
    }

    collidePedestrians() {
      for (const v of this.vehicles) {
        if (v.destroyed || v.speed < 45 || (v._pedCd || 0) > 0) continue;
        const cs = v.getCircles();
        for (const ped of this.peds) {
          if (ped.state === 'downed') continue;
          let hit = false;
          for (const c of cs) {
            if (U.dist2(ped.x, ped.y, c.x, c.y) < (c.r + 7) * (c.r + 7)) { hit = true; break; }
          }
          if (!hit) continue;
          ped.knockDown(this);
          v.vx *= 0.94; v.vy *= 0.94;
          v._pedCd = 0.4;
          if (v.driver === 'player') {
            this.addWanted(2, 'Hit and run');
            this.save.data.stats.peds++;
            this.floats.add(ped.x, ped.y - 14, '+2 WANTED', '#ff3d8b', 11);
          }
          this.audio.hit();
          this.shake(3);
          break;
        }
      }
    }

    updatePeds(dt) {
      for (const ped of this.peds) {
        if (ped.state !== 'downed') {
          for (const v of this.vehicles) {
            if (v.destroyed || v.speed < 80) continue;
            if (U.dist2(ped.x, ped.y, v.x, v.y) < 115 * 115) {
              ped.fleeFrom(v.x, v.y, this);
              break;
            }
          }
        }
        ped.update(dt, this);
      }
    }

    /* ============================================================
       WANTED / POLICE / FAIL STATES
       ============================================================ */
    addWanted(n, reason) {
      const prev = this.wanted;
      this.wanted = U.clamp(this.wanted + n, 0, 5);
      this.wantedCooldown = 0;
      this.wantedDropTimer = 0;
      this.wantedFlash = 1;
      this.policeSpawnTimer = 0;
      if (this.wanted > prev) {
        this.ui.toast((reason || 'Crime') + '  ·  WANTED ' + this.wanted, 'crime', 3);
        this.audio.blip(220, 0.18, 'sawtooth', 0.05, 150);
      }
    }

    updateWanted(dt) {
      if (this.wanted <= 0) {
        this.wantedCooldown = 0;
        this.wantedDropTimer = 0;
        return;
      }
      this.wantedCooldown += dt;
      this.policeSpawnTimer -= dt;

      const cops = [];
      for (const v of this.vehicles) {
        if (v.ai && v.ai.type === 'police' && !v.destroyed) cops.push(v);
      }
      const want = Math.min(4, this.wanted);
      if (cops.length < want && this.policeSpawnTimer <= 0) {
        this.spawnPolice();
        this.policeSpawnTimer = 3.5;
      }

      if (this.wantedCooldown > 18) {
        let near = false;
        for (const c of cops) {
          if (U.dist2(c.x, c.y, this.player.x, this.player.y) < 520 * 520) { near = true; break; }
        }
        if (!near) {
          this.wantedDropTimer += dt;
          if (this.wantedDropTimer > 5) {
            this.wanted--;
            this.wantedDropTimer = 0;
            this.wantedCooldown = 9;
            this.ui.toast(this.wanted > 0 ? 'You lost a wanted star.' : 'You lost the cops.', 'success', 2.5);
            if (this.wanted === 0) this.addScore(100);
          }
        } else {
          this.wantedDropTimer = 0;
        }
      }
    }

    updatePoliceCatch(dt) {
      if (this.wanted <= 0) { this.arrestTimer = 0; this._arrestWarned = false; return; }
      let near = false;
      for (const v of this.vehicles) {
        if (!v.ai || v.ai.type !== 'police' || v.destroyed) continue;
        if (U.dist2(v.x, v.y, this.player.x, this.player.y) < 105 * 105) { near = true; break; }
      }
      const p = this.player;
      if (near) {
        if (!p.inVehicle) this.arrestTimer += dt;
        else if (p.inVehicle.speed < 28) this.arrestTimer += dt;
        else this.arrestTimer = Math.max(0, this.arrestTimer - dt * 1.4);
      } else {
        this.arrestTimer = Math.max(0, this.arrestTimer - dt * 2);
      }
      if (this.arrestTimer > 0.35 && !this._arrestWarned) {
        this._arrestWarned = true;
        this.ui.toast('Police are on you — keep moving!', 'crime', 2.2);
      }
      if (this.arrestTimer <= 0.2) this._arrestWarned = false;
      if (this.arrestTimer >= 1.8) this.playerBusted();
    }

    playerWasted() {
      if (this.mode !== 'playing') return;
      this.mode = 'dead';
      this.player.dead = true;
      this.player.health = 0;
      this.deathTimer = 4.2;
      if (this.player.inVehicle) {
        this.player.inVehicle.driver = null;
        this.player.inVehicle.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
        this.player.inVehicle = null;
      }
      this.missions.abort(this, 'You were wasted.');
      this.save.data.stats.wasted++;
      const loss = Math.min(this.cash, Math.round(this.cash * 0.1));
      this.cash -= loss;
      this.wanted = 0;
      this.arrestTimer = 0;
      this.ui.showDead('Hospital bills: ' + U.money(loss) + ' · Respawning…');
      this.audio.fail();
      this.finalizeRunScore();
      this.persist();
    }

    playerBusted() {
      if (this.mode !== 'playing') return;
      this.mode = 'busted';
      this.deathTimer = 4.2;
      this.player.dead = true;
      if (this.player.inVehicle) {
        this.player.inVehicle.driver = null;
        this.player.inVehicle.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
        this.player.inVehicle = null;
      }
      this.missions.abort(this, 'You were busted.');
      this.save.data.stats.busted++;
      const loss = Math.min(this.cash, Math.round(this.cash * 0.15));
      this.cash -= loss;
      this.wanted = 0;
      this.arrestTimer = 0;
      this.ui.showBusted('Bail paid: ' + U.money(loss) + ' · Respawning…');
      this.audio.arrest();
      this.finalizeRunScore();
      this.persist();
    }

    respawnNow() {
      if (this.mode !== 'dead' && this.mode !== 'busted') return;
      const busted = this.mode === 'busted';
      this.mode = 'playing';
      this.deathTimer = 0;
      this.player.dead = false;
      this.player.reset(this.city.spots.home.x, this.city.spots.home.y);
      this.player.health = this.player.maxHealth;
      this.wanted = 0;
      this.wantedCooldown = 0;
      this.wantedDropTimer = 0;
      this.wantedFlash = 0;
      this.arrestTimer = 0;
      this._arrestWarned = false;
      this.missions.active = null;
      this.prompt = null;
      this.resetPersonalCar();
      for (let i = this.vehicles.length - 1; i >= 0; i--) {
        const v = this.vehicles[i];
        if (v.ai && v.ai.type === 'police') this.vehicles.splice(i, 1);
      }
      this.ui.hideAllScreens();
      this.ui.setHUDVisible(true);
      this.snapCamera();
      this.acc = 0;
      this.ui.toast(busted ? 'Back on the streets. Keep your head down.' : 'Patched up at the hospital.', 'info', 3);
      this.persist();
    }

    explodeVehicle(v) {
      if (!v || v._exploded) return;
      v._exploded = true;
      v.destroyed = true;
      v.health = 0;
      v.controls = { throttle: 0, steer: 0, handbrake: false, nitro: false };
      v.wreckTimer = 25;
      this.particles.burst(v.x, v.y, 30, {
        colors: ['#ffd54a', '#ff7a2e', '#ff3d2e', '#ffffff'],
        speedMin: 50, speedMax: 260, sizeMin: 2, sizeMax: 5,
        lifeMin: 0.35, lifeMax: 1.1, glow: true
      });
      this.particles.smoke(v.x, v.y, 12, 'rgba(40,40,46,.6)');
      this.audio.explosion();
      this.shake(12);
      this.flash = 0.7;
      if (v.driver === 'player') {
        v.driver = null;
        this.player.inVehicle = null;
        this.player.damage(32, this, v.x, v.y);
      }
      if (v.ai && v.ai.type === 'police' && this.wanted > 0) {
        this.addWanted(1, 'Police cruiser destroyed');
      }
      if (v.personal) this.personalRespawnTimer = 18;
      // shockwave
      for (const other of this.vehicles) {
        if (other === v || other.destroyed) continue;
        const d = U.dist(v.x, v.y, other.x, other.y);
        if (d < 130) {
          const a = Math.atan2(other.y - v.y, other.x - v.x);
          const force = (1 - d / 130) * 280;
          other.vx += Math.cos(a) * force;
          other.vy += Math.sin(a) * force;
          other.takeDamage((1 - d / 130) * 30, this);
        }
      }
      if (!this.player.inVehicle) {
        const d = U.dist(v.x, v.y, this.player.x, this.player.y);
        if (d < 110) this.player.damage((1 - d / 110) * 35, this, v.x, v.y);
      }
    }

    /* ============================================================
       SCORE / PERSISTENCE
       ============================================================ */
    updateScore(dt) {
      const p = this.player;
      const v = p.inVehicle;
      if (v && !v.destroyed) {
        const d = U.dist(v.lastX, v.lastY, v.x, v.y);
        if (d < 250) {
          this.save.data.stats.distance += d;
          this.distanceScore += d;
          while (this.distanceScore >= 400) {
            this.distanceScore -= 400;
            this.score += 1;
          }
        }
        if (v.drift > 55 && v.speed > 130) {
          this.driftScoreTimer += dt;
          if (this.driftScoreTimer > 1.25) {
            this.driftScoreTimer = 0;
            this.addScore(15);
            this.floats.add(v.x, v.y - 20, 'DRIFT +15', '#3df0ff', 11);
          }
        } else {
          this.driftScoreTimer = 0;
        }
      }
      for (const veh of this.vehicles) {
        veh.lastX = veh.x;
        veh.lastY = veh.y;
      }
    }

    addCash(n) {
      this.cash = Math.max(0, this.cash + n);
      this.save.data.cash = Math.round(this.cash);
    }

    addScore(n) {
      this.score += n;
      this.save.data.score = Math.round(this.score);
    }

    missionComplete(m, reward) {
      this.addCash(reward);
      this.addScore(reward + 100);
      this.save.data.stats.missions++;
      this.floats.add(this.player.x, this.player.y - 26, '+' + U.money(reward), '#ffd54a', 15);
      this.ui.toast(m.title + ' COMPLETE  ·  +' + U.money(reward), 'success', 4.2);
      this.audio.complete();
      this.particles.burst(this.player.x, this.player.y, 24, {
        colors: ['#ffd54a', '#3df0ff', '#ffffff', '#ff3d8b'],
        speedMin: 40, speedMax: 170, sizeMin: 1.5, sizeMax: 4,
        lifeMin: 0.4, lifeMax: 1.1, glow: true
      });
      this.persist();
    }

    missionFailed(m, reason) {
      this.ui.toast(m.title + ' FAILED  ·  ' + reason, 'fail', 4.2);
      this.audio.fail();
      this.persist();
    }

    finalizeRunScore() {
      if (this.score > 0) {
        this.save.recordScore(this.score, this.save.data.stats.missions, this.runId || this.save.data.currentRunId);
        this.runRecorded = true;
      }
    }

    persist() {
      this.save.data.cash = Math.round(this.cash);
      this.save.data.score = Math.round(this.score);
      this.save.data.upgrades = this.upgrades;
      this.save.data.stats.distance = Math.round(this.save.data.stats.distance);
      this.save.persist();
    }

    autosave(dt) {
      this.autosaveTimer -= dt;
      if (this.autosaveTimer <= 0) {
        this.autosaveTimer = 8;
        this.persist();
      }
    }

    /* ============================================================
       TIME / WEATHER / CAMERA
       ============================================================ */
    updateDayNight(dt) {
      this.dayTime += dt * (86400 / Math.max(60, this.dayLength));
      if (this.dayTime >= 86400) this.dayTime -= 86400;
      const h = this.dayTime / 3600;
      let dark = 0;
      if (h >= 18 && h < 20) dark = U.smoothstep((h - 18) / 2) * 0.72;
      else if (h >= 20 || h < 5) dark = 0.72;
      else if (h >= 5 && h < 7) dark = 0.72 * (1 - U.smoothstep((h - 5) / 2));
      let extra = 0;
      if (this.weather.type === 'storm') extra = 0.1 * this.weather.rain;
      else if (this.weather.type === 'fog') extra = 0.02;
      this.darkness = U.clamp(dark + extra, 0, 0.9);
    }

    clockString() {
      const h = Math.floor(this.dayTime / 3600) % 24;
      const m = Math.floor((this.dayTime % 3600) / 60);
      return U.pad2(h) + ':' + U.pad2(m);
    }

    setWeather(type, immediate) {
      const cfg = {
        clear: { rain: 0, fog: 0, label: 'CLEAR' },
        rain: { rain: 1, fog: 0, label: 'RAIN' },
        fog: { rain: 0, fog: 1, label: 'FOG' },
        storm: { rain: 1, fog: 0.25, label: 'STORM' }
      }[type] || { rain: 0, fog: 0, label: 'CLEAR' };
      this.weather.type = type;
      this.weather.label = cfg.label;
      this.weather.targetRain = cfg.rain;
      this.weather.targetFog = cfg.fog;
      if (immediate) {
        this.weather.rain = cfg.rain;
        this.weather.fog = cfg.fog;
        this.weather.timer = U.rand(70, 150);
      }
    }

    updateWeather(dt) {
      if (!this.weatherEnabled) {
        if (this.weather.type !== 'clear') this.setWeather('clear');
        this.weather.timer = Math.max(this.weather.timer, 20);
      }
      this.weather.timer -= dt;
      if (this.weather.timer <= 0) {
        const roll = Math.random();
        let type = 'clear';
        if (roll < 0.5) type = 'clear';
        else if (roll < 0.72) type = 'rain';
        else if (roll < 0.85) type = 'fog';
        else type = 'storm';
        if (type === this.weather.type) type = type === 'clear' ? 'rain' : 'clear';
        this.setWeather(type);
        this.weather.timer = U.rand(70, 150);
      }
      this.weather.rain = U.damp(this.weather.rain, this.weather.targetRain, 0.55, dt);
      this.weather.fog = U.damp(this.weather.fog, this.weather.targetFog, 0.55, dt);
      this.weather.grip = 1 - this.weather.rain * 0.14 - this.weather.fog * 0.03;

      const rain = this.weather.rain;
      if (rain > 0.02) {
        for (const d of this.rainDrops) {
          d.y += d.speed * dt;
          d.x -= d.speed * 0.22 * dt;
          if (d.y > this.viewH + 30) { d.y = -30; d.x = Math.random() * this.viewW; }
          if (d.x < -30) d.x = this.viewW + 30;
        }
      }

      if (this.weather.type === 'storm' && this.weather.rain > 0.4) {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningTimer = U.rand(7, 18);
          this.lightning = 0.9;
          this.flash = Math.max(this.flash, 0.25);
          this.audio.thunder();
        }
      }
      this.lightning = Math.max(0, this.lightning - dt * 2.4);
    }

    updateCamera(dt) {
      const p = this.player;
      let tx, ty;
      if (p.inVehicle) {
        tx = p.inVehicle.x + p.inVehicle.vx * 0.16;
        ty = p.inVehicle.y + p.inVehicle.vy * 0.16;
      } else {
        tx = p.x + p.vx * 0.12;
        ty = p.y + p.vy * 0.12;
      }
      this.camera.x = U.damp(this.camera.x, tx, 5.2, dt);
      this.camera.y = U.damp(this.camera.y, ty, 5.2, dt);
      this.clampCamera();
    }

    menuCamera(dt) {
      this.menuT += dt;
      const cx = this.city.world / 2, cy = this.city.world / 2;
      const tx = cx + Math.cos(this.menuT * 0.045) * 1050;
      const ty = cy + Math.sin(this.menuT * 0.034) * 820;
      this.camera.x = U.damp(this.camera.x, tx, 1.2, dt);
      this.camera.y = U.damp(this.camera.y, ty, 1.2, dt);
      this.clampCamera();
    }

    snapCamera() {
      this.camera.x = this.player.x;
      this.camera.y = this.player.y;
      this.clampCamera();
    }

    clampCamera() {
      const zoom = this.camera.zoom;
      const hw = this.viewW / (2 * zoom);
      const hh = this.viewH / (2 * zoom);
      if (this.city.world < hw * 2) this.camera.x = this.city.world / 2;
      else this.camera.x = U.clamp(this.camera.x, hw, this.city.world - hw);
      if (this.city.world < hh * 2) this.camera.y = this.city.world / 2;
      else this.camera.y = U.clamp(this.camera.y, hh, this.city.world - hh);
    }

    getViewBounds() {
      const zoom = this.camera.zoom;
      const hw = this.viewW / (2 * zoom) + 120;
      const hh = this.viewH / (2 * zoom) + 120;
      return {
        x0: this.camera.x - hw,
        y0: this.camera.y - hh,
        x1: this.camera.x + hw,
        y1: this.camera.y + hh,
        w: hw * 2,
        h: hh * 2
      };
    }

    updateEffects(dt) {
      this.particles.update(dt);
      this.floats.update(dt);
      this.skids.update(dt);
      this.shakeAmt = Math.max(0, this.shakeAmt * Math.exp(-7 * dt) - 1.5 * dt);
      this.lightning = Math.max(0, this.lightning - dt * 2.4);
      this.flash = Math.max(0, this.flash - dt * 2.2);
    }

    shake(amount) {
      if (!this.save.data.settings.shake) return;
      this.shakeAmt = Math.min(18, this.shakeAmt + amount);
    }

    /* ============================================================
       RENDER
       ============================================================ */
    render() {
      const ctx = this.ctx;
      const vw = this.viewW, vh = this.viewH;
      const cam = this.camera;
      const zoom = cam.zoom;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      ctx.fillStyle = '#05070d';
      ctx.fillRect(0, 0, vw, vh);

      let sx = 0, sy = 0;
      if (this.shakeAmt > 0.1) {
        sx = (Math.random() * 2 - 1) * this.shakeAmt;
        sy = (Math.random() * 2 - 1) * this.shakeAmt;
      }

      ctx.save();
      ctx.translate(vw / 2 + sx, vh / 2 + sy);
      ctx.scale(zoom, zoom);
      ctx.translate(-cam.x, -cam.y);

      const view = this.getViewBounds();
      this.city.draw(ctx, view);
      this.skids.draw(ctx);

      if (this.darkness > 0.02) {
        ctx.fillStyle = 'rgba(7,12,32,' + (this.darkness * 0.68).toFixed(3) + ')';
        ctx.fillRect(view.x0, view.y0, view.w, view.h);
        this.city.drawLighting(ctx, view, this.darkness);
      }
      this.city.drawTrafficSignals(ctx, view, this.time);
      this.drawWaypoint(ctx);

      const drawables = [];
      for (const v of this.vehicles) {
        if (v.x < view.x0 - 80 || v.x > view.x1 + 80 || v.y < view.y0 - 80 || v.y > view.y1 + 80) continue;
        drawables.push({ y: v.y, type: 'v', obj: v });
      }
      for (const ped of this.peds) {
        if (ped.x < view.x0 - 40 || ped.x > view.x1 + 40 || ped.y < view.y0 - 40 || ped.y > view.y1 + 40) continue;
        drawables.push({ y: ped.y, type: 'p', obj: ped });
      }
      if (!this.player.inVehicle && !this.player.dead) {
        if (this.player.x >= view.x0 - 40 && this.player.x <= view.x1 + 40 &&
            this.player.y >= view.y0 - 40 && this.player.y <= view.y1 + 40) {
          drawables.push({ y: this.player.y, type: 'player', obj: this.player });
        }
      }
      drawables.sort(function (a, b) { return a.y - b.y; });
      for (const d of drawables) {
        if (d.type === 'v') d.obj.draw(ctx, this);
        else if (d.type === 'p') d.obj.draw(ctx);
        else d.obj.draw(ctx, this);
      }

      this.missions.draw(ctx, this);
      this.particles.draw(ctx);
      this.floats.draw(ctx);
      ctx.restore();

      this.drawWeather(ctx);
      this.drawMissionArrow(ctx);
      this.drawCountdown(ctx);

      if (this.flash > 0.01) {
        ctx.fillStyle = 'rgba(255,185,110,' + (this.flash * 0.34).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }
      if (this.lightning > 0.01) {
        ctx.fillStyle = 'rgba(225,240,255,' + (this.lightning * 0.5).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }
    }

    drawWaypoint(ctx) {
      if (!this.waypoint) return;
      const pulse = (Math.sin(this.time * 4) + 1) / 2;
      ctx.save();
      ctx.translate(this.waypoint.x, this.waypoint.y);
      ctx.strokeStyle = 'rgba(255,176,46,.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 16 + pulse * 5, 0, U.TAU); ctx.stroke();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath(); ctx.arc(0, 0, 16 + pulse * 5, 0, U.TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffb02e';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeStyle = '#1a1206';
      ctx.lineWidth = 1;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }

    drawWeather(ctx) {
      const rain = this.weather.rain;
      if (rain > 0.02) {
        const count = Math.floor(this.rainDrops.length * rain);
        ctx.save();
        ctx.strokeStyle = 'rgba(165,205,255,' + (0.34 * rain).toFixed(3) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const d = this.rainDrops[i];
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - d.len * 0.22, d.y + d.len);
        }
        ctx.stroke();
        ctx.restore();
      }
      if (this.weather.fog > 0.02) {
        ctx.fillStyle = 'rgba(158,178,198,' + (this.weather.fog * 0.16).toFixed(3) + ')';
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    }

    drawMissionArrow(ctx) {
      const mt = this.missions.getTarget();
      let target = mt;
      if (!target && this.waypoint) {
        target = { x: this.waypoint.x, y: this.waypoint.y, label: 'WAYPOINT', color: '#ffb02e' };
      }
      if (!target) return;
      const zoom = this.camera.zoom;
      const sx = (target.x - this.camera.x) * zoom + this.viewW / 2;
      const sy = (target.y - this.camera.y) * zoom + this.viewH / 2;
      const margin = 84;
      const vw = this.viewW, vh = this.viewH;

      if (sx > margin && sx < vw - margin && sy > margin && sy < vh - margin) {
        // small floating chevron above the marker
        const pulse = (Math.sin(this.time * 4) + 1) / 2;
        ctx.save();
        ctx.translate(sx, sy - 38 - pulse * 6);
        ctx.fillStyle = target.color || '#56f28a';
        ctx.strokeStyle = 'rgba(0,0,0,.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 8); ctx.lineTo(-8, -4); ctx.lineTo(8, -4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
        return;
      }

      const cx = vw / 2, cy = vh / 2;
      let dx = sx - cx, dy = sy - cy;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const ang = Math.atan2(dy, dx);
      const halfW = vw / 2 - margin;
      const halfH = vh / 2 - margin;
      const scale = Math.min(halfW / Math.max(1, Math.abs(dx)), halfH / Math.max(1, Math.abs(dy)));
      const px = cx + dx * scale;
      const py = cy + dy * scale;
      const dist = Math.round(U.dist(this.player.x, this.player.y, target.x, target.y) / 10);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = target.color || '#56f28a';
      ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, 0); ctx.lineTo(-9, 10); ctx.lineTo(-4, 0); ctx.lineTo(-9, -10);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = 'bold 9px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = (target.label || 'TARGET') + '  ' + dist + 'm';
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(4,8,14,.82)';
      ctx.fillRect(px - tw / 2, py + 16, tw, 14);
      ctx.fillStyle = target.color || '#56f28a';
      ctx.fillText(label, px, py + 23);
      ctx.restore();
    }

    drawCountdown(ctx) {
      const m = this.missions.active;
      if (m && m.type === 'race' && m.countdown > 0) {
        const n = Math.max(1, Math.ceil(m.countdown));
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 92px "Courier New", monospace';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0,0,0,.75)';
        ctx.strokeText(String(n), this.viewW / 2, this.viewH / 2 - 10);
        ctx.fillStyle = '#3df0ff';
        ctx.fillText(String(n), this.viewW / 2, this.viewH / 2 - 10);
        ctx.font = 'bold 13px "Courier New", monospace';
        ctx.fillStyle = '#bffaff';
        ctx.fillText('STREET RACE', this.viewW / 2, this.viewH / 2 - 90);
        ctx.restore();
      }
      if (this.arrestTimer > 0.25) {
        const w = 280;
        const x = this.viewW / 2 - w / 2;
        ctx.save();
        ctx.fillStyle = 'rgba(6,10,18,.85)';
        ctx.fillRect(x, 16, w, 38);
        ctx.strokeStyle = '#ff4d5e';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, 16, w, 38);
        ctx.fillStyle = '#ff8a95';
        ctx.font = 'bold 10px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('POLICE ARE ON YOU — MOVE!', this.viewW / 2, 29);
        ctx.fillStyle = '#ff4d5e';
        ctx.fillRect(x + 4, 43, (w - 8) * U.clamp(this.arrestTimer / 1.8, 0, 1), 5);
        ctx.restore();
      }
    }

    /* ============================================================
       AUDIO STATE
       ============================================================ */
    getSirenVolume() {
      let vol = 0;
      for (const v of this.vehicles) {
        if (!v.ai || v.ai.type !== 'police' || v.destroyed) continue;
        const d = U.dist(v.x, v.y, this.player.x, this.player.y);
        vol = Math.max(vol, U.clamp(1 - d / 1500, 0, 1));
      }
      return vol * (this.wanted > 0 ? 1 : 0.25);
    }

    audioState() {
      const active = this.mode === 'playing' || this.mode === 'menu';
      const v = this.player.inVehicle;
      return {
        inVehicle: !!v && !v.destroyed && this.mode === 'playing',
        speed: v ? v.speed : 0,
        throttle: v ? v.controls.throttle : 0,
        boosting: v ? v.nitroActive : false,
        siren: active ? this.getSirenVolume() : 0,
        rain: active ? this.weather.rain : 0
      };
    }
  }

  G.Game = Game;
})(window.GTA);
