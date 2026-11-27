/* ============================================================
   SUNSET CITY — procedural city generation & static renderer
   ============================================================ */
(function (G) {
  'use strict';
  const U = G.utils;

  const BLOCK = 512;
  const GRID = 7;
  const HALF = 64;
  const SIDE = 20;
  const WORLD = BLOCK * GRID;

  const PAL = {
    grass: '#24342b',
    grassAlt: '#2b3d32',
    grassDark: '#1c2b24',
    dirt: '#3a3a2e',
    asphalt: '#22252b',
    sidewalk: '#626a70',
    sidewalkLight: '#6f777d',
    sidewalkDark: '#4b5258',
    curb: '#363c42',
    concrete: '#3a4147',
    wall: ['#4f5862', '#5b5150', '#4c5a55', '#5a4e5f', '#61564a', '#485463', '#584b4b', '#535d66', '#4c4f5d'],
    water: '#2a5a6b',
    waterLight: '#3b7a8b',
    tree: ['#2e5c3d', '#376c46', '#427b50', '#285036'],
    parkPath: '#7b7d74',
    plaza: '#565d63',
    lot: '#30363b',
    line: '#cfc9a4',
    yellow: '#d8b34a'
  };

  const FORCED = {
    '3,3': 'garage',
    '2,4': 'hospital',
    '5,2': 'police',
    '1,2': 'shops',
    '5,5': 'plaza',
    '0,5': 'park',
    '6,1': 'park',
    '6,6': 'park',
    '0,0': 'parking',
    '4,0': 'shops'
  };

  const CAR_COLORS = ['#c74b50', '#4b7bc7', '#d8b34a', '#5aa06a', '#8b5fb5', '#c9c9c9', '#4e5a6b', '#d07a3a', '#3aa0a0', '#a04b7a'];

  class City {
    constructor(seed) {
      this.seed = seed || 90210;
      this.rng = U.mulberry32(this.seed);
      this.block = BLOCK;
      this.grid = GRID;
      this.roadHalf = HALF;
      this.world = WORLD;
      this.buildings = [];
      this.obstacles = [];
      this.streetlights = [];
      this.trafficLights = [];
      this.windowLights = [];
      this.neonLights = [];
      this.parked = [];
      this.pois = [];
      this.blocks = [];
      this.intersections = [];
      this.time = 0;

      for (let j = 0; j <= GRID; j++) {
        for (let i = 0; i <= GRID; i++) this.intersections.push({ x: i * BLOCK, y: j * BLOCK });
      }

      this._makePatterns();
      this._makeGlows();
      this.canvas = U.canvas(WORLD, WORLD);
      this.ctx = this.canvas.getContext('2d');
      this._generate();
      this._makeSpots();
      this._buildMinimap();
    }

    /* ============================================================
       PATTERNS / SPRITES
       ============================================================ */
    _makePatterns() {
      const ac = U.canvas(64, 64);
      const a = ac.getContext('2d');
      a.fillStyle = PAL.asphalt; a.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 180; i++) {
        const v = Math.random();
        a.fillStyle = v < 0.5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.035)';
        a.fillRect(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 2, 1);
      }
      a.strokeStyle = 'rgba(0,0,0,.13)';
      a.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        a.beginPath();
        a.moveTo(Math.random() * 64, Math.random() * 64);
        a.lineTo(Math.random() * 64, Math.random() * 64);
        a.stroke();
      }
      this.asphaltPattern = a.createPattern(ac, 'repeat');

      const pc = U.canvas(64, 64);
      const p = pc.getContext('2d');
      p.fillStyle = PAL.plaza; p.fillRect(0, 0, 64, 64);
      p.strokeStyle = 'rgba(0,0,0,.16)';
      p.strokeRect(0.5, 0.5, 32, 32);
      p.strokeRect(32.5, 32.5, 31, 31);
      for (let i = 0; i < 50; i++) {
        p.fillStyle = 'rgba(255,255,255,.03)';
        p.fillRect(Math.random() * 64, Math.random() * 64, 2, 1);
      }
      this.plazaPattern = p.createPattern(pc, 'repeat');
    }

    _makeGlows() {
      this.glows = {};
      const make = (color) => {
        const c = U.canvas(128, 128);
        const g = c.getContext('2d');
        const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grd.addColorStop(0, U.rgba(color, 0.95));
        grd.addColorStop(0.35, U.rgba(color, 0.34));
        grd.addColorStop(0.7, U.rgba(color, 0.09));
        grd.addColorStop(1, U.rgba(color, 0));
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return c;
      };
      this.glows.warm = make('#ffd28a');
      this.glows.cyan = make('#3df0ff');
      this.glows.pink = make('#ff3d8b');
      this.glows.blue = make('#6f9dff');
      this.glows.red = make('#ff4d5e');
      this.glows.white = make('#eef6ff');
    }

    /* ============================================================
       GENERATION
       ============================================================ */
    _generate() {
      const ctx = this.ctx;
      const rng = this.rng;

      // base grass
      ctx.fillStyle = PAL.grass;
      ctx.fillRect(0, 0, WORLD, WORLD);
      for (let i = 0; i < 5200; i++) {
        const x = rng() * WORLD, y = rng() * WORLD;
        const c = rng();
        ctx.fillStyle = c < 0.45 ? 'rgba(0,0,0,.12)' : (c < 0.8 ? 'rgba(120,160,120,.07)' : 'rgba(200,220,160,.05)');
        ctx.fillRect(x, y, 2 + rng() * 5, 1 + rng() * 2);
      }

      this._drawRoads(ctx);

      for (let j = 0; j < GRID; j++) {
        for (let i = 0; i < GRID; i++) {
          const key = i + ',' + j;
          let type = FORCED[key];
          if (!type) {
            const roll = rng();
            if (roll < 0.50) type = 'buildings';
            else if (roll < 0.66) type = 'shops';
            else if (roll < 0.80) type = 'park';
            else if (roll < 0.88) type = 'plaza';
            else type = 'parking';
          }
          this.blocks.push({ i, j, type });
          this._drawBlock(i, j, type);
        }
      }

      this._drawStreetlightBases(ctx);
      this._drawTrafficLightBases(ctx);
      this._generateRoadParkedCars();

      // outer boundary shading
      const grad = ctx.createLinearGradient(0, 0, 0, 80);
      grad.addColorStop(0, 'rgba(0,0,0,.4)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, WORLD, 80);
      const grad2 = ctx.createLinearGradient(WORLD - 80, 0, WORLD, 0);
      grad2.addColorStop(0, 'rgba(0,0,0,0)');
      grad2.addColorStop(1, 'rgba(0,0,0,.35)');
      ctx.fillStyle = grad2; ctx.fillRect(WORLD - 80, 0, 80, WORLD);
    }

    _drawRoads(ctx) {
      const rng = this.rng;
      // asphalt strips
      ctx.fillStyle = this.asphaltPattern;
      for (let i = 0; i <= GRID; i++) {
        ctx.fillRect(0, i * BLOCK - HALF, WORLD, HALF * 2);
        ctx.fillRect(i * BLOCK - HALF, 0, HALF * 2, WORLD);
      }

      // subtle gutter shading
      for (let i = 0; i <= GRID; i++) {
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        ctx.fillRect(0, i * BLOCK - HALF, WORLD, 2);
        ctx.fillRect(0, i * BLOCK + HALF - 2, WORLD, 2);
        ctx.fillRect(i * BLOCK - HALF, 0, 2, WORLD);
        ctx.fillRect(i * BLOCK + HALF - 2, 0, 2, WORLD);
      }

      // centre double-yellow lines
      ctx.fillStyle = PAL.yellow;
      for (let i = 0; i <= GRID; i++) {
        const cy = i * BLOCK;
        for (let x = 0; x < WORLD; x += 26) {
          const m = ((x % BLOCK) + BLOCK) % BLOCK;
          if (m < 92 || m > BLOCK - 92) continue;
          ctx.fillRect(x, cy - 3, 15, 2);
          ctx.fillRect(x, cy + 1, 15, 2);
        }
        const cx = i * BLOCK;
        for (let y = 0; y < WORLD; y += 26) {
          const m = ((y % BLOCK) + BLOCK) % BLOCK;
          if (m < 92 || m > BLOCK - 92) continue;
          ctx.fillRect(cx - 3, y, 2, 15);
          ctx.fillRect(cx + 1, y, 2, 15);
        }
      }

      // crosswalks + stop bars at intersections
      ctx.fillStyle = 'rgba(225,232,240,.4)';
      for (let j = 0; j <= GRID; j++) {
        for (let i = 0; i <= GRID; i++) {
          const cx = i * BLOCK, cy = j * BLOCK;
          // north & south zebra
          for (let k = -48; k <= 48; k += 14) {
            ctx.fillRect(cx + k, cy - 86, 7, 16);
            ctx.fillRect(cx + k, cy + 70, 7, 16);
          }
          // west & east zebra
          for (let k = -48; k <= 48; k += 14) {
            ctx.fillRect(cx - 86, cy + k, 16, 7);
            ctx.fillRect(cx + 70, cy + k, 16, 7);
          }
        }
      }
      // occasional road repair patches
      for (let i = 0; i < 26; i++) {
        const horiz = rng() < 0.5;
        const road = Math.floor(rng() * (GRID + 1)) * BLOCK;
        const along = rng() * WORLD;
        ctx.fillStyle = 'rgba(0,0,0,.13)';
        if (horiz) ctx.fillRect(along, road + (rng() * 80 - 40), 30 + rng() * 50, 8 + rng() * 16);
        else ctx.fillRect(road + (rng() * 80 - 40), along, 8 + rng() * 16, 30 + rng() * 50);
      }
    }

    _drawBlock(i, j, type) {
      const ctx = this.ctx;
      const rng = this.rng;
      const bx = i * BLOCK + HALF;
      const by = j * BLOCK + HALF;
      const bs = BLOCK - HALF * 2; // 384
      const lx = bx + SIDE, ly = by + SIDE, ls = bs - SIDE * 2; // 344

      // sidewalk slab
      ctx.fillStyle = PAL.sidewalk;
      ctx.fillRect(bx, by, bs, bs);
      ctx.strokeStyle = 'rgba(0,0,0,.16)';
      ctx.lineWidth = 1;
      for (let k = 0; k <= bs; k += 24) {
        ctx.beginPath(); ctx.moveTo(bx + k + 0.5, by); ctx.lineTo(bx + k + 0.5, by + bs); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx, by + k + 0.5); ctx.lineTo(bx + bs, by + k + 0.5); ctx.stroke();
      }
      // sidewalk highlights
      ctx.fillStyle = 'rgba(255,255,255,.05)';
      ctx.fillRect(bx, by, bs, 3);
      // curbs
      ctx.strokeStyle = PAL.curb;
      ctx.lineWidth = 4;
      ctx.strokeRect(bx + 2, by + 2, bs - 4, bs - 4);

      // lot base
      if (type === 'park') {
        ctx.fillStyle = PAL.grassAlt;
      } else if (type === 'plaza') {
        ctx.fillStyle = this.plazaPattern;
      } else if (type === 'parking') {
        ctx.fillStyle = this.asphaltPattern;
      } else {
        ctx.fillStyle = PAL.lot;
      }
      ctx.fillRect(lx, ly, ls, ls);

      // inner curb
      ctx.strokeStyle = 'rgba(0,0,0,.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(lx + 1, ly + 1, ls - 2, ls - 2);

      // grass flecks on non-green lots
      if (type !== 'park' && type !== 'plaza') {
        for (let n = 0; n < 70; n++) {
          ctx.fillStyle = 'rgba(110,140,110,.06)';
          ctx.fillRect(lx + rng() * ls, ly + rng() * ls, 2, 2);
        }
      }

      switch (type) {
        case 'park': this._drawPark(lx, ly, ls); break;
        case 'plaza': this._drawPlaza(lx, ly, ls); break;
        case 'parking': this._drawParking(lx, ly, ls); break;
        case 'shops': this._drawShops(lx, ly, ls); break;
        case 'hospital': this._drawHospital(lx, ly, ls); break;
        case 'police': this._drawPolice(lx, ly, ls); break;
        case 'garage': this._drawGarage(lx, ly, ls); break;
        default: this._drawBuildings(lx, ly, ls); break;
      }
    }

    /* ============================================================
       BLOCK CONTENT
       ============================================================ */
    _drawBuildings(lx, ly, ls) {
      const rng = this.rng;
      const roll = rng();
      if (roll < 0.34) {
        this._addBuilding(lx + 14, ly + 14, ls - 28, ls - 28);
      } else if (roll < 0.68) {
        const gap = 10;
        if (rng() < 0.5) {
          const h = (ls - gap) / 2;
          this._addBuilding(lx + 8, ly + 8, ls - 16, h - 12);
          this._addBuilding(lx + 8, ly + h + gap, ls - 16, h - 12);
        } else {
          const w = (ls - gap) / 2;
          this._addBuilding(lx + 8, ly + 8, w - 12, ls - 16);
          this._addBuilding(lx + w + gap, ly + 8, w - 12, ls - 16);
        }
      } else {
        const gap = 10;
        const w = (ls - gap) / 2, h = (ls - gap) / 2;
        this._addBuilding(lx + 8, ly + 8, w - 12, h - 12);
        this._addBuilding(lx + w + gap, ly + 8, w - 12, h - 12);
        this._addBuilding(lx + 8, ly + h + gap, w - 12, h - 12);
        this._addBuilding(lx + w + gap, ly + h + gap, w - 12, h - 12);
      }
      // small yard props
      if (rng() < 0.4) {
        this._drawTree(lx + 20 + rng() * (ls - 40), ly + 20 + rng() * (ls - 40), 0.65 + rng() * 0.3);
      }
    }

    _drawShops(lx, ly, ls) {
      const rng = this.rng;
      // three shops along the top, parking below
      const names = ['24/7 MART', 'PIZZA', 'PAWN'];
      const colors = ['#5d4b4b', '#4c5a55', '#4f5862'];
      const neon = ['#ff3d8b', '#ffd54a', '#3df0ff'];
      const w = (ls - 30) / 3;
      for (let k = 0; k < 3; k++) {
        const x = lx + 6 + k * (w + 6);
        this._addBuilding(x, ly + 6, w, 142, {
          shop: true,
          color: colors[k],
          label: names[k],
          accent: neon[k],
          awning: neon[k]
        });
      }
      // parking apron
      const py = ly + 160;
      this.ctx.fillStyle = 'rgba(0,0,0,.18)';
      this.ctx.fillRect(lx + 6, py, ls - 12, ls - py - 6);
      this.ctx.strokeStyle = 'rgba(220,226,235,.35)';
      this.ctx.lineWidth = 2;
      for (let k = 0; k < 4; k++) {
        const x = lx + 16 + k * ((ls - 30) / 4);
        this.ctx.beginPath(); this.ctx.moveTo(x, py + 8); this.ctx.lineTo(x, ls - 14); this.ctx.stroke();
      }
      // a couple of parked cars
      for (let k = 0; k < 2; k++) {
        this.parked.push({
          x: lx + 52 + k * 82,
          y: py + 78,
          angle: -Math.PI / 2,
          type: rng() < 0.3 ? 'van' : 'sedan',
          color: U.pick(CAR_COLORS, rng)
        });
      }
    }

    _drawHospital(lx, ly, ls) {
      this._addBuilding(lx + 22, ly + 20, ls - 44, 210, {
        color: '#c9d0d6',
        label: 'SUNSET GENERAL',
        accent: '#ff4d5e',
        cross: true
      });
      // ambulance bay
      this.ctx.fillStyle = 'rgba(255,255,255,.07)';
      this.ctx.fillRect(lx + 20, ly + 246, ls - 40, 84);
      this.ctx.strokeStyle = 'rgba(255,255,255,.3)';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(lx + 20, ly + 246, ls - 40, 84);
      this.parked.push({ x: lx + 120, y: ly + 286, angle: 0, type: 'ambulance', color: '#e9eef4' });
      this._drawTree(lx + ls - 24, ly + 286, 0.55);
    }

    _drawPolice(lx, ly, ls) {
      this._addBuilding(lx + 22, ly + 20, ls - 44, 204, {
        color: '#3c4a66',
        label: 'POLICE PRECINCT',
        accent: '#6f9dff',
        stripes: true
      });
      this.ctx.fillStyle = 'rgba(255,255,255,.06)';
      this.ctx.fillRect(lx + 20, ly + 242, ls - 40, 90);
      this.ctx.strokeStyle = 'rgba(140,170,255,.3)';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(lx + 20, ly + 242, ls - 40, 90);
      this.parked.push({ x: lx + 92, y: ly + 286, angle: 0, type: 'police', color: '#e9eef4' });
      this.parked.push({ x: lx + 208, y: ly + 286, angle: 0, type: 'police', color: '#e9eef4' });
    }

    _drawGarage(lx, ly, ls) {
      this._addBuilding(lx + 22, ly + 20, ls - 44, 214, {
        color: '#4c3f46',
        label: 'TURBO TUNING',
        accent: '#ffd54a',
        garageDoor: true
      });
      // workshop apron & oil stains
      this.ctx.fillStyle = 'rgba(0,0,0,.22)';
      this.ctx.fillRect(lx + 18, ly + 248, ls - 36, 84);
      for (let i = 0; i < 8; i++) {
        this.ctx.fillStyle = 'rgba(0,0,0,.16)';
        this.ctx.beginPath();
        this.ctx.ellipse(lx + 40 + this.rng() * (ls - 80), ly + 260 + this.rng() * 60, 5 + this.rng() * 10, 3 + this.rng() * 5, 0, 0, U.TAU);
        this.ctx.fill();
      }
      this.ctx.strokeStyle = 'rgba(255,213,74,.35)';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(lx + 24, ly + 252, 78, 72);
      this._drawTree(lx + ls - 26, ly + 290, 0.5);
    }

    _drawPark(lx, ly, ls) {
      const rng = this.rng;
      const cx = lx + ls / 2, cy = ly + ls / 2;

      // grass texture patches
      for (let i = 0; i < 90; i++) {
        this.ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,.08)' : 'rgba(120,170,120,.08)';
        this.ctx.fillRect(lx + rng() * ls, ly + rng() * ls, 2 + rng() * 6, 1 + rng() * 3);
      }
      // crossing paths
      this.ctx.fillStyle = PAL.parkPath;
      this.ctx.fillRect(lx, cy - 13, ls, 26);
      this.ctx.fillRect(cx - 13, ly, 26, ls);
      this.ctx.fillStyle = 'rgba(0,0,0,.1)';
      this.ctx.fillRect(lx, cy - 13, ls, 2);
      this.ctx.fillRect(lx, cy + 11, ls, 2);
      this.ctx.fillRect(cx - 13, ly, 2, ls);
      this.ctx.fillRect(cx + 11, ly, 2, ls);

      // pond
      const px = lx + 92, py = ly + 92, pr = 46;
      this.ctx.fillStyle = '#3b3f38';
      this.ctx.beginPath(); this.ctx.ellipse(px, py, pr + 5, pr + 2, 0, 0, U.TAU); this.ctx.fill();
      this.ctx.fillStyle = PAL.water;
      this.ctx.beginPath(); this.ctx.ellipse(px, py, pr, pr - 4, 0, 0, U.TAU); this.ctx.fill();
      this.ctx.fillStyle = 'rgba(140,220,235,.18)';
      this.ctx.beginPath(); this.ctx.ellipse(px - 8, py - 8, pr * 0.55, pr * 0.3, 0.5, 0, U.TAU); this.ctx.fill();
      this.ctx.strokeStyle = 'rgba(180,240,255,.2)';
      this.ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        this.ctx.beginPath();
        this.ctx.ellipse(px + 6, py + 4, 8 + i * 9, 3 + i * 4, 0, 0.2, 2.4);
        this.ctx.stroke();
      }
      this.obstacles.push({ x: px, y: py, r: pr - 4, type: 'pond' });

      // fountain in the other quadrant
      this._drawFountain(lx + ls - 92, ly + ls - 92, 28);

      // trees around edges
      const treeSpots = [
        [lx + 40, ly + ls - 50], [lx + 70, ly + ls - 100], [lx + ls - 46, ly + 60],
        [lx + ls - 60, ly + ls - 130], [lx + 150, ly + ls - 40], [lx + ls - 150, ly + 40],
        [lx + 42, ly + 150], [lx + ls - 38, ly + ls - 38]
      ];
      for (const s of treeSpots) {
        if (Math.abs(s[0] - px) < pr + 30 && Math.abs(s[1] - py) < pr + 30) continue;
        this._drawTree(s[0], s[1], 0.8 + rng() * 0.35);
      }

      // benches
      this._drawBench(cx + 38, cy - 34, 0);
      this._drawBench(cx - 38, cy + 34, Math.PI);
      this._drawBench(cx - 34, cy - 40, Math.PI / 2);
      this._drawBench(cx + 34, cy + 40, -Math.PI / 2);

      // flower beds
      for (let k = 0; k < 4; k++) {
        this.ctx.fillStyle = k % 2 ? 'rgba(255,61,139,.5)' : 'rgba(255,213,74,.5)';
        this.ctx.fillRect(lx + 18 + k * 8, ly + ls - 20, 3, 3);
      }
    }

    _drawPlaza(lx, ly, ls) {
      const rng = this.rng;
      const cx = lx + ls / 2, cy = ly + ls / 2;
      // decorative paving rings
      this.ctx.strokeStyle = 'rgba(255,255,255,.08)';
      this.ctx.lineWidth = 10;
      this.ctx.beginPath(); this.ctx.arc(cx, cy, 120, 0, U.TAU); this.ctx.stroke();
      this.ctx.strokeStyle = 'rgba(0,0,0,.12)';
      this.ctx.lineWidth = 3;
      this.ctx.beginPath(); this.ctx.arc(cx, cy, 100, 0, U.TAU); this.ctx.stroke();
      this._drawFountain(cx, cy, 40);

      // planters
      const planters = [
        [lx + 30, ly + 30], [lx + ls - 30, ly + 30],
        [lx + 30, ly + ls - 30], [lx + ls - 30, ly + ls - 30]
      ];
      for (const p of planters) {
        this.ctx.fillStyle = '#3e444a'; this.ctx.fillRect(p[0] - 11, p[1] - 11, 22, 22);
        this.ctx.fillStyle = '#4b7b50'; this.ctx.fillRect(p[0] - 8, p[1] - 8, 16, 16);
        this.ctx.fillStyle = 'rgba(255,255,255,.08)'; this.ctx.fillRect(p[0] - 8, p[1] - 8, 16, 3);
        this.obstacles.push({ x: p[0], y: p[1], r: 11, type: 'planter' });
      }
      // benches
      this._drawBench(cx - 78, cy + 8, -Math.PI / 2);
      this._drawBench(cx + 78, cy - 8, Math.PI / 2);
      this._drawBench(cx - 10, cy - 78, 0);
      this._drawBench(cx + 10, cy + 78, Math.PI);
      // trees
      this._drawTree(lx + 60, ly + ls - 70, 0.8);
      this._drawTree(lx + ls - 62, ly + 66, 0.75);
      // neon edge strips
      this.ctx.fillStyle = 'rgba(61,240,255,.5)';
      this.ctx.fillRect(lx + 4, ly + 4, ls - 8, 2);
      this.ctx.fillStyle = 'rgba(255,61,139,.4)';
      this.ctx.fillRect(lx + 4, ly + ls - 6, ls - 8, 2);
      this.neonLights.push({ x: cx, y: ly + 6, w: 40, h: 6, color: 'cyan' });
      this.neonLights.push({ x: cx, y: ly + ls - 8, w: 40, h: 6, color: 'pink' });
    }

    _drawParking(lx, ly, ls) {
      const rng = this.rng;
      this.ctx.fillStyle = 'rgba(0,0,0,.14)';
      this.ctx.fillRect(lx + 4, ly + 4, ls - 8, ls - 8);
      this.ctx.strokeStyle = 'rgba(225,232,240,.35)';
      this.ctx.lineWidth = 2;
      for (let row = 0; row < 2; row++) {
        const y = ly + 30 + row * 160;
        for (let k = 0; k < 5; k++) {
          const x = lx + 18 + k * 66;
          this.ctx.strokeRect(x, y, 48, 90);
          if (rng() < 0.55) {
            this.parked.push({
              x: x + 24,
              y: y + 45,
              angle: -Math.PI / 2,
              type: rng() < 0.25 ? 'van' : (rng() < 0.2 ? 'sports' : 'sedan'),
              color: U.pick(CAR_COLORS, rng)
            });
          }
        }
      }
      this.ctx.fillStyle = 'rgba(255,213,74,.35)';
      this.ctx.fillRect(lx + ls / 2 - 2, ly + 140, 4, 60);
      this._drawTree(lx + ls - 20, ly + ls - 20, 0.5);
    }

    /* ============================================================
       BUILDING DRAWING
       ============================================================ */
    _addBuilding(x, y, w, h, opts) {
      opts = opts || {};
      const ctx = this.ctx;
      const rng = this.rng;
      const wall = opts.color || U.pick(PAL.wall, rng);
      const roof = U.shade(wall, 9);
      const roof2 = U.shade(wall, -6);

      // drop shadow
      ctx.fillStyle = 'rgba(0,0,0,.34)';
      ctx.fillRect(x + 7, y + 9, w, h);

      // wall footprint
      ctx.fillStyle = wall;
      ctx.fillRect(x, y, w, h);
      // roof inset
      ctx.fillStyle = roof;
      ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
      // wall lip
      ctx.fillStyle = roof2;
      ctx.fillRect(x + 2, y + h - 7, w - 4, 5);
      // outline
      ctx.strokeStyle = 'rgba(10,13,18,.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      // top light
      ctx.fillStyle = 'rgba(255,255,255,.13)';
      ctx.fillRect(x + 4, y + 4, w - 8, 2);
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      ctx.fillRect(x + 4, y + 4, 2, h - 8);

      // roof details
      const detailCount = 1 + Math.floor(rng() * 3);
      for (let i = 0; i < detailCount; i++) {
        const dw = 10 + rng() * 20, dh = 8 + rng() * 14;
        if (w < dw + 30 || h < dh + 30) continue;
        const dx = x + 14 + rng() * (w - dw - 28);
        const dy = y + 14 + rng() * (h - dh - 34);
        ctx.fillStyle = 'rgba(0,0,0,.24)';
        ctx.fillRect(dx + 2, dy + 3, dw, dh);
        ctx.fillStyle = U.shade(wall, -12);
        ctx.fillRect(dx, dy, dw, dh);
        ctx.fillStyle = U.shade(wall, 16);
        ctx.fillRect(dx + 2, dy + 2, dw - 4, 3);
        ctx.strokeStyle = 'rgba(0,0,0,.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
      }
      // skylight
      if (rng() < 0.45 && w > 90 && h > 90) {
        const sw = 18 + rng() * 14, sh = 10 + rng() * 8;
        const sx = x + 16 + rng() * (w - sw - 32);
        const sy = y + 16 + rng() * (h - sh - 32);
        ctx.fillStyle = 'rgba(61,240,255,.18)';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeStyle = 'rgba(10,20,30,.5)';
        ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
      }

      // windows along the street-facing (south) wall
      const winY = y + h - 15;
      const count = Math.max(2, Math.floor((w - 20) / 22));
      const gap = (w - 20) / count;
      for (let i = 0; i < count; i++) {
        const wx = x + 10 + i * gap + 2;
        const ww = Math.min(9, gap - 5);
        ctx.fillStyle = rng() < 0.22 ? '#6d7f8c' : '#1b2530';
        ctx.fillRect(wx, winY, ww, 5);
        if (rng() < 0.62) {
          this.windowLights.push({ x: wx, y: winY, w: ww, h: 5, color: rng() < 0.25 ? 'cyan' : 'warm' });
        }
      }

      // door
      const doorX = x + w / 2 - 7;
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(doorX, y + h - 16, 14, 14);
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      ctx.fillRect(doorX + 2, y + h - 14, 10, 3);

      // signage
      if (opts.label) {
        const accent = opts.accent || '#ffd54a';
        const sy = y + h - 32;
        ctx.fillStyle = 'rgba(8,10,16,.8)';
        ctx.fillRect(x + w / 2 - Math.min(w / 2 - 8, 66), sy, Math.min(w - 16, 132), 13);
        ctx.fillStyle = accent;
        ctx.font = 'bold 8px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(opts.label, x + w / 2, sy + 7);
        this.neonLights.push({ x: x + w / 2, y: sy + 6, w: 46, h: 12, color: accent === '#ff3d8b' ? 'pink' : (accent === '#3df0ff' ? 'cyan' : (accent === '#6f9dff' ? 'blue' : (accent === '#ff4d5e' ? 'red' : 'warm'))) });
      }

      // shop awning
      if (opts.awning) {
        const ax = x + 6, aw = w - 12;
        const ay = y + h - 4;
        for (let k = 0; k < Math.floor(aw / 8); k++) {
          ctx.fillStyle = k % 2 === 0 ? opts.awning : 'rgba(15,20,28,.9)';
          ctx.fillRect(ax + k * 8, ay, 8, 8);
        }
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.fillRect(ax, ay + 8, aw, 2);
      }

      // red cross for hospital
      if (opts.cross) {
        const cx = x + w / 2, cy = y + 52;
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        ctx.fillRect(cx - 8, cy - 26, 16, 52);
        ctx.fillRect(cx - 26, cy - 8, 52, 16);
        ctx.fillStyle = '#d63a4a';
        ctx.fillRect(cx - 7, cy - 25, 14, 50);
        ctx.fillRect(cx - 25, cy - 7, 50, 14);
        ctx.fillStyle = 'rgba(255,255,255,.25)';
        ctx.fillRect(cx - 7, cy - 25, 14, 3);
      }

      // police stripes
      if (opts.stripes) {
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = k % 2 === 0 ? 'rgba(111,157,255,.45)' : 'rgba(230,240,255,.18)';
          ctx.fillRect(x + 8 + k * 18, y + 10, 10, 5);
        }
      }

      // garage roller door
      if (opts.garageDoor) {
        const gw = Math.min(110, w - 30);
        const gx = x + (w - gw) / 2;
        const gy = y + h - 12;
        ctx.fillStyle = '#161a20';
        ctx.fillRect(gx, gy, gw, 26);
        ctx.strokeStyle = 'rgba(255,213,74,.4)';
        ctx.lineWidth = 1;
        for (let k = 0; k < 5; k++) {
          ctx.beginPath(); ctx.moveTo(gx, gy + 4 + k * 5); ctx.lineTo(gx + gw, gy + 4 + k * 5); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,213,74,.65)';
        ctx.fillRect(gx, gy - 3, gw, 3);
      }

      this.buildings.push({ x: x + 1, y: y + 1, w: w - 2, h: h - 2, kind: opts.shop ? 'shop' : 'building' });
    }

    _drawTree(x, y, scale) {
      const ctx = this.ctx;
      const rng = this.rng;
      const s = scale || 1;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(x + 5 * s, y + 6 * s, 15 * s, 8 * s, 0, 0, U.TAU); ctx.fill();
      ctx.fillStyle = '#3b2f25';
      ctx.beginPath(); ctx.arc(x, y + 2 * s, 4 * s, 0, U.TAU); ctx.fill();
      const base = U.pick(PAL.tree, rng);
      ctx.fillStyle = base;
      ctx.beginPath(); ctx.arc(x, y, 15 * s, 0, U.TAU); ctx.fill();
      ctx.fillStyle = U.shade(base, 12);
      ctx.beginPath(); ctx.arc(x - 5 * s, y - 5 * s, 10 * s, 0, U.TAU); ctx.fill();
      ctx.fillStyle = U.shade(base, -12);
      ctx.beginPath(); ctx.arc(x + 6 * s, y + 4 * s, 8 * s, 0, U.TAU); ctx.fill();
      ctx.fillStyle = 'rgba(220,255,210,.16)';
      ctx.beginPath(); ctx.arc(x - 6 * s, y - 6 * s, 4 * s, 0, U.TAU); ctx.fill();
      this.obstacles.push({ x: x, y: y, r: 9 * s, type: 'tree' });
    }

    _drawBench(x, y, angle) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.fillRect(-11, -3, 24, 9);
      ctx.fillStyle = '#6b4a2e';
      ctx.fillRect(-12, -5, 24, 5);
      ctx.fillStyle = '#8a623c';
      ctx.fillRect(-12, -5, 24, 2);
      ctx.fillStyle = '#4a3420';
      ctx.fillRect(-10, 0, 3, 4);
      ctx.fillRect(7, 0, 3, 4);
      ctx.restore();
    }

    _drawFountain(x, y, r) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath(); ctx.arc(x + 4, y + 5, r + 6, 0, U.TAU); ctx.fill();
      ctx.fillStyle = '#565c62';
      ctx.beginPath(); ctx.arc(x, y, r + 6, 0, U.TAU); ctx.fill();
      ctx.fillStyle = '#3d7d8e';
      ctx.beginPath(); ctx.arc(x, y, r, 0, U.TAU); ctx.fill();
      ctx.fillStyle = 'rgba(160,235,250,.25)';
      ctx.beginPath(); ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.6, 0, U.TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(210,250,255,.45)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, U.TAU); ctx.stroke();
      ctx.fillStyle = '#8b949b';
      ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, U.TAU); ctx.fill();
      ctx.fillStyle = 'rgba(220,250,255,.65)';
      ctx.beginPath(); ctx.arc(x - 2, y - 2, r * 0.1, 0, U.TAU); ctx.fill();
      this.obstacles.push({ x: x, y: y, r: r + 5, type: 'fountain' });
    }

    /* ============================================================
       STREET FURNITURE
       ============================================================ */
    _drawStreetlightBases(ctx) {
      // one lamp per block face, both sides of every road
      for (let j = 0; j <= GRID; j++) {
        for (let i = 0; i < GRID; i++) {
          for (let side = -1; side <= 1; side += 2) {
            const x = i * BLOCK + BLOCK / 2;
            const y = j * BLOCK + side * 74;
            this._streetlight(x, y, side > 0 ? -Math.PI / 2 : Math.PI / 2);
          }
        }
      }
      for (let i = 0; i <= GRID; i++) {
        for (let j = 0; j < GRID; j++) {
          for (let side = -1; side <= 1; side += 2) {
            const x = i * BLOCK + side * 74;
            const y = j * BLOCK + BLOCK / 2;
            this._streetlight(x, y, side > 0 ? Math.PI : 0);
          }
        }
      }
    }

    _streetlight(x, y, angle) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath(); ctx.ellipse(x + 2, y + 3, 6, 4, 0, 0, U.TAU); ctx.fill();
      ctx.fillStyle = '#2b3138';
      ctx.beginPath(); ctx.arc(x, y, 4, 0, U.TAU); ctx.fill();
      const lx = x + Math.cos(angle) * 9;
      const ly = y + Math.sin(angle) * 9;
      ctx.strokeStyle = '#3a424b';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, ly); ctx.stroke();
      ctx.fillStyle = '#d9c48a';
      ctx.beginPath(); ctx.arc(lx, ly, 2.6, 0, U.TAU); ctx.fill();
      this.streetlights.push({ x: lx, y: ly, angle: angle });
    }

    _drawTrafficLightBases(ctx) {
      for (let j = 0; j <= GRID; j++) {
        for (let i = 0; i <= GRID; i++) {
          const cx = i * BLOCK, cy = j * BLOCK;
          const spots = [
            { x: cx - 78, y: cy - 78, axis: 'ew' },
            { x: cx + 78, y: cy + 78, axis: 'ns' }
          ];
          for (const s of spots) {
            ctx.fillStyle = 'rgba(0,0,0,.25)';
            ctx.fillRect(s.x - 3, s.y - 3, 8, 8);
            ctx.fillStyle = '#2b3138';
            ctx.fillRect(s.x - 2, s.y - 2, 5, 5);
            ctx.fillStyle = '#101419';
            ctx.fillRect(s.x - 1, s.y - 1, 3, 3);
            this.trafficLights.push(s);
          }
        }
      }
    }

    _generateRoadParkedCars() {
      const rng = this.rng;
      let attempts = 0;
      while (this.parked.length < 26 && attempts < 300) {
        attempts++;
        const horiz = rng() < 0.5;
        const road = 1 + Math.floor(rng() * (GRID - 1));
        const along = 120 + rng() * (WORLD - 240);
        const m = ((along % BLOCK) + BLOCK) % BLOCK;
        if (m < 110 || m > BLOCK - 110) continue;
        const side = rng() < 0.5 ? -1 : 1;
        const offset = side * 51;
        let x, y, angle;
        if (horiz) {
          x = along; y = road * BLOCK + offset;
          angle = side > 0 ? 0 : Math.PI;
        } else {
          x = road * BLOCK + offset; y = along;
          angle = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        }
        let ok = true;
        for (const p of this.parked) {
          if (U.dist2(x, y, p.x, p.y) < 60 * 60) { ok = false; break; }
        }
        if (!ok) continue;
        this.parked.push({
          x, y, angle,
          type: rng() < 0.2 ? 'van' : (rng() < 0.15 ? 'sports' : 'sedan'),
          color: U.pick(CAR_COLORS, rng)
        });
      }
    }

    /* ============================================================
       SPOTS / POI
       ============================================================ */
    _makeSpots() {
      const B = BLOCK;
      this.spots = {
        home: { x: 3 * B + 120, y: 3 * B + 78 },
        homeCar: { x: 3 * B + 120, y: 3 * B + 42, angle: 0 },
        garage: { x: 3 * B + 256, y: 3 * B + 76 },
        hospital: { x: 2 * B + 256, y: 4 * B + 76 },
        police: { x: 5 * B + 256, y: 2 * B + 76 },
        delivery: { x: 1 * B + 256, y: 2 * B + 76 },
        taxi: { x: 4 * B + 256, y: 4 * B + 76 },
        race: { x: 5 * B + 256, y: 5 * B + 76 },
        rescue: { x: 4 * B + 256, y: 1 * B + 76 }
      };

      const mk = (id, name, x, y, icon, color) => ({ id, name, x, y, icon, color });
      this.pois = [
        mk('market', 'Neon Market', 1 * B + 256, 2 * B + 76, 'shop', '#ff3d8b'),
        mk('hospital', 'Sunset General', 2 * B + 256, 4 * B + 76, 'hospital', '#ff4d5e'),
        mk('plaza', 'Downtown Plaza', 5 * B + 256, 5 * B + 76, 'plaza', '#ffd54a'),
        mk('marina', 'Marina Park', 0 * B + 256, 5 * B + 76, 'park', '#56f28a'),
        mk('eastpark', 'Eastside Park', 6 * B + 256, 1 * B + 76, 'park', '#56f28a'),
        mk('diner', 'Riverside Diner', 6 * B + 256, 6 * B + 76, 'shop', '#3df0ff'),
        mk('oldtown', 'Old Town Market', 2 * B + 256, 0 * B + 76, 'shop', '#ff3d8b'),
        mk('harbor', 'Harbor Lot', 0 * B + 256, 1 * B + 76, 'lot', '#9a7bff'),
        mk('precinct', 'Police Precinct', 5 * B + 256, 2 * B + 76, 'police', '#6f9dff'),
        mk('garage', 'Turbo Tuning', 3 * B + 256, 3 * B + 76, 'garage', '#3df0ff'),
        mk('southside', 'Southside Strip', 4 * B + 256, 6 * B + 76, 'shop', '#ff3d8b'),
        mk('westend', 'West End', 0 * B + 256, 3 * B + 76, 'lot', '#9a7bff')
      ];

      this.deliveryTargets = this.pois.filter(function (p) { return p.id !== 'garage' && p.id !== 'hospital' && p.id !== 'precinct'; });
    }

    /* ============================================================
       MINIMAP
       ============================================================ */
    _buildMinimap() {
      const size = 512;
      this.minimap = U.canvas(size, size);
      const m = this.minimap.getContext('2d');
      m.imageSmoothingEnabled = true;
      m.drawImage(this.canvas, 0, 0, size, size);
      // brighten roads for readability
      m.strokeStyle = 'rgba(205,220,235,.45)';
      m.lineWidth = 2.4;
      for (let i = 0; i <= GRID; i++) {
        const p = (i * BLOCK / WORLD) * size;
        m.beginPath(); m.moveTo(0, p); m.lineTo(size, p); m.stroke();
        m.beginPath(); m.moveTo(p, 0); m.lineTo(p, size); m.stroke();
      }
      // darken edges
      m.strokeStyle = 'rgba(61,240,255,.25)';
      m.lineWidth = 3;
      m.strokeRect(1.5, 1.5, size - 3, size - 3);
    }

    /* ============================================================
       COLLISION HELPERS
       ============================================================ */
    resolveCircle(cx, cy, r) {
      let x = cx, y = cy, hit = null;
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < this.buildings.length; i++) {
          const c = U.circleRect(x, y, r, this.buildings[i]);
          if (c) { x += c.nx * c.depth; y += c.ny * c.depth; hit = c; }
        }
        for (let i = 0; i < this.obstacles.length; i++) {
          const o = this.obstacles[i];
          const c = U.circleCircle(x, y, r, o.x, o.y, o.r);
          if (c) { x += c.nx * c.depth; y += c.ny * c.depth; hit = c; }
        }
      }
      return { x: x, y: y, hit: hit };
    }

    isBlocked(x, y, r) {
      const res = this.resolveCircle(x, y, r || 8);
      return res.hit !== null;
    }

    /* ============================================================
       ROAD / SPAWN HELPERS
       ============================================================ */
    randomRoadPoint(rng) {
      const r = rng || Math.random;
      const horiz = r() < 0.5;
      const road = 1 + Math.floor(r() * (GRID - 1));
      const along = 90 + r() * (WORLD - 180);
      const lane = (r() < 0.5 ? -1 : 1) * 32;
      if (horiz) {
        return { x: along, y: road * BLOCK + lane, angle: lane > 0 ? 0 : Math.PI, horiz: true, road: road };
      }
      return { x: road * BLOCK + lane, y: along, angle: lane > 0 ? -Math.PI / 2 : Math.PI / 2, horiz: false, road: road };
    }

    roadPointAwayFrom(x, y, minDist, maxDist, rng) {
      let best = null;
      for (let i = 0; i < 50; i++) {
        const p = this.randomRoadPoint(rng);
        const d = U.dist(x, y, p.x, p.y);
        if (d >= minDist && d <= maxDist) return p;
        if (!best || Math.abs(d - (minDist + maxDist) / 2) < Math.abs(U.dist(x, y, best.x, best.y) - (minDist + maxDist) / 2)) best = p;
      }
      return best || this.randomRoadPoint(rng);
    }

    isOnRoad(x, y) {
      const mx = ((x % BLOCK) + BLOCK) % BLOCK;
      const my = ((y % BLOCK) + BLOCK) % BLOCK;
      return mx < HALF + 4 || mx > BLOCK - HALF - 4 || my < HALF + 4 || my > BLOCK - HALF - 4;
    }

    randomSidewalkPoint(rng) {
      const r = rng || Math.random;
      const i = Math.floor(r() * GRID), j = Math.floor(r() * GRID);
      const edge = Math.floor(r() * 4);
      const inset = 74;
      let x, y;
      if (edge === 0) { x = i * BLOCK + inset + r() * (BLOCK - inset * 2); y = j * BLOCK + inset; }
      else if (edge === 1) { x = (i + 1) * BLOCK - inset; y = j * BLOCK + inset + r() * (BLOCK - inset * 2); }
      else if (edge === 2) { x = i * BLOCK + inset + r() * (BLOCK - inset * 2); y = (j + 1) * BLOCK - inset; }
      else { x = i * BLOCK + inset; y = j * BLOCK + inset + r() * (BLOCK - inset * 2); }
      return { x, y };
    }

    /* ============================================================
       RENDER
       ============================================================ */
    draw(ctx, view) {
      const x0 = U.clamp(Math.floor(view.x0), 0, WORLD);
      const y0 = U.clamp(Math.floor(view.y0), 0, WORLD);
      const x1 = U.clamp(Math.ceil(view.x1), 0, WORLD);
      const y1 = U.clamp(Math.ceil(view.y1), 0, WORLD);
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) return;
      ctx.drawImage(this.canvas, x0, y0, w, h, x0, y0, w, h);
    }

    drawLighting(ctx, view, darkness) {
      if (darkness <= 0.02) return;
      const glow = this.glows;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // streetlights
      ctx.globalAlpha = darkness * 0.72;
      for (let i = 0; i < this.streetlights.length; i++) {
        const l = this.streetlights[i];
        if (l.x < view.x0 - 150 || l.x > view.x1 + 150 || l.y < view.y0 - 150 || l.y > view.y1 + 150) continue;
        ctx.drawImage(glow.warm, l.x - 150, l.y - 150, 300, 300);
      }

      // neon signs
      ctx.globalAlpha = darkness * 0.8;
      for (let i = 0; i < this.neonLights.length; i++) {
        const n = this.neonLights[i];
        if (n.x < view.x0 - 140 || n.x > view.x1 + 140 || n.y < view.y0 - 140 || n.y > view.y1 + 140) continue;
        const g = glow[n.color] || glow.warm;
        const r = 90 + n.w;
        ctx.drawImage(g, n.x - r, n.y - r, r * 2, r * 2);
      }

      // lit windows
      ctx.globalAlpha = darkness * 0.85;
      for (let i = 0; i < this.windowLights.length; i++) {
        const w = this.windowLights[i];
        if (w.x < view.x0 - 20 || w.x > view.x1 + 20 || w.y < view.y0 - 20 || w.y > view.y1 + 20) continue;
        ctx.fillStyle = w.color === 'cyan' ? 'rgba(120,245,255,.75)' : 'rgba(255,216,140,.7)';
        ctx.fillRect(w.x, w.y, w.w, w.h);
      }
      ctx.restore();
    }

    drawTrafficSignals(ctx, view, time) {
      const greenNS = Math.floor(time / 7) % 2 === 0;
      const greenEW = !greenNS;
      for (let i = 0; i < this.trafficLights.length; i++) {
        const t = this.trafficLights[i];
        if (t.x < view.x0 - 20 || t.x > view.x1 + 20 || t.y < view.y0 - 20 || t.y > view.y1 + 20) continue;
        const green = t.axis === 'ns' ? greenNS : greenEW;
        ctx.fillStyle = green ? '#56f28a' : '#ff4d5e';
        ctx.beginPath();
        ctx.arc(t.x, t.y, 2.1, 0, U.TAU);
        ctx.fill();
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 6, 0, U.TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  City.WORLD = WORLD;
  City.BLOCK = BLOCK;
  City.GRID = GRID;
  City.HALF = HALF;

  G.City = City;
})(window.GTA);
