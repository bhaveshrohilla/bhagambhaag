(() => {
  const STORAGE_BEST = 'bhagam_best_score_v1';
  const STORAGE_COINS = 'bhagam_total_coins_v1';
  const STORAGE_CHAR = 'bhagam_selected_char_v1';
  const STORAGE_SETTINGS = 'bhagam_settings_v1';

  const isTouchCapable =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  function loadSettings() {
    const defaults = { speakReporters: true, mobileControls: isTouchCapable };
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        speakReporters: typeof parsed.speakReporters === 'boolean' ? parsed.speakReporters : defaults.speakReporters,
        mobileControls: typeof parsed.mobileControls === 'boolean' ? parsed.mobileControls : defaults.mobileControls
      };
    } catch {
      return defaults;
    }
  }

  let settings = loadSettings();

  const isUnlocked = (id) => id === 'namo';
  let selectedId = localStorage.getItem(STORAGE_CHAR) || 'namo';
  if (!isUnlocked(selectedId)) {
    selectedId = 'namo';
    localStorage.setItem(STORAGE_CHAR, 'namo');
  }
  let bestScore = Number(localStorage.getItem(STORAGE_BEST) || 0);
  let totalCoins = Number(localStorage.getItem(STORAGE_COINS) || 0);

  const screens = {
    loading: document.getElementById('screen-loading'),
    title: document.getElementById('screen-title'),
    select: document.getElementById('screen-select'),
    game: document.getElementById('screen-game')
  };

  function sync3DPreviews(activeScreen) {
    if (!window.Namo3D || !window.Namo3D.ready) return;
    const isNamo = selectedId === 'namo';
    const titleCanvas = document.getElementById('title-3d-canvas');
    const selectCanvas = document.getElementById('spotlight-3d-canvas');
    window.Namo3D.setPreviewActive('title', titleCanvas, activeScreen === 'title' && isNamo);
    window.Namo3D.setPreviewActive('select', selectCanvas, activeScreen === 'select' && isNamo);
  }

  function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove('active'));
    screens[name].classList.add('active');
    sync3DPreviews(name);
  }

  function getSelectedChar() {
    return window.CHARACTERS.find((c) => c.id === selectedId) || window.CHARACTERS[0];
  }

  function updateTitleShowcase() {
    const ch = getSelectedChar();
    const sprite = window.AssetStore.sprites[ch.id];
    const use3d = ch.id === 'namo' && window.Namo3D && window.Namo3D.ready;
    const imgEl = document.getElementById('title-character-img');
    const canvasEl = document.getElementById('title-3d-canvas');

    imgEl.classList.toggle('hidden', use3d);
    canvasEl.classList.toggle('hidden', !use3d);
    if (!use3d) {
      imgEl.src = sprite ? sprite.dataUrl : ch.image;
    }

    document.getElementById('title-character-name').textContent = ch.name;
    document.getElementById('title-character-role').textContent = ch.role;
    document.getElementById('title-highscore').textContent = bestScore.toLocaleString();
    if (screens.title.classList.contains('active')) {
      sync3DPreviews('title');
    }
  }

  function renderRoster() {
    const grid = document.getElementById('roster-grid');
    grid.innerHTML = '';
    for (const ch of window.CHARACTERS) {
      const sprite = window.AssetStore.sprites[ch.id];
      const card = document.createElement('button');
      card.type = 'button';
      const locked = !isUnlocked(ch.id);
      card.disabled = locked;
      card.className = `roster-card${ch.id === selectedId ? ' selected' : ''}${locked ? ' locked' : ''}`;
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', String(ch.id === selectedId));
      if (locked) card.setAttribute('aria-disabled', 'true');
      card.innerHTML = `
        <img class="roster-thumb" src="${sprite ? sprite.dataUrl : ch.image}" alt="${ch.name}" />
        <div class="roster-meta">
          <strong>${ch.name}</strong>
          <span>${ch.role}</span>
          ${locked ? '<em class="locked-badge">🔒 COMING SOON</em>' : ''}
        </div>
      `;
      card.addEventListener('click', () => {
        if (locked) return;
        window.sfx.click();
        selectCharacter(ch.id);
      });
      grid.appendChild(card);
    }
  }

  function selectCharacter(id) {
    if (!isUnlocked(id)) return;
    selectedId = id;
    localStorage.setItem(STORAGE_CHAR, id);
    const ch = getSelectedChar();
    const sprite = window.AssetStore.sprites[ch.id];

    const use3d = ch.id === 'namo' && window.Namo3D && window.Namo3D.ready;
    const spotImg = document.getElementById('spotlight-img');
    const spotCanvas = document.getElementById('spotlight-3d-canvas');
    spotImg.classList.toggle('hidden', use3d);
    spotCanvas.classList.toggle('hidden', !use3d);
    if (!use3d) {
      spotImg.src = sprite ? sprite.dataUrl : ch.image;
    }
    if (screens.select.classList.contains('active')) {
      sync3DPreviews('select');
    }
    document.getElementById('spotlight-glow').style.background = ch.color;
    document.getElementById('spotlight-tag').textContent = ch.tag;
    document.getElementById('spotlight-tag').style.background = ch.color;
    document.getElementById('spotlight-name').textContent = ch.name;
    document.getElementById('spotlight-quote').textContent = ch.quote;
    document.getElementById('spotlight-desc').textContent = ch.desc;
    document.getElementById('spotlight-perk').textContent = ch.perkLabel;
    const btnStart = document.getElementById('btn-start-run');
    const locked = !isUnlocked(id);
    btnStart.disabled = locked;
    btnStart.classList.toggle('btn-locked', locked);
    if (locked) {
      btnStart.innerHTML = '<span>🔒</span> COMING SOON';
    } else {
      btnStart.innerHTML = `<span>⚡</span> RUN WITH <span id="btn-start-name">${ch.name}</span>!`;
    }
    document.getElementById('select-total-coins').textContent = totalCoins.toLocaleString();

    document.getElementById('stat-speed').style.width = `${ch.stats.speed}%`;
    document.getElementById('stat-agility').style.width = `${ch.stats.agility}%`;
    document.getElementById('stat-swag').style.width = `${ch.stats.swag}%`;

    renderRoster();
    updateTitleShowcase();
  }

  // Initialize Game Engine
  const overlayPause = document.getElementById('overlay-pause');
  const overlayGameOver = document.getElementById('overlay-gameover');

  const game = new window.BhagamGame(document.getElementById('game-canvas'), {
    onHudUpdate: ({ score, coins, shield, magnet, boost, devMode }) => {
      document.getElementById('hud-score').textContent = score.toLocaleString();
      document.getElementById('hud-coins').textContent = coins.toLocaleString();

      const puContainer = document.getElementById('hud-powerups');
      puContainer.innerHTML = '';
      if (devMode) {
        puContainer.innerHTML += '<span class="powerup-pill devmode-pill" title="Dev Mode" aria-label="Dev Mode">🛠️</span>';
      }
      if (shield) {
        puContainer.innerHTML += '<span class="powerup-pill" title="VIP Shield" aria-label="VIP Shield">🛡️</span>';
      }
      if (magnet > 0) {
        puContainer.innerHTML += `<span class="powerup-pill" title="Magnet" aria-label="Magnet">🧲 ${magnet}s</span>`;
      }
      if (boost > 0) {
        puContainer.innerHTML += `<span class="powerup-pill" title="2X Boost" aria-label="2X Boost">⚡ ${boost}s</span>`;
      }
    },
    onTogglePause: () => {
      const paused = game.togglePause();
      overlayPause.classList.toggle('hidden', !paused);
    },
    onTimeOfDayChange: (isNight) => {
      const btn = document.getElementById('btn-daynight');
      if (btn) {
        btn.textContent = isNight ? '🌙' : '☀️';
        btn.title = isNight ? 'Switch to Day (N)' : 'Switch to Night (N)';
      }
    },
    onGameOver: (finalScore, runCoins) => {
      totalCoins += runCoins;
      localStorage.setItem(STORAGE_COINS, String(totalCoins));

      const isNewBest = finalScore > bestScore;
      if (isNewBest) {
        bestScore = finalScore;
        localStorage.setItem(STORAGE_BEST, String(bestScore));
      }

      const ch = getSelectedChar();
      document.getElementById('gameover-badge').textContent = isNewBest ? 'NEW RECORD!' : 'ELECTION BREAK!';
      document.getElementById('gameover-quip').textContent = ch.quip;
      document.getElementById('final-score').textContent = finalScore.toLocaleString();
      document.getElementById('final-coins').textContent = runCoins.toLocaleString();
      document.getElementById('final-best').textContent = bestScore.toLocaleString();
      overlayGameOver.classList.remove('hidden');
      updateTitleShowcase();
    }
  });

  function applySettings() {
    document.body.classList.toggle('show-touch-controls', Boolean(settings.mobileControls));
    game.setSettings(settings);

    const speakBtn = document.getElementById('toggle-speak-reporters');
    if (speakBtn) {
      speakBtn.textContent = settings.speakReporters ? 'ON' : 'OFF';
      speakBtn.classList.toggle('on', settings.speakReporters);
      speakBtn.classList.toggle('off', !settings.speakReporters);
      speakBtn.setAttribute('aria-pressed', String(settings.speakReporters));
    }

    const mobileBtn = document.getElementById('toggle-mobile-controls');
    if (mobileBtn) {
      mobileBtn.textContent = settings.mobileControls ? 'ON' : 'OFF';
      mobileBtn.classList.toggle('on', settings.mobileControls);
      mobileBtn.classList.toggle('off', !settings.mobileControls);
      mobileBtn.setAttribute('aria-pressed', String(settings.mobileControls));
    }
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    applySettings();
  }

  applySettings();

  function startRun() {
    if (!isUnlocked(selectedId)) {
      selectCharacter('namo');
    }
    window.sfx.click();
    overlayPause.classList.add('hidden');
    overlayGameOver.classList.add('hidden');
    applySettings();
    showScreen('game');
    game.start(getSelectedChar());
  }

  // Wire Settings modal
  const overlaySettings = document.getElementById('overlay-settings');
  const openSettings = () => {
    window.sfx.click();
    applySettings();
    overlaySettings.classList.remove('hidden');
  };
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('btn-pause-settings').addEventListener('click', openSettings);
  document.getElementById('btn-settings-close').addEventListener('click', () => {
    window.sfx.click();
    overlaySettings.classList.add('hidden');
  });
  document.getElementById('toggle-speak-reporters').addEventListener('click', () => {
    window.sfx.click();
    settings.speakReporters = !settings.speakReporters;
    saveSettings();
  });
  document.getElementById('toggle-mobile-controls').addEventListener('click', () => {
    window.sfx.click();
    settings.mobileControls = !settings.mobileControls;
    saveSettings();
  });

  // Wire buttons
  document.getElementById('btn-sound').addEventListener('click', (e) => {
    const muted = window.sfx.toggleMute();
    e.currentTarget.textContent = muted ? '🔇' : '🔊';
  });

  document.getElementById('btn-play').addEventListener('click', startRun);
  document.getElementById('btn-open-select').addEventListener('click', () => {
    window.sfx.click();
    selectCharacter(selectedId);
    showScreen('select');
  });

  document.getElementById('btn-select-back').addEventListener('click', () => {
    window.sfx.click();
    showScreen('title');
  });

  document.getElementById('btn-start-run').addEventListener('click', startRun);

  document.getElementById('btn-daynight').addEventListener('click', () => {
    window.sfx.click();
    game.toggleDayNight();
  });

  document.getElementById('btn-pause').addEventListener('click', () => {
    window.sfx.click();
    const paused = game.togglePause();
    overlayPause.classList.toggle('hidden', !paused);
  });

  document.getElementById('btn-resume').addEventListener('click', () => {
    window.sfx.click();
    game.togglePause();
    overlayPause.classList.add('hidden');
  });

  document.getElementById('btn-pause-select').addEventListener('click', () => {
    window.sfx.click();
    game.stop();
    overlayPause.classList.add('hidden');
    selectCharacter(selectedId);
    showScreen('select');
  });

  document.getElementById('btn-pause-quit').addEventListener('click', () => {
    window.sfx.click();
    game.stop();
    overlayPause.classList.add('hidden');
    showScreen('title');
  });

  document.getElementById('btn-retry').addEventListener('click', startRun);

  document.getElementById('btn-gameover-select').addEventListener('click', () => {
    window.sfx.click();
    overlayGameOver.classList.add('hidden');
    selectCharacter(selectedId);
    showScreen('select');
  });

  document.getElementById('btn-gameover-title').addEventListener('click', () => {
    window.sfx.click();
    overlayGameOver.classList.add('hidden');
    showScreen('title');
  });

  // Keyboard navigation on Character Select (unlocked characters only)
  window.addEventListener('keydown', (e) => {
    if (!screens.select.classList.contains('active')) return;
    const unlocked = window.CHARACTERS.filter((c) => isUnlocked(c.id));
    if (unlocked.length === 0) return;
    const idx = Math.max(0, unlocked.findIndex((c) => c.id === selectedId));
    if (e.key === 'ArrowRight') {
      window.sfx.click();
      selectCharacter(unlocked[(idx + 1) % unlocked.length].id);
    } else if (e.key === 'ArrowLeft') {
      window.sfx.click();
      selectCharacter(unlocked[(idx - 1 + unlocked.length) % unlocked.length].id);
    } else if (e.key === 'Enter') {
      startRun();
    }
  });

  // Wire Dev Mode overlay (?devmode=01)
  const overlayDevMode = document.getElementById('overlay-devmode');
  const devModeForm = document.getElementById('devmode-form');
  const devModeInput = document.getElementById('devmode-password');
  const devModeError = document.getElementById('devmode-error');
  const devModeSub = document.getElementById('devmode-sub');
  const btnDevModeCancel = document.getElementById('btn-devmode-cancel');

  function openDevModePrompt(message) {
    if (game.running && !game.paused) {
      game.togglePause();
      overlayPause.classList.remove('hidden');
    }
    devModeSub.textContent = message || 'Enter password to bypass obstacles for 1 hour';
    devModeInput.value = '';
    devModeError.textContent = '';
    devModeError.classList.add('hidden');
    overlayDevMode.classList.remove('hidden');
    setTimeout(() => devModeInput.focus(), 50);
  }

  devModeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    window.sfx.click();
    devModeError.classList.add('hidden');
    try {
      const ok = await window.DevMode.verifyPassword(devModeInput.value);
      if (ok) {
        window.DevMode.grantSession();
      } else {
        devModeError.textContent = 'Incorrect password. Access denied.';
        devModeError.classList.remove('hidden');
        devModeInput.select();
      }
    } catch (err) {
      devModeError.textContent = err && err.message ? err.message : 'Verification failed.';
      devModeError.classList.remove('hidden');
    }
  });

  btnDevModeCancel.addEventListener('click', () => {
    window.sfx.click();
    game.setDevMode(false);
    overlayDevMode.classList.add('hidden');
  });

  // Boot: Asset Loading Screen -> Title Screen
  window.AssetStore.loadAll((pct, msg) => {
    document.getElementById('loader-fill').style.width = `${pct}%`;
    document.getElementById('loader-percent').textContent = `${pct}%`;
    document.getElementById('loader-status').textContent = msg;
  }).then(() => {
    selectCharacter(selectedId);
    showScreen('title');
    if (window.DevMode) {
      window.DevMode.init({
        onGrant: () => {
          game.setDevMode(true);
          overlayDevMode.classList.add('hidden');
        },
        onRequirePassword: () => {
          game.setDevMode(false);
          openDevModePrompt('Enter password to bypass obstacles for 1 hour');
        },
        onExpire: () => {
          game.setDevMode(false);
          openDevModePrompt('1-hour Dev Mode session expired. Enter password again');
        }
      });
    }
  });
})();
