/* ============================================================
   SUNSET CITY — boot / entry point
   ============================================================ */
(function (G) {
  'use strict';

  let game = null;
  let booted = false;

  function hideLoading() {
    const loading = document.getElementById('loading');
    if (!loading) return;
    loading.classList.add('fade-out');
    setTimeout(function () {
      loading.classList.add('hidden');
      loading.classList.remove('fade-out');
    }, 480);
  }

  function showFatal(message) {
    const loading = document.getElementById('loading');
    if (loading) loading.classList.add('hidden');
    const hud = document.getElementById('hud');
    if (hud) hud.classList.add('hidden');

    let box = document.getElementById('fatalError');
    if (!box) {
      box = document.createElement('div');
      box.id = 'fatalError';
      box.style.cssText = [
        'position:fixed', 'inset:0', 'z-index:9999',
        'display:flex', 'flex-direction:column', 'align-items:center',
        'justify-content:center', 'gap:14px', 'padding:32px',
        'background:rgba(5,7,13,.96)', 'color:#ff6b7d',
        'font-family:"Courier New",monospace', 'text-align:center'
      ].join(';');
      box.innerHTML =
        '<h1 style="font-size:28px;letter-spacing:4px;margin:0">CITY FAILED TO LOAD</h1>' +
        '<p id="fatalMsg" style="max-width:640px;line-height:1.6;color:#ffd0d6;font-size:13px"></p>' +
        '<button id="fatalReload" style="margin-top:8px;padding:10px 22px;background:#ff4d5e;' +
        'border:2px solid #ffd0d6;color:#140508;font:bold 12px "Courier New",monospace;' +
        'letter-spacing:2px;cursor:pointer">RELOAD</button>';
      document.body.appendChild(box);
      document.getElementById('fatalReload').addEventListener('click', function () {
        window.location.reload();
      });
    }
    const msg = document.getElementById('fatalMsg');
    if (msg) msg.textContent = message;
  }

  function missingDependencies() {
    const required = [
      'utils', 'SaveManager', 'AudioEngine', 'Input', 'City',
      'Particles', 'FloatingTexts', 'SkidMarks', 'Vehicle', 'Player',
      'Pedestrian', 'MissionManager', 'UI', 'Game'
    ];
    return required.filter(function (key) { return !G[key]; });
  }

  function boot() {
    if (booted) return;
    booted = true;

    try {
      const missing = missingDependencies();
      if (missing.length) {
        showFatal('Missing game modules: ' + missing.join(', ') +
          '. Make sure every script in index.html loaded correctly.');
        return;
      }

      game = new G.Game();
      window.__game = game;
      window.GTA.game = game;

      // Let the loader paint before the first heavy frame settles.
      requestAnimationFrame(function () {
        hideLoading();
      });

      // Recover audio context if the page is restored from the background.
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && game && game.audio && game.audio.ctx) {
          if (game.audio.ctx.state === 'suspended') game.audio.ctx.resume();
        }
      });

      window.addEventListener('error', function (ev) {
        if (window.__game && window.__game.mode) {
          console.error('[Sunset City] runtime error:', ev.message || ev.error);
        }
      });
    } catch (err) {
      console.error('[Sunset City] boot failed:', err);
      showFatal((err && err.message ? err.message : String(err)) +
        '\n\nCheck the browser console for the full stack trace.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window.GTA = window.GTA || {});
