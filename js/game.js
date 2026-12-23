class BhagamGame {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.canvas3d = document.getElementById('game-3d-canvas');
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.lastDt = 0.016;

    this.running = false;
    this.paused = false;
    this.rafId = null;
    this.lastTime = 0;

    this.character = window.CHARACTERS[0];
    this.settings = { speakReporters: true, mobileControls: true };
    this.devMode = false;
    this.isMobile = this.detectMobile();
    this.isCompactScreen = false;
    this.resetState();
    this.bindInputs();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.resize(), 120);
    });
  }

  detectMobile() {
    const isTouch =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent || ''
    );
    return isMobileUA || (isTouch && Math.min(window.innerWidth, window.innerHeight) <= 900);
  }

  resize() {
    this.isMobile = this.detectMobile();
    const dpr = this.isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.w = rect.width || window.innerWidth;
    this.h = rect.height || window.innerHeight;
    this.isCompactScreen = this.isMobile || this.w < this.h || this.w <= 768;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = !this.isMobile;
  }

  resetState() {
    this.speed = 0.58; // z-units per second
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.scrollOffset = 0;

    this.targetLane = 0; // -1, 0, 1
    this.lanePos = 0;
    this.jumpY = 0;
    this.jumpVel = 0;
    this.slideTimer = 0;
    this.runPhase = 0;

    this.shield = false;
    this.magnetTimer = 0;
    this.boostTimer = 0;
    this.invulnTimer = 0;

    this.obstacles = [];
    this.pickups = [];
    this.particles = [];
    this.spawnTimer = 0.6;
    this.pickupTimer = 0.4;
    this.shakeTimer = 0;

    this.camX = 0;
    this.camY = 0;
    this.camZoom = 1;
    this.camRoll = 0;

    // 2-minute highway route sign milestone state
    this.runElapsed = 0;
    this.signInterval = 120; // 2 minutes
    this.signStepMeters = 200; // reduce by 200m every 2 mins
    this.nextSignTime = this.signInterval;
    this.routeStops = [
      { city: 'Rewari', startMeters: 2000 },
      { city: 'Jhajjar', startMeters: 25000 },
      { city: 'Charkhi Dadri', startMeters: 30000 },
      { city: 'Bhiwani', startMeters: 30000 },
      { city: 'Rajasthan Border', startMeters: 45000 }
    ];
    this.routeIndex = 0;
    this.currentRouteMeters = this.routeStops[0].startMeters;
    this.activeSign = null; // { city, distText, timer, duration }

    // Chasing media reporters crowd state
    this.chaserX = 0;
    this.chaserProximity = 0.25;
    this.chaserFlashTimer = 0;
    this.chaserFlashCooldown = 1.6;
    this.chaserShoutTimer = 1.2;
    this.chaserShoutIdx = 0;
    this.chaserShoutOffset = -0.22;
    this.chaserShoutSpoken = false;
    this.chaserQuestions = [
      'सर, क्यों भाग रहे हैं?!',
      'जनता जवाब मांग रही है!',
      'एक बाइट तो दीजिए सर!',
      'रेवाड़ी की सड़कों का क्या हुआ?!',
      'एग्जिट पोल पर क्या कहेंगे?!',
      'पेट्रोल का दाम कब कम होगा?!',
      'सारा पैसा कहाँ गया सर?!',
      'क्या ये यू-टर्न है नेता जी?!'
    ];

    // 5-minute Day / Night cycle state
    this.isNight = false;
    this.nightBlend = 0; // 0 = Day, 1 = Night
    this.dayNightTimer = 0;
    this.dayNightDuration = 300; // 5 minutes

    // Procedural world decor
    this.initWorldDecor();
  }

  initWorldDecor() {
    // Twinkling stars for night sky
    this.stars = [];
    for (let i = 0; i < 36; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.23,
        r: 0.8 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2
      });
    }

    // Drifting clouds
    this.clouds = [];
    for (let i = 0; i < 6; i++) {
      this.clouds.push({
        x: Math.random(),
        y: 0.05 + Math.random() * 0.13,
        scale: 0.65 + Math.random() * 0.75,
        speed: 0.005 + Math.random() * 0.009
      });
    }

    // Randomized horizon buildings with window grids & Indian rooftop details
    const palettes = [
      { front: '#274b9f', side: '#193370', win: '#fde68a' },
      { front: '#3558b8', side: '#213a85', win: '#bae6fd' },
      { front: '#475569', side: '#334155', win: '#fef08a' },
      { front: '#7c4d3a', side: '#5a3527', win: '#fed7aa' },
      { front: '#3b6e6c', side: '#264b49', win: '#e0f2fe' }
    ];
    const roofTypes = ['flat', 'tank', 'antenna', 'billboard'];

    this.skylineBuildings = [];
    let cursor = -0.02;
    while (cursor < 1.02) {
      const bw = 0.045 + Math.random() * 0.055;
      // Leave a slight gap or lower buildings near center road vanishing point (0.42..0.58)
      const inCenter = cursor + bw > 0.38 && cursor < 0.62;
      const bh = inCenter ? 24 + Math.random() * 34 : 52 + Math.random() * 88;
      const pal = palettes[Math.floor(Math.random() * palettes.length)];
      const cols = Math.max(2, Math.floor((bw * 1000) / 18));
      const rows = Math.max(2, Math.floor(bh / 16));
      const litMask = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          litMask.push(Math.random() > 0.38);
        }
      }
      this.skylineBuildings.push({
        x: cursor,
        bw,
        bh,
        pal,
        roof: roofTypes[Math.floor(Math.random() * roofTypes.length)],
        cols,
        rows,
        litMask
      });
      cursor += bw * (0.85 + Math.random() * 0.25);
    }

    // Scrolling roadside props (trees, streetlamps, shops, milestones) in near-to-mid view
    this.roadsideProps = [];
    const propCount = this.isMobile ? 8 : 18;
    for (let i = 0; i < propCount; i++) {
      const z = (i / propCount) * 1.45;
      this.roadsideProps.push(this.createRoadsideProp(-1, z));
      this.roadsideProps.push(this.createRoadsideProp(1, z + 0.04));
    }
  }

  createRoadsideProp(side, z = 1.05) {
    const r = Math.random();
    let kind = 'tree';
    const compact = this.isCompactScreen;
    let laneOffset = compact ? (1.88 + Math.random() * 0.25) : (2.25 + Math.random() * 0.9);
    if (r < 0.42) {
      kind = 'tree';
      laneOffset = compact ? (1.85 + Math.random() * 0.22) : (2.2 + Math.random() * 0.85);
    } else if (r < 0.66) {
      kind = 'lamp';
      laneOffset = compact ? 1.72 : 1.85;
    } else if (r < 0.88) {
      kind = 'shop';
      laneOffset = compact ? (1.98 + Math.random() * 0.22) : (2.95 + Math.random() * 0.65);
    } else {
      kind = 'milestone';
      laneOffset = 1.92;
    }
    const shopColors = ['#f97316', '#eab308', '#ec4899', '#38bdf8', '#a855f7', '#e2e8f0'];
    return {
      side,
      lane: side * laneOffset,
      z,
      kind,
      scaleVar: 0.82 + Math.random() * 0.36,
      color: shopColors[Math.floor(Math.random() * shopColors.length)],
      treeVariant: Math.floor(Math.random() * 3)
    };
  }

  start(character) {
    this.character = character;
    this.resetState();
    if (character.perk === 'startShield') {
      this.shield = true;
    }
    if (this.canvas3d) {
      const use3d = character.id === 'namo' && window.Namo3D && window.Namo3D.ready;
      this.canvas3d.classList.toggle('hidden', !use3d);
    }
    this.running = true;
    this.paused = false;
    if (this.callbacks && typeof this.callbacks.onTimeOfDayChange === 'function') {
      this.callbacks.onTimeOfDayChange(this.isNight);
    }
    this.lastTime = performance.now();
    this.resize();
    this.updateHUD();
    this.loop(this.lastTime);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (window.sfx && typeof window.sfx.stopSpeech === 'function') {
      window.sfx.stopSpeech();
    }
  }

  togglePause() {
    if (!this.running) return false;
    this.paused = !this.paused;
    if (this.paused) {
      if (window.sfx && typeof window.sfx.stopSpeech === 'function') {
        window.sfx.stopSpeech();
      }
    } else {
      this.lastTime = performance.now();
      this.loop(this.lastTime);
    }
    return this.paused;
  }

  setSettings(nextSettings) {
    this.settings = { ...this.settings, ...nextSettings };
    if (!this.settings.speakReporters && window.sfx && typeof window.sfx.stopSpeech === 'function') {
      window.sfx.stopSpeech();
    }
  }

  setDevMode(enabled) {
    this.devMode = Boolean(enabled);
    if (this.running) {
      this.updateHUD();
    }
  }

  toggleDayNight() {
    this.isNight = !this.isNight;
    this.dayNightTimer = 0;
    if (this.callbacks && typeof this.callbacks.onTimeOfDayChange === 'function') {
      this.callbacks.onTimeOfDayChange(this.isNight);
    }
    return this.isNight;
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (!this.running) return;
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        this.callbacks.onTogglePause();
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        this.toggleDayNight();
        return;
      }
      if (this.paused) return;

      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        this.moveLane(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        this.moveLane(1);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') {
        e.preventDefault();
        this.jump();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        this.slide();
      }
    });

    // Detect touch capability on first touch (supports hybrid laptops & DevTools)
    window.addEventListener('touchstart', () => {
      document.body.classList.add('touch-device');
      if (window.sfx && typeof window.sfx.init === 'function') {
        window.sfx.init();
      }
    }, { once: true, passive: true });

    // Touch / swipe controls (instant trigger on touchmove + touchend fallback)
    let activeTouchId = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchHandled = false;
    const SWIPE_THRESHOLD = 24;

    const handleSwipe = (dx, dy) => {
      if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) return false;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.moveLane(dx > 0 ? 1 : -1);
      } else {
        if (dy < 0) this.jump();
        else this.slide();
      }
      return true;
    };

    const findTouch = (touchList, id) => {
      for (let i = 0; i < touchList.length; i++) {
        if (touchList[i].identifier === id) return touchList[i];
      }
      return null;
    };

    this.canvas.addEventListener('touchstart', (e) => {
      if (!this.running || this.paused) return;
      if (activeTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      activeTouchId = t.identifier;
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      touchHandled = false;
    }, { passive: true });

    this.canvas.addEventListener('touchmove', (e) => {
      if (!this.running || this.paused) return;
      e.preventDefault();
      if (activeTouchId === null || touchHandled) return;
      const t = findTouch(e.changedTouches, activeTouchId);
      if (!t) return;
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (handleSwipe(dx, dy)) {
        touchHandled = true;
      }
    }, { passive: false });

    const endTouch = (e) => {
      if (activeTouchId === null) return;
      const t = findTouch(e.changedTouches, activeTouchId);
      if (!t) return;
      if (this.running && !this.paused && !touchHandled) {
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        handleSwipe(dx, dy);
      }
      activeTouchId = null;
      touchHandled = false;
    };

    this.canvas.addEventListener('touchend', endTouch, { passive: true });
    this.canvas.addEventListener('touchcancel', () => {
      activeTouchId = null;
      touchHandled = false;
    }, { passive: true });

    // On-screen touch buttons
    const bindTouchButton = (id, action) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const trigger = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.running || this.paused) return;
        if (window.sfx && typeof window.sfx.init === 'function') {
          window.sfx.init();
        }
        btn.classList.add('pressed');
        action();
      };
      const release = (e) => {
        e.stopPropagation();
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerdown', trigger);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    };

    bindTouchButton('touch-btn-left', () => this.moveLane(-1));
    bindTouchButton('touch-btn-right', () => this.moveLane(1));
    bindTouchButton('touch-btn-jump', () => this.jump());
    bindTouchButton('touch-btn-slide', () => this.slide());
  }

  moveLane(dir) {
    const next = Math.max(-1, Math.min(1, this.targetLane + dir));
    if (next !== this.targetLane) {
      this.targetLane = next;
      window.sfx.swipe();
    }
  }

  jump() {
    if (this.jumpY <= 0.01) {
      this.jumpVel = this.character.perk === 'quickReflex' ? 3.55 : 3.3;
      this.slideTimer = 0;
      window.sfx.jump();
      this.spawnDust(8);
    }
  }

  slide() {
    if (this.jumpY > 0.05) {
      // Fast drop!
      this.jumpVel = -4.5;
    }
    this.slideTimer = this.character.perk === 'quickReflex' ? 0.55 : 0.72;
    window.sfx.slide();
  }

  spawnDust(count) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: this.w * 0.5 + this.lanePos * (this.w * 0.16) + (Math.random() - 0.5) * 30,
        y: this.h * 0.84,
        vx: (Math.random() - 0.5) * 140,
        vy: -Math.random() * 90 - 20,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.5,
        color: '#fff4cc',
        size: 5 + Math.random() * 6
      });
    }
  }

  spawnBurst(x, y, color, count = 14) {
    const actualCount = this.isMobile ? Math.max(4, Math.ceil(count * 0.4)) : count;
    for (let i = 0; i < actualCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 190;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45,
        maxLife: 0.45,
        color,
        size: 4 + Math.random() * 5
      });
    }
  }

  loop(now) {
    if (!this.running || this.paused) return;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.lastDt = dt;

    this.update(dt);
    this.render();

    if (this.running && !this.paused) {
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
  }

  update(dt) {
    // Gradually ramp up speed
    this.speed = Math.min(1.18, this.speed + dt * 0.011);
    this.scrollOffset = (this.scrollOffset + this.speed * dt * 12) % 1;
    this.runPhase += dt * (11 + this.speed * 6);
    this.runElapsed += dt;

    // 5-minute Day / Night cycle (auto-flips every 300s of active run)
    this.dayNightTimer += dt;
    if (this.dayNightTimer >= this.dayNightDuration) {
      this.dayNightTimer -= this.dayNightDuration;
      this.isNight = !this.isNight;
      if (this.callbacks && typeof this.callbacks.onTimeOfDayChange === 'function') {
        this.callbacks.onTimeOfDayChange(this.isNight);
      }
    }
    const targetNight = this.isNight ? 1 : 0;
    this.nightBlend += (targetNight - this.nightBlend) * Math.min(1, dt * 1.4);

    // Every 2 minutes of successful run, show the green highway board (-200m each 2 min, advancing through route)
    if (this.runElapsed >= this.nextSignTime) {
      if (this.currentRouteMeters <= 0 && this.routeIndex < this.routeStops.length - 1) {
        this.routeIndex += 1;
        this.currentRouteMeters = this.routeStops[this.routeIndex].startMeters;
      }

      const stop = this.routeStops[this.routeIndex];
      const meters = Math.max(0, this.currentRouteMeters);
      const distText = meters >= 1000
        ? `${(meters / 1000).toFixed(meters % 1000 === 0 ? 0 : 1)} km`
        : `${meters} m`;

      this.activeSign = {
        city: stop.city,
        distText,
        timer: 3.6,
        duration: 3.6
      };

      this.currentRouteMeters = Math.max(0, this.currentRouteMeters - this.signStepMeters);
      this.nextSignTime += this.signInterval;
    }

    if (this.activeSign) {
      this.activeSign.timer -= dt;
      if (this.activeSign.timer <= 0) {
        this.activeSign = null;
      }
    }

    // Drift clouds & scroll roadside props
    if (this.clouds) {
      for (const c of this.clouds) {
        c.x = (c.x + c.speed * dt) % 1.25;
      }
    }
    if (this.roadsideProps) {
      for (let i = 0; i < this.roadsideProps.length; i++) {
        const prop = this.roadsideProps[i];
        prop.z -= this.speed * dt;
        if (prop.z < -0.18) {
          this.roadsideProps[i] = this.createRoadsideProp(prop.side, 1.38 + Math.random() * 0.14);
        }
      }
    }

    const mult =
      (this.character.perk === 'scoreMultiplier' ? 1.15 : 1) *
      (this.boostTimer > 0 ? 2 : 1);
    this.distance += this.speed * dt * 100;
    this.score += this.speed * dt * 45 * mult;

    // Lane smoothing
    const laneLerp = this.character.perk === 'quickReflex' ? 16 : 12;
    this.lanePos += (this.targetLane - this.lanePos) * Math.min(1, dt * laneLerp);

    // Chasing reporters crowd tracking, proximity surge, camera flashes & shouts
    this.chaserX += (this.lanePos - this.chaserX) * Math.min(1, dt * 4.4);
    const targetProx = this.invulnTimer > 0 ? 0.9 : (this.boostTimer > 0 ? -0.15 : 0.14);
    this.chaserProximity += (targetProx - this.chaserProximity) * Math.min(1, dt * 2.6);

    if (this.chaserFlashTimer > 0) {
      this.chaserFlashTimer = Math.max(0, this.chaserFlashTimer - dt);
    }
    this.chaserFlashCooldown -= dt;
    if (this.chaserFlashCooldown <= 0) {
      this.chaserFlashTimer = 0.2;
      this.chaserFlashCooldown = 1.8 + Math.random() * 1.8;
    }

    this.chaserShoutTimer -= dt;
    if (this.chaserShoutTimer < 0 && !this.chaserShoutSpoken) {
      this.chaserShoutSpoken = true;
      const q = this.chaserQuestions[this.chaserShoutIdx];
      if (this.settings.speakReporters && q && window.sfx && typeof window.sfx.speak === 'function') {
        window.sfx.speak(q);
      }
    }
    if (this.chaserShoutTimer <= -2.1) {
      this.chaserShoutTimer = 2.0 + Math.random() * 1.6;
      this.chaserShoutIdx = Math.floor(Math.random() * this.chaserQuestions.length);
      this.chaserShoutOffset = (Math.random() - 0.5) * 0.55;
      this.chaserShoutSpoken = false;
    }

    // Jump physics
    if (this.jumpY > 0 || this.jumpVel > 0) {
      this.jumpY += this.jumpVel * dt;
      const grav = this.character.perk === 'quickReflex' ? 9.6 : 8.6;
      this.jumpVel -= grav * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.jumpVel = 0;
      }
    }

    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);

    // Smooth drone-style camera tracking (pans on lane change, zooms on jump/slide)
    const isSliding = this.slideTimer > 0;
    const isJumping = this.jumpY > 0.04;
    const targetCamX = -this.lanePos * (this.w * 0.055);
    const targetCamY = isSliding ? -this.h * 0.035 : (isJumping ? this.jumpY * this.h * 0.045 : 0);
    const targetZoom = isSliding ? 1.09 : (isJumping ? 1.06 : 1.0);
    const targetRoll = -(this.targetLane - this.lanePos) * 0.018;

    const camLerp = Math.min(1, dt * 8.5);
    this.camX += (targetCamX - this.camX) * camLerp;
    this.camY += (targetCamY - this.camY) * camLerp;
    this.camZoom += (targetZoom - this.camZoom) * camLerp;
    this.camRoll += (targetRoll - this.camRoll) * Math.min(1, dt * 10);
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    // Spawn obstacles
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnObstacleWave();
      this.spawnTimer = Math.max(0.58, 1.35 - (this.speed - 0.58) * 0.9);
    }

    // Spawn coins & powerups
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.spawnPickupLine();
      this.pickupTimer = 0.95 + Math.random() * 0.7;
    }

    // Update obstacles & check collisions
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.z -= this.speed * dt;

      if (obs.z < 0.09 && obs.z > -0.04 && !obs.hit && !this.devMode) {
        const laneDist = Math.abs(this.lanePos - obs.lane);
        if (laneDist < 0.44) {
          const clearedJump = obs.kind === 'barrier' && this.jumpY > 0.34;
          const clearedSlide = obs.kind === 'banner' && this.slideTimer > 0.02;

          if (!clearedJump && !clearedSlide && this.invulnTimer <= 0) {
            obs.hit = true;
            if (this.shield) {
              this.shield = false;
              this.invulnTimer = 0.9;
              this.shakeTimer = 0.22;
              window.sfx.shieldBreak();
              this.spawnBurst(this.w * 0.5, this.h * 0.7, '#6be5ff', 18);
            } else {
              window.sfx.crash();
              this.shakeTimer = 0.35;
              this.running = false;
              this.callbacks.onGameOver(Math.floor(this.score), this.coins);
              return;
            }
          }
        }
      }

      if (obs.z < -0.2) this.obstacles.splice(i, 1);
    }

    // Update pickups
    const hasMagnet = this.magnetTimer > 0 || this.character.perk === 'coinMagnet';
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.z -= this.speed * dt;

      if (p.kind === 'coin' && hasMagnet && p.z < 0.35 && p.z > -0.05) {
        const pullRate = this.magnetTimer > 0 ? 9 : 3.5;
        p.lane += (this.lanePos - p.lane) * Math.min(1, dt * pullRate);
      }

      if (p.z < 0.11 && p.z > -0.05) {
        const laneDist = Math.abs(this.lanePos - p.lane);
        const reach = this.character.perk === 'coinMagnet' ? 0.62 : 0.48;
        if (laneDist < reach) {
          this.collectPickup(p);
          this.pickups.splice(i, 1);
          continue;
        }
      }

      if (p.z < -0.15) this.pickups.splice(i, 1);
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    this.updateHUD();
  }

  collectPickup(p) {
    const mult =
      (this.character.perk === 'scoreMultiplier' ? 1.15 : 1) *
      (this.boostTimer > 0 ? 2 : 1);

    if (p.kind === 'coin') {
      this.coins += 1;
      this.score += Math.round(15 * mult);
      window.sfx.coin();
    } else if (p.kind === 'shield') {
      this.shield = true;
      window.sfx.powerup();
    } else if (p.kind === 'magnet') {
      this.magnetTimer = 8;
      window.sfx.powerup();
    } else if (p.kind === 'boost') {
      this.boostTimer = 8;
      window.sfx.powerup();
    }
  }

  spawnObstacleWave() {
    const lanes = [-1, 0, 1];
    // Always leave at least 1 lane passable
    const blockedCount = Math.random() < 0.42 ? 2 : 1;
    const shuffled = lanes.sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, blockedCount);
    const kinds = ['barrier', 'train', 'banner'];

    for (const lane of chosen) {
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      this.obstacles.push({ lane, z: 1.05, kind, hit: false });
    }
  }

  spawnPickupLine() {
    const lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
    const roll = Math.random();
    if (roll < 0.14) {
      const powers = ['shield', 'magnet', 'boost'];
      const kind = powers[Math.floor(Math.random() * powers.length)];
      this.pickups.push({ lane, z: 1.05, kind });
    } else {
      for (let k = 0; k < 4; k++) {
        this.pickups.push({ lane, z: 1.02 + k * 0.085, kind: 'coin' });
      }
    }
  }

  updateHUD() {
    this.callbacks.onHudUpdate({
      score: Math.floor(this.score),
      coins: this.coins,
      shield: this.shield,
      magnet: Math.ceil(this.magnetTimer),
      boost: Math.ceil(this.boostTimer),
      devMode: this.devMode
    });
  }

  getHorizonY() {
    return this.isCompactScreen ? this.h * 0.27 : this.h * 0.25;
  }

  // Project normalized (lane, z) -> screen { x, y, scale }
  project(lane, z) {
    const horizonY = this.getHorizonY();
    const groundY = this.h * 0.94;
    const clampedZ = Math.max(-0.15, z);
    const zFactor = this.isCompactScreen ? 3.85 : 5.2;
    const p = 1 / (1 + clampedZ * zFactor);
    const y = horizonY + (groundY - horizonY) * p;
    const laneSpread = this.isCompactScreen
      ? this.w * 0.305 * p
      : Math.min(this.w * 0.28, this.h * 0.34) * p;
    const x = this.w * 0.5 + lane * laneSpread;
    return { x, y, scale: p };
  }

  lerpHex(hexA, hexB, t) {
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
    const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
    const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  render() {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;

    ctx.save();
    if (this.shakeTimer > 0) {
      ctx.translate((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
    }

    // Dynamic drone camera transform (pan, bank, zoom)
    const pivotX = w * 0.5;
    const pivotY = h * 0.74;
    ctx.translate(pivotX + this.camX, pivotY + this.camY);
    ctx.rotate(this.camRoll);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-pivotX, -pivotY);

    // 1. Sky Gradient (smoothly blends Day <-> Night)
    const nb = this.nightBlend || 0;
    const sky = ctx.createLinearGradient(0, -h * 0.2, 0, h * 0.36);
    sky.addColorStop(0, this.lerpHex('#1252cf', '#060a1c', nb));
    sky.addColorStop(1, this.lerpHex('#68dbff', '#172554', nb));
    ctx.fillStyle = sky;
    ctx.fillRect(-w * 0.25, -h * 0.25, w * 1.5, h * 1.5);

    // Twinkling stars at night (skipped on mobile for performance)
    if (!this.isMobile && nb > 0.04 && this.stars) {
      for (const st of this.stars) {
        const tw = 0.55 + 0.45 * Math.sin(this.runPhase * 0.12 + st.phase);
        ctx.fillStyle = `rgba(255, 255, 255, ${nb * tw * 0.9})`;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sun (fades out at night) & Moon (fades in at night)
    const sunX = w * 0.82;
    const sunY = h * 0.14;
    if (nb < 0.98) {
      ctx.save();
      ctx.globalAlpha = 1 - nb;
      if (!this.isMobile) {
        const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 85);
        sunGlow.addColorStop(0, 'rgba(255, 245, 180, 0.95)');
        sunGlow.addColorStop(0.45, 'rgba(255, 225, 120, 0.35)');
        sunGlow.addColorStop(1, 'rgba(255, 225, 120, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 85, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(255, 244, 168, 0.95)';
      ctx.beginPath();
      ctx.arc(sunX, sunY, this.isMobile ? 24 : 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (nb > 0.02) {
      ctx.save();
      ctx.globalAlpha = nb;
      const moonX = w * 0.78;
      const moonY = h * 0.12;
      if (!this.isMobile) {
        const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 68);
        moonGlow.addColorStop(0, 'rgba(241, 245, 249, 0.9)');
        moonGlow.addColorStop(0.45, 'rgba(186, 230, 253, 0.28)');
        moonGlow.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.fillStyle = moonGlow;
        ctx.beginPath();
        ctx.arc(moonX, moonY, 68, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(moonX, moonY, this.isMobile ? 20 : 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.clouds) {
      ctx.fillStyle = nb > 0.5
        ? `rgba(148, 163, 184, ${0.78 - nb * 0.52})`
        : 'rgba(255, 255, 255, 0.78)';
      const cloudLimit = this.isMobile ? 2 : this.clouds.length;
      for (let ci = 0; ci < cloudLimit; ci++) {
        const c = this.clouds[ci];
        const cx = (c.x - 0.1) * w;
        const cy = c.y * h;
        const cs = c.scale * (this.isMobile ? 20 : 26);
        ctx.beginPath();
        ctx.arc(cx, cy, cs, 0, Math.PI * 2);
        ctx.arc(cx + cs * 0.85, cy - cs * 0.25, cs * 0.82, 0, Math.PI * 2);
        ctx.arc(cx + cs * 1.65, cy + cs * 0.05, cs * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Distant Cityscape
    this.drawSkyline(ctx, w, h);

    // 2. Ground & Perspective 3-Lane Road
    const horizonY = this.getHorizonY();
    if (this.isMobile) {
      ctx.fillStyle = this.lerpHex('#229954', '#104225', nb);
    } else {
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      groundGrad.addColorStop(0, this.lerpHex('#1e8a4a', '#0c381f', nb));
      groundGrad.addColorStop(0.45, this.lerpHex('#27ae60', '#124f2c', nb));
      groundGrad.addColorStop(1, this.lerpHex('#1f7a42', '#0b301b', nb));
      ctx.fillStyle = groundGrad;
    }
    ctx.fillRect(-w * 0.25, horizonY, w * 1.5, h * 1.2);

    // Unlimited far horizon (FAR_Z = 16.0): far stretch rendered in low-detail for zero GPU overhead
    const FAR_Z = 16.0;
    const DETAIL_Z = 1.25;

    // Sandy / gravel roadside shoulders outside the curbs (slim border on mobile/compact screens)
    const shoulderOuter = this.isCompactScreen ? 1.82 : 2.22;
    for (const side of [-1, 1]) {
      const sTopIn = this.project(side * 1.62, FAR_Z);
      const sTopOut = this.project(side * shoulderOuter, FAR_Z);
      const sBotOut = this.project(side * shoulderOuter, -0.15);
      const sBotIn = this.project(side * 1.62, -0.15);
      ctx.fillStyle = this.lerpHex('#c2a676', '#594c36', nb);
      ctx.beginPath();
      ctx.moveTo(sTopIn.x, sTopIn.y);
      ctx.lineTo(sTopOut.x, sTopOut.y);
      ctx.lineTo(sBotOut.x, sBotOut.y);
      ctx.lineTo(sBotIn.x, sBotIn.y);
      ctx.closePath();
      ctx.fill();
    }

    // Scrolling ground grass & gravel texture strips (desktop only; keeps mobile clean & fast)
    const segStep = 1 / 14;
    const texSegs = 20;
    if (!this.isMobile && !this.isCompactScreen) {
      for (let i = 0; i < texSegs; i++) {
        const z0 = (i - this.scrollOffset) * segStep;
        const z1 = (i + 0.45 - this.scrollOffset) * segStep;
        if (z1 < -0.15 || z0 > DETAIL_Z) continue;
        const cz0 = Math.max(-0.15, z0);
        const cz1 = Math.min(DETAIL_Z, z1);
        if (i % 2 === 0) {
          for (const side of [-1, 1]) {
            const p0 = this.project(side * 2.35, cz0);
            const p1 = this.project(side * 4.5, cz0);
            const p2 = this.project(side * 4.5, cz1);
            const p3 = this.project(side * 2.35, cz1);
            ctx.fillStyle = 'rgba(14, 78, 40, 0.16)';
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    }

    // Road asphalt base (-1.5 to +1.5) converging to pinpoint vanishing point at FAR_Z
    const tl = this.project(-1.5, FAR_Z);
    const tr = this.project(1.5, FAR_Z);
    const br = this.project(1.5, -0.15);
    const bl = this.project(-1.5, -0.15);

    if (this.isMobile) {
      ctx.fillStyle = '#2b3348';
    } else {
      const roadGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      roadGrad.addColorStop(0, '#475569');
      roadGrad.addColorStop(0.25, '#333b52');
      roadGrad.addColorStop(1, '#1e2436');
      ctx.fillStyle = roadGrad;
    }
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fill();

    // Far low-detail coarse road bands & tire-track details (desktop only)
    if (!this.isMobile) {
      const farBands = [
        [1.25, 2.2],
        [2.8, 4.5],
        [5.5, 9.0],
        [10.5, 16.0]
      ];
      for (const [fz0, fz1] of farBands) {
        const f0 = this.project(-1.45, fz0);
        const f1 = this.project(1.45, fz0);
        const f2 = this.project(1.45, fz1);
        const f3 = this.project(-1.45, fz1);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.beginPath();
        ctx.moveTo(f0.x, f0.y);
        ctx.lineTo(f1.x, f1.y);
        ctx.lineTo(f2.x, f2.y);
        ctx.lineTo(f3.x, f3.y);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle worn tire-track texture along all 3 lanes (hi-res near/mid)
      for (const laneCenter of [-1, 0, 1]) {
        for (const offset of [-0.18, 0.18]) {
          const tPt = this.project(laneCenter + offset, DETAIL_Z);
          const bPt = this.project(laneCenter + offset, -0.15);
          ctx.strokeStyle = 'rgba(12, 16, 28, 0.22)';
          ctx.lineWidth = Math.max(1.5, 12 * bPt.scale);
          ctx.beginPath();
          ctx.moveTo(tPt.x, tPt.y);
          ctx.lineTo(bPt.x, bPt.y);
          ctx.stroke();
        }
      }

      // Subtle scrolling asphalt grain bands (hi-res near/mid)
      for (let i = 0; i < texSegs; i++) {
        if (i % 3 !== 0) continue;
        const z0 = (i - this.scrollOffset) * segStep;
        const z1 = (i + 0.25 - this.scrollOffset) * segStep;
        if (z1 < -0.15 || z0 > DETAIL_Z) continue;
        const cz0 = Math.max(-0.15, z0);
        const cz1 = Math.min(DETAIL_Z, z1);
        const a0 = this.project(-1.45, cz0);
        const a1 = this.project(1.45, cz0);
        const a2 = this.project(1.45, cz1);
        const a3 = this.project(-1.45, cz1);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
        ctx.beginPath();
        ctx.moveTo(a0.x, a0.y);
        ctx.lineTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.lineTo(a3.x, a3.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Subtle distinct shading for the center lane (-0.5..0.5) all the way to FAR_Z
    const cTopL = this.project(-0.5, FAR_Z);
    const cTopR = this.project(0.5, FAR_Z);
    const cBotR = this.project(0.5, -0.15);
    const cBotL = this.project(-0.5, -0.15);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.beginPath();
    ctx.moveTo(cTopL.x, cTopL.y);
    ctx.lineTo(cTopR.x, cTopR.y);
    ctx.lineTo(cBotR.x, cBotR.y);
    ctx.lineTo(cBotL.x, cBotL.y);
    ctx.closePath();
    ctx.fill();

    // Scrolling perspective curb blocks (yellow & white) along near/mid road edges
    const segCount = 20;
    for (let i = 0; i < segCount; i++) {
      const z0 = (i - this.scrollOffset) * segStep;
      const z1 = (i + 1 - this.scrollOffset) * segStep;
      if (z1 < -0.15 || z0 > DETAIL_Z) continue;
      const cz0 = Math.max(-0.15, z0);
      const cz1 = Math.min(DETAIL_Z, z1);
      const isYellow = i % 2 === 0;

      for (const side of [-1, 1]) {
        const innerX = side * 1.5;
        const outerX = side * 1.62;
        const p0 = this.project(innerX, cz0);
        const p1 = this.project(outerX, cz0);
        const p2 = this.project(outerX, cz1);
        const p3 = this.project(innerX, cz1);
        ctx.fillStyle = isYellow ? '#ffd426' : '#f1f5f9';
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Crisp solid outer road edge lines converging to infinity
    for (const edge of [-1.5, 1.5]) {
      const tPt = this.project(edge, FAR_Z);
      const bPt = this.project(edge, -0.15);
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(tPt.x, tPt.y);
      ctx.lineTo(bPt.x, bPt.y);
      ctx.stroke();
    }

    // Perspective-scaled scrolling dashed lane dividers (hi-res near/mid)
    for (let i = 0; i < segCount; i++) {
      if (i % 2 !== 0) continue;
      const z0 = (i - this.scrollOffset) * segStep;
      const z1 = (i + 0.58 - this.scrollOffset) * segStep;
      if (z1 < -0.15 || z0 > DETAIL_Z) continue;
      const cz0 = Math.max(-0.15, z0);
      const cz1 = Math.min(DETAIL_Z, z1);

      for (const laneEdge of [-0.5, 0.5]) {
        const p0 = this.project(laneEdge, cz0);
        const p1 = this.project(laneEdge, cz1);
        const halfW0 = Math.max(1.0, 5.5 * p0.scale);
        const halfW1 = Math.max(0.7, 5.5 * p1.scale);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.beginPath();
        ctx.moveTo(p0.x - halfW0, p0.y);
        ctx.lineTo(p0.x + halfW0, p0.y);
        ctx.lineTo(p1.x + halfW1, p1.y);
        ctx.lineTo(p1.x - halfW1, p1.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 2.5 Roadside Props (sorted far -> near, near/mid view only)
    if (this.roadsideProps) {
      const sortedProps = [...this.roadsideProps].sort((a, b) => b.z - a.z);
      for (const prop of sortedProps) {
        if (prop.z >= -0.15 && prop.z <= 1.5) {
          this.drawRoadsideProp(ctx, prop);
        }
      }
    }

    // Distant horizon fog blending the far infinite road into the sky
    const fogH = h * 0.08;
    const fogGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + fogH);
    const fogR = Math.round(104 + (23 - 104) * nb);
    const fogG = Math.round(219 + (37 - 219) * nb);
    const fogB = Math.round(255 + (84 - 255) * nb);
    fogGrad.addColorStop(0, `rgba(${fogR}, ${fogG}, ${fogB}, 0.82)`);
    fogGrad.addColorStop(1, `rgba(${fogR}, ${fogG}, ${fogB}, 0)`);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(-w * 0.25, horizonY, w * 1.5, fogH);

    // 3. Depth-sorted Obstacles & Pickups (far -> near), split around player at z = 0
    const drawables = [];
    for (const o of this.obstacles) drawables.push({ type: 'obs', z: o.z, data: o });
    for (const p of this.pickups) drawables.push({ type: 'pick', z: p.z, data: p });
    drawables.sort((a, b) => b.z - a.z);

    const isBehindPlayer = (item) => {
      if (item.type === 'obs' && item.data.kind === 'barrier' && this.jumpY > 0.22) {
        // Jumping player is above the barrier
        return true;
      }
      if (item.type === 'obs' && item.data.kind === 'banner' && item.z <= 0.08) {
        // Overhead banner stays in front of sliding/passing player
        return false;
      }
      return item.z > 0.04;
    };

    for (const item of drawables) {
      if (!isBehindPlayer(item)) continue;
      if (item.type === 'obs') this.drawObstacle(ctx, item.data);
      else this.drawPickup(ctx, item.data);
    }

    // 4. Player Character (at z = 0)
    this.drawPlayer(ctx);

    // Draw obstacles/pickups in front of the player
    for (const item of drawables) {
      if (isBehindPlayer(item)) continue;
      if (item.type === 'obs') this.drawObstacle(ctx, item.data);
      else this.drawPickup(ctx, item.data);
    }

    // 4.5 Chasing Reporters Crowd (behind player at bottom of screen)
    this.drawChasingReporters(ctx);

    // 5. Particles
    for (const pt of this.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // 6. Screen-space Green Highway Board ("Rewari ^ 2 km", -100m every 10s)
    if (this.activeSign) {
      this.drawHighwaySign(ctx, w, h, this.activeSign);
    }
  }

  drawSkyline(ctx, w, h) {
    const base = this.getHorizonY();

    // Distant hazy hills behind buildings
    ctx.fillStyle = 'rgba(20, 58, 128, 0.38)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.1, base);
    ctx.quadraticCurveTo(w * 0.15, base - 48, w * 0.38, base);
    ctx.quadraticCurveTo(w * 0.65, base - 58, w * 0.92, base);
    ctx.lineTo(w * 1.1, base);
    ctx.closePath();
    ctx.fill();

    if (!this.skylineBuildings) return;

    for (const b of this.skylineBuildings) {
      const bx = w * b.x;
      const bw = w * b.bw;
      const by = base - b.bh;

      // Main building facade
      ctx.fillStyle = b.pal.front;
      ctx.fillRect(bx, by, bw, b.bh);

      // 2.5D shaded side wall
      const sideW = Math.max(4, bw * 0.16);
      ctx.fillStyle = b.pal.side;
      ctx.fillRect(bx + bw - sideW, by, sideW, b.bh);

      // Roof cornice
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(bx - 1, by, bw + 2, 3);

      // Rooftop details & window grid (skipped on mobile for smooth FPS)
      if (this.isMobile) continue;

      if (b.roof === 'tank') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(bx + bw * 0.22, by - 9, Math.max(6, bw * 0.24), 9);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(bx + bw * 0.24, by - 8, Math.max(4, bw * 0.2), 3);
      } else if (b.roof === 'antenna') {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.5, by);
        ctx.lineTo(bx + bw * 0.5, by - 16);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(bx + bw * 0.5, by - 16, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.roof === 'billboard') {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(bx + bw * 0.12, by - 12, bw * 0.68, 9);
        ctx.strokeStyle = '#12172b';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + bw * 0.12, by - 12, bw * 0.68, 9);
      }

      // Window grid
      const padX = 4;
      const padY = 6;
      const usableW = Math.max(4, bw - sideW - padX * 2);
      const cellW = usableW / b.cols;
      const cellH = (b.bh - padY * 2) / b.rows;
      let idx = 0;
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          const lit = b.litMask[idx++];
          ctx.fillStyle = lit ? b.pal.win : 'rgba(15, 23, 42, 0.45)';
          const wx = bx + padX + c * cellW + cellW * 0.18;
          const wy = by + padY + r * cellH + cellH * 0.2;
          ctx.fillRect(wx, wy, Math.max(2, cellW * 0.6), Math.max(2, cellH * 0.55));
        }
      }
    }
  }

  drawRoadsideProp(ctx, prop) {
    const { x, y, scale } = this.project(prop.lane, prop.z);
    const propScaleFactor = this.isCompactScreen ? 0.58 : 1.0;
    const s = scale * prop.scaleVar * propScaleFactor;
    if (s < 0.06) return;

    ctx.save();
    if (prop.kind === 'tree') {
      if (!this.isMobile) {
        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.beginPath();
        ctx.ellipse(x, y, 26 * s, 7 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Trunk
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(x - 6 * s, y - 58 * s, 12 * s, 58 * s);
      if (!this.isMobile) {
        ctx.strokeStyle = '#12172b';
        ctx.lineWidth = Math.max(1, 2 * s);
        ctx.strokeRect(x - 6 * s, y - 58 * s, 12 * s, 58 * s);
      }

      // Foliage clusters
      const greens = [
        ['#15803d', '#22c55e', '#4ade80'],
        ['#166534', '#16a34a', '#86efac'],
        ['#14532d', '#15803d', '#4ade80']
      ][prop.treeVariant];
      if (this.isMobile) {
        ctx.fillStyle = greens[0];
        ctx.beginPath();
        ctx.arc(x, y - 72 * s, 26 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const blobs = [
          { dx: 0, dy: -74, r: 28, c: greens[0] },
          { dx: -18, dy: -62, r: 21, c: greens[1] },
          { dx: 18, dy: -60, r: 21, c: greens[1] },
          { dx: -4, dy: -84, r: 20, c: greens[2] }
        ];
        for (const bl of blobs) {
          ctx.fillStyle = bl.c;
          ctx.beginPath();
          ctx.arc(x + bl.dx * s, y + bl.dy * s, bl.r * s, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (prop.kind === 'lamp') {
      // Highway streetlight pole curving toward the road
      const armDir = -prop.side;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = Math.max(1.5, 5 * s);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 135 * s);
      ctx.lineTo(x + armDir * 38 * s, y - 142 * s);
      ctx.stroke();

      // Lamp head + warm glow
      const lx = x + armDir * 38 * s;
      const ly = y - 142 * s;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, ly + 4 * s, 7 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(254, 240, 138, ${0.22 + (this.nightBlend || 0) * 0.42})`;
      ctx.beginPath();
      ctx.arc(lx, ly + 10 * s, (20 + (this.nightBlend || 0) * 14) * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'shop') {
      // Roadside Indian shopfront / building with awning & texture
      const sw = 104 * s;
      const sh = 112 * s;
      const bx = x - sw / 2;
      const by = y - sh;

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(bx - 4 * s, y - 3 * s, sw + 8 * s, 7 * s);

      // Wall
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1.2, 2.2 * s);
      ctx.fillRect(bx, by, sw, sh);
      ctx.strokeRect(bx, by, sw, sh);

      // Colorful shop awning
      ctx.fillStyle = prop.color;
      ctx.fillRect(bx - 4 * s, by + sh * 0.42, sw + 8 * s, 18 * s);
      ctx.strokeRect(bx - 4 * s, by + sh * 0.42, sw + 8 * s, 18 * s);

      // Upper windows
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx + sw * 0.16, by + 12 * s, sw * 0.26, 20 * s);
      ctx.fillRect(bx + sw * 0.58, by + 12 * s, sw * 0.26, 20 * s);

      // Lower shutter door
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(bx + sw * 0.2, by + sh * 0.62, sw * 0.6, sh * 0.38);
      ctx.strokeRect(bx + sw * 0.2, by + sh * 0.62, sw * 0.6, sh * 0.38);
    } else {
      // Indian NH yellow-and-white milestone stone
      const mw = 22 * s;
      const mh = 28 * s;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1, 2 * s);
      ctx.beginPath();
      ctx.roundRect(x - mw / 2, y - mh, mw, mh, [8 * s, 8 * s, 0, 0]);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.roundRect(x - mw / 2, y - mh, mw, mh * 0.42, [8 * s, 8 * s, 0, 0]);
      ctx.fill();
    }
    ctx.restore();
  }

  drawChasingReporters(ctx) {
    const sprite = window.AssetStore && window.AssetStore.sprites && window.AssetStore.sprites.reportersCrowd;
    if (!sprite || !sprite.canvas) return;

    const w = this.w;
    const h = this.h;
    const sprintBounce = Math.abs(Math.sin(this.runPhase * 1.18)) * 9;
    const swayX = Math.sin(this.runPhase * 0.59) * 6;
    const tilt = Math.sin(this.runPhase * 0.59) * 0.032;
    const pulse = 1 + Math.sin(this.runPhase * 1.18) * 0.025;

    const laneSpread = Math.min(115, w * 0.14);
    const cx = w * 0.5 + this.chaserX * laneSpread + swayX;

    // Position near bottom edge behind the runner; surges upward when player stumbles
    const baseDrawH = Math.min(155, Math.max(90, h * 0.19));
    let drawH = baseDrawH * pulse * (1 + Math.max(0, this.chaserProximity) * 0.12);
    const aspect = sprite.width / (sprite.height || 1);
    let drawW = drawH * aspect;
    if (drawW > w * 0.86) {
      drawW = w * 0.86;
      drawH = drawW / aspect;
    }

    // Bottom anchor rises into frame as proximity increases
    const anchorY = h + 28 - this.chaserProximity * 34 - sprintBounce;

    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.rotate(tilt);

    // Ground shadow under the chasing pack
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, -8, drawW * 0.44, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw the reporters crowd sprite
    ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);

    // Periodic camera flash star-burst from the cameraman in the center
    if (this.chaserFlashTimer > 0) {
      const flashAlpha = Math.min(1, this.chaserFlashTimer / 0.12);
      const fx = drawW * 0.05;
      const fy = -drawH * 0.72;
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      const grad = ctx.createRadialGradient(fx, fy, 2, fx, fy, 36);
      grad.addColorStop(0, 'rgba(255, 255, 230, 0.98)');
      grad.addColorStop(0.4, 'rgba(255, 224, 102, 0.65)');
      grad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Comic question speech bubble popping above the chasing reporters
    if (this.chaserShoutTimer < 0 && this.chaserShoutTimer > -2.05) {
      const label = this.chaserQuestions[this.chaserShoutIdx] || 'सर, क्यों भाग रहे हैं?!';
      const pop = Math.min(1, (-this.chaserShoutTimer) / 0.15);
      const fade = Math.min(1, (2.05 + this.chaserShoutTimer) / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(pop, fade);
      const bubbleX = Math.max(-w * 0.34, Math.min(w * 0.34, drawW * this.chaserShoutOffset));
      ctx.translate(bubbleX, -drawH - 10);
      ctx.scale(0.85 + pop * 0.15, 0.85 + pop * 0.15);

      ctx.font = 'bold 13px Fredoka, sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 20;
      const ph = 26;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph, pw, ph, 11);
      ctx.fill();
      ctx.stroke();

      // Speech bubble tail pointing down to the reporter
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, 0);
      ctx.stroke();

      ctx.fillStyle = '#12172b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -ph / 2);
      ctx.restore();
    }

    ctx.restore();
  }

  drawHighwaySign(ctx, w, h, sign) {
    const t = sign.timer;
    const dur = sign.duration;
    const elapsed = dur - t;
    // Smooth drop-in & slide-out animation
    const enter = Math.min(1, elapsed / 0.28);
    const exit = Math.min(1, t / 0.32);
    const alpha = Math.min(enter, exit);
    const yOffset = (1 - enter) * -36 + (1 - exit) * -28;

    const boardW = Math.min(390, Math.max(290, w * 0.78));
    const boardH = 74;
    const bx = (w - boardW) / 2;
    const by = 68 + yOffset;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    // Steel gantry poles
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = '#12172b';
    ctx.lineWidth = 2;
    for (const px of [bx + 26, bx + boardW - 34]) {
      ctx.fillRect(px, 0, 8, by + 6);
      ctx.strokeRect(px, 0, 8, by + 6);
    }

    // NHAI Highway Green Board
    ctx.fillStyle = '#007a3d';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(bx, by, boardW, boardH, 12);
    ctx.fill();
    ctx.stroke();

    // Outer dark ink border for arcade pop
    ctx.strokeStyle = '#12172b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bx - 2, by - 2, boardW + 4, boardH + 4, 14);
    ctx.stroke();

    // Text: City   ^   Distance
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    const cy = by + boardH / 2;
    const fontSize = w < 440 ? 18 : 22;

    ctx.font = `bold ${fontSize}px Fredoka, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(sign.city, bx + 18, cy);

    // Upward highway arrow (^)
    const ax = bx + boardW * 0.65;
    ctx.strokeStyle = '#ffd426';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, cy + 13);
    ctx.lineTo(ax, cy - 12);
    ctx.moveTo(ax - 10, cy - 2);
    ctx.lineTo(ax, cy - 13);
    ctx.lineTo(ax + 10, cy - 2);
    ctx.stroke();

    // Distance text
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Fredoka, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(sign.distText, bx + boardW - 18, cy);

    ctx.restore();
  }

  drawChasingReporters(ctx) {
    const sprite = window.AssetStore && window.AssetStore.sprites && window.AssetStore.sprites.reportersCrowd;
    if (!sprite || !sprite.canvas) return;

    const w = this.w;
    const h = this.h;
    const sprintBounce = Math.abs(Math.sin(this.runPhase * 1.18)) * 9;
    const swayX = Math.sin(this.runPhase * 0.59) * 6;
    const tilt = Math.sin(this.runPhase * 0.59) * 0.032;
    const pulse = 1 + Math.sin(this.runPhase * 1.18) * 0.025;

    const laneSpread = Math.min(115, w * 0.14);
    const cx = w * 0.5 + this.chaserX * laneSpread + swayX;

    // Position near bottom edge behind the runner; surges upward when player stumbles
    const baseDrawH = Math.min(155, Math.max(90, h * 0.19));
    let drawH = baseDrawH * pulse * (1 + Math.max(0, this.chaserProximity) * 0.12);
    const aspect = sprite.width / (sprite.height || 1);
    let drawW = drawH * aspect;
    if (drawW > w * 0.86) {
      drawW = w * 0.86;
      drawH = drawW / aspect;
    }

    // Bottom anchor rises into frame as proximity increases
    const anchorY = h + 28 - this.chaserProximity * 34 - sprintBounce;

    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.rotate(tilt);

    // Ground shadow under the chasing pack
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, -8, drawW * 0.44, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw the reporters crowd sprite
    ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);

    // Periodic camera flash star-burst from the cameraman in the center
    if (this.chaserFlashTimer > 0) {
      const flashAlpha = Math.min(1, this.chaserFlashTimer / 0.12);
      const fx = drawW * 0.05;
      const fy = -drawH * 0.72;
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      const grad = ctx.createRadialGradient(fx, fy, 2, fx, fy, 36);
      grad.addColorStop(0, 'rgba(255, 255, 230, 0.98)');
      grad.addColorStop(0.4, 'rgba(255, 224, 102, 0.65)');
      grad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Comic question speech bubble popping above the chasing reporters
    if (this.chaserShoutTimer < 0 && this.chaserShoutTimer > -2.05) {
      const label = this.chaserQuestions[this.chaserShoutIdx] || 'सर, क्यों भाग रहे हैं?!';
      const pop = Math.min(1, (-this.chaserShoutTimer) / 0.15);
      const fade = Math.min(1, (2.05 + this.chaserShoutTimer) / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(pop, fade);
      const bubbleX = Math.max(-w * 0.34, Math.min(w * 0.34, drawW * this.chaserShoutOffset));
      ctx.translate(bubbleX, -drawH - 10);
      ctx.scale(0.85 + pop * 0.15, 0.85 + pop * 0.15);

      ctx.font = 'bold 13px Fredoka, sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 20;
      const ph = 26;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph, pw, ph, 11);
      ctx.fill();
      ctx.stroke();

      // Speech bubble tail pointing down to the reporter
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, 0);
      ctx.stroke();

      ctx.fillStyle = '#12172b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -ph / 2);
      ctx.restore();
    }

    ctx.restore();
  }

  drawObstacle(ctx, obs) {
    const { x, y, scale } = this.project(obs.lane, obs.z);
    const bw = Math.min(122, this.w * 0.26) * scale;
    ctx.save();

    if (obs.kind === 'barrier') {
      // Karnataka Police Barricade — JUMP OVER
      const bh = 54 * scale;
      const legH = 12 * scale;
      const boardH = bh - legH;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.fillRect(x - bw / 2 - 4 * scale, y - 4 * scale, bw + 8 * scale, 9 * scale);

      // Steel stand legs
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1.5, 2.5 * scale);
      for (const lx of [x - bw / 2 + 8 * scale, x + bw / 2 - 16 * scale]) {
        ctx.fillRect(lx, y - legH - 2 * scale, 8 * scale, legH + 2 * scale);
        ctx.strokeRect(lx, y - legH - 2 * scale, 8 * scale, legH + 2 * scale);
      }

      // Main bright yellow police barricade board
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1.5, 3 * scale);
      ctx.fillRect(x - bw / 2, y - bh, bw, boardH);
      ctx.strokeRect(x - bw / 2, y - bh, bw, boardH);

      // Subtle top highlight on yellow board
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(x - bw / 2 + 2 * scale, y - bh + 2 * scale, bw - 4 * scale, 5 * scale);

      // Thin black & white reflective bottom strip
      const stripY = y - legH - 7 * scale;
      ctx.fillStyle = '#12172b';
      ctx.fillRect(x - bw / 2 + 2 * scale, stripY, bw - 4 * scale, 5 * scale);
      ctx.fillStyle = '#ffffff';
      for (let sx = -0.4; sx <= 0.35; sx += 0.25) {
        ctx.fillRect(x + bw * sx, stripY, bw * 0.11, 5 * scale);
      }

      // Flashing red & blue police beacons on top corners
      const flash = Math.sin(this.runPhase * 1.4) > 0;
      ctx.fillStyle = flash ? '#ef4444' : '#3b82f6';
      ctx.beginPath();
      ctx.arc(x - bw * 0.38, y - bh - 4 * scale, 5.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = flash ? '#3b82f6' : '#ef4444';
      ctx.beginPath();
      ctx.arc(x + bw * 0.38, y - bh - 4 * scale, 5.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (scale > 0.32) {
        ctx.fillStyle = '#12172b';
        ctx.font = `bold ${Math.max(7, Math.round(10.5 * scale))}px Fredoka, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('KARNATAKA POLICE', x, y - bh + boardH * 0.44);
      }
    } else if (obs.kind === 'banner') {
      // Overhead Gantry Banner — SLIDE UNDER
      const bh = 168 * scale;
      const signH = 52 * scale;

      // Side poles with dark outline
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1.5, 2.5 * scale);
      for (const px of [x - bw / 2, x + bw / 2 - 11 * scale]) {
        ctx.fillRect(px, y - bh, 11 * scale, bh);
        ctx.strokeRect(px, y - bh, 11 * scale, bh);
      }

      // Overhead sign
      ctx.fillStyle = '#ff2e73';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1.5, 3 * scale);
      ctx.fillRect(x - bw / 2 - 8 * scale, y - bh, bw + 16 * scale, signH);
      ctx.strokeRect(x - bw / 2 - 8 * scale, y - bh, bw + 16 * scale, signH);

      // Bottom hazard trim
      ctx.fillStyle = '#ffd426';
      ctx.fillRect(x - bw / 2 - 8 * scale, y - bh + signH - 8 * scale, bw + 16 * scale, 8 * scale);

      if (scale > 0.34) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(16 * scale)}px Fredoka, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('SLIDE ↓', x, y - bh + 30 * scale);
      }
    } else {
      // Kal Tak Media OB Van — DODGE LEFT OR RIGHT
      const vanSprite = window.AssetStore && window.AssetStore.sprites && window.AssetStore.sprites.kalTakVan;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(x - bw / 2 - 6 * scale, y - 4 * scale, bw + 12 * scale, 10 * scale);

      if (vanSprite && vanSprite.canvas) {
        const drawH = 192 * scale;
        const aspect = vanSprite.width / (vanSprite.height || 1);
        const drawW = drawH * aspect;
        ctx.drawImage(vanSprite.canvas, x - drawW / 2, y - drawH, drawW, drawH);
      } else {
        // Fallback vector van if sprite failed to load
        const bh = 168 * scale;
        const roofH = 14 * scale;

        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#12172b';
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.beginPath();
        ctx.moveTo(x - bw / 2, y - bh);
        ctx.lineTo(x - bw / 2 + 10 * scale, y - bh - roofH);
        ctx.lineTo(x + bw / 2 - 10 * scale, y - bh - roofH);
        ctx.lineTo(x + bw / 2, y - bh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(x - bw / 2, y - bh, bw, bh);
        ctx.strokeRect(x - bw / 2, y - bh, bw, bh);

        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(x - bw * 0.38, y - bh + 18 * scale, bw * 0.76, 44 * scale);
        ctx.strokeRect(x - bw * 0.38, y - bh + 18 * scale, bw * 0.76, 44 * scale);

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x - bw * 0.42, y - 34 * scale, bw * 0.84, 18 * scale);

        ctx.fillStyle = '#ffd426';
        ctx.beginPath();
        ctx.arc(x - bw * 0.3, y - 24 * scale, 9 * scale, 0, Math.PI * 2);
        ctx.arc(x + bw * 0.3, y - 24 * scale, 9 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawChasingReporters(ctx) {
    const sprite = window.AssetStore && window.AssetStore.sprites && window.AssetStore.sprites.reportersCrowd;
    if (!sprite || !sprite.canvas) return;

    const w = this.w;
    const h = this.h;
    const sprintBounce = Math.abs(Math.sin(this.runPhase * 1.18)) * 9;
    const swayX = Math.sin(this.runPhase * 0.59) * 6;
    const tilt = Math.sin(this.runPhase * 0.59) * 0.032;
    const pulse = 1 + Math.sin(this.runPhase * 1.18) * 0.025;

    const laneSpread = Math.min(115, w * 0.14);
    const cx = w * 0.5 + this.chaserX * laneSpread + swayX;

    // Position near bottom edge behind the runner; surges upward when player stumbles
    const baseDrawH = Math.min(155, Math.max(90, h * 0.19));
    let drawH = baseDrawH * pulse * (1 + Math.max(0, this.chaserProximity) * 0.12);
    const aspect = sprite.width / (sprite.height || 1);
    let drawW = drawH * aspect;
    if (drawW > w * 0.86) {
      drawW = w * 0.86;
      drawH = drawW / aspect;
    }

    // Bottom anchor rises into frame as proximity increases
    const anchorY = h + 28 - this.chaserProximity * 34 - sprintBounce;

    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.rotate(tilt);

    // Ground shadow under the chasing pack
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, -8, drawW * 0.44, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw the reporters crowd sprite
    ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);

    // Periodic camera flash star-burst from the cameraman in the center
    if (this.chaserFlashTimer > 0) {
      const flashAlpha = Math.min(1, this.chaserFlashTimer / 0.12);
      const fx = drawW * 0.05;
      const fy = -drawH * 0.72;
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      const grad = ctx.createRadialGradient(fx, fy, 2, fx, fy, 36);
      grad.addColorStop(0, 'rgba(255, 255, 230, 0.98)');
      grad.addColorStop(0.4, 'rgba(255, 224, 102, 0.65)');
      grad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Comic question speech bubble popping above the chasing reporters
    if (this.chaserShoutTimer < 0 && this.chaserShoutTimer > -2.05) {
      const label = this.chaserQuestions[this.chaserShoutIdx] || 'सर, क्यों भाग रहे हैं?!';
      const pop = Math.min(1, (-this.chaserShoutTimer) / 0.15);
      const fade = Math.min(1, (2.05 + this.chaserShoutTimer) / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(pop, fade);
      const bubbleX = Math.max(-w * 0.34, Math.min(w * 0.34, drawW * this.chaserShoutOffset));
      ctx.translate(bubbleX, -drawH - 10);
      ctx.scale(0.85 + pop * 0.15, 0.85 + pop * 0.15);

      ctx.font = 'bold 13px Fredoka, sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 20;
      const ph = 26;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph, pw, ph, 11);
      ctx.fill();
      ctx.stroke();

      // Speech bubble tail pointing down to the reporter
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, 0);
      ctx.stroke();

      ctx.fillStyle = '#12172b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -ph / 2);
      ctx.restore();
    }

    ctx.restore();
  }

  drawPickup(ctx, p) {
    const { x, y, scale } = this.project(p.lane, p.z);
    const bob = Math.sin(this.runPhase * 0.7 + p.z * 8) * 6 * scale;
    const py = y - 42 * scale + bob;
    const r = 20 * scale;

    ctx.save();
    if (p.kind === 'coin') {
      ctx.fillStyle = '#ffd426';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = Math.max(1.5, 3 * scale);
      ctx.beginPath();
      ctx.arc(x, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff8cc';
      ctx.beginPath();
      ctx.arc(x - r * 0.25, py - r * 0.25, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const colors = { shield: '#47c5ff', magnet: '#ff3e7f', boost: '#22d372' };
      const labels = { shield: '🛡️', magnet: '🧲', boost: '⚡' };
      ctx.fillStyle = colors[p.kind];
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = Math.max(1.5, 3 * scale);
      ctx.beginPath();
      ctx.arc(x, py, r * 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (scale > 0.35) {
        ctx.font = `${Math.round(20 * scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[p.kind], x, py + 1);
      }
    }
    ctx.restore();
  }

  drawChasingReporters(ctx) {
    const sprite = window.AssetStore && window.AssetStore.sprites && window.AssetStore.sprites.reportersCrowd;
    if (!sprite || !sprite.canvas) return;

    const w = this.w;
    const h = this.h;
    const sprintBounce = Math.abs(Math.sin(this.runPhase * 1.18)) * 9;
    const swayX = Math.sin(this.runPhase * 0.59) * 6;
    const tilt = Math.sin(this.runPhase * 0.59) * 0.032;
    const pulse = 1 + Math.sin(this.runPhase * 1.18) * 0.025;

    const laneSpread = Math.min(115, w * 0.14);
    const cx = w * 0.5 + this.chaserX * laneSpread + swayX;

    // Position near bottom edge behind the runner; surges upward when player stumbles
    const baseDrawH = Math.min(155, Math.max(90, h * 0.19));
    let drawH = baseDrawH * pulse * (1 + Math.max(0, this.chaserProximity) * 0.12);
    const aspect = sprite.width / (sprite.height || 1);
    let drawW = drawH * aspect;
    if (drawW > w * 0.86) {
      drawW = w * 0.86;
      drawH = drawW / aspect;
    }

    // Bottom anchor rises into frame as proximity increases
    const anchorY = h + 28 - this.chaserProximity * 34 - sprintBounce;

    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.rotate(tilt);

    // Ground shadow under the chasing pack
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, -8, drawW * 0.44, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw the reporters crowd sprite
    ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);

    // Periodic camera flash star-burst from the cameraman in the center
    if (this.chaserFlashTimer > 0) {
      const flashAlpha = Math.min(1, this.chaserFlashTimer / 0.12);
      const fx = drawW * 0.05;
      const fy = -drawH * 0.72;
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      const grad = ctx.createRadialGradient(fx, fy, 2, fx, fy, 36);
      grad.addColorStop(0, 'rgba(255, 255, 230, 0.98)');
      grad.addColorStop(0.4, 'rgba(255, 224, 102, 0.65)');
      grad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Comic question speech bubble popping above the chasing reporters
    if (this.chaserShoutTimer < 0 && this.chaserShoutTimer > -2.05) {
      const label = this.chaserQuestions[this.chaserShoutIdx] || 'सर, क्यों भाग रहे हैं?!';
      const pop = Math.min(1, (-this.chaserShoutTimer) / 0.15);
      const fade = Math.min(1, (2.05 + this.chaserShoutTimer) / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(pop, fade);
      const bubbleX = Math.max(-w * 0.34, Math.min(w * 0.34, drawW * this.chaserShoutOffset));
      ctx.translate(bubbleX, -drawH - 10);
      ctx.scale(0.85 + pop * 0.15, 0.85 + pop * 0.15);

      ctx.font = 'bold 13px Fredoka, sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 20;
      const ph = 26;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph, pw, ph, 11);
      ctx.fill();
      ctx.stroke();

      // Speech bubble tail pointing down to the reporter
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, 0);
      ctx.stroke();

      ctx.fillStyle = '#12172b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -ph / 2);
      ctx.restore();
    }

    ctx.restore();
  }

  drawPlayer(ctx) {
    const { x, y } = this.project(this.lanePos, 0);
    const jumpPx = this.jumpY * (this.h * 0.34);
    const isSliding = this.slideTimer > 0;

    // Ground shadow
    const shadowScale = Math.max(0.45, 1 - this.jumpY * 0.6);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 48 * shadowScale, 15 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sprite dimensions / 3D Namo rendering
    const use3d = this.character.id === 'namo' && window.Namo3D && window.Namo3D.ready && this.canvas3d;
    const tilt = (this.targetLane - this.lanePos) * 0.22 + (isSliding ? -0.25 : 0);

    if (use3d) {
      window.Namo3D.updateGame(this.canvas3d, this.lastDt, {
        w: this.w,
        h: this.h,
        x,
        y,
        jumpPx,
        tilt,
        isSliding,
        speed: this.speed,
        paused: this.paused
      });
      ctx.drawImage(this.canvas3d, 0, 0, this.w, this.h);

      if (this.shield) {
        ctx.save();
        ctx.translate(x, y - jumpPx);
        ctx.strokeStyle = '#6be5ff';
        ctx.fillStyle = 'rgba(107, 229, 255, 0.16)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, -this.h * 0.13, this.h * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    const sprite = window.AssetStore.sprites[this.character.id];
    const baseH = Math.min(200, this.h * 0.27);
    const drawH = isSliding ? baseH * 0.56 : baseH;
    const drawW = sprite ? drawH * (sprite.width / sprite.height) * (isSliding ? 1.28 : 1) : 110;
    const bob = this.jumpY > 0 || isSliding ? 0 : Math.abs(Math.sin(this.runPhase)) * 10;

    ctx.save();
    ctx.translate(x, y - jumpPx - bob);
    ctx.rotate(tilt);

    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    if (sprite && sprite.canvas) {
      ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);
    } else {
      ctx.fillStyle = this.character.color;
      ctx.fillRect(-40, -drawH, 80, drawH);
    }

    // Active VIP Shield bubble
    if (this.shield) {
      ctx.strokeStyle = '#6be5ff';
      ctx.fillStyle = 'rgba(107, 229, 255, 0.16)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.5, drawH * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  drawChasingReporters(ctx) {
    const sprite = window.AssetStore && window.AssetStore.sprites && window.AssetStore.sprites.reportersCrowd;
    if (!sprite || !sprite.canvas) return;

    const w = this.w;
    const h = this.h;
    const sprintBounce = Math.abs(Math.sin(this.runPhase * 1.18)) * 9;
    const swayX = Math.sin(this.runPhase * 0.59) * 6;
    const tilt = Math.sin(this.runPhase * 0.59) * 0.032;
    const pulse = 1 + Math.sin(this.runPhase * 1.18) * 0.025;

    const laneSpread = Math.min(115, w * 0.14);
    const cx = w * 0.5 + this.chaserX * laneSpread + swayX;

    // Position near bottom edge behind the runner; surges upward when player stumbles
    const baseDrawH = Math.min(155, Math.max(90, h * 0.19));
    let drawH = baseDrawH * pulse * (1 + Math.max(0, this.chaserProximity) * 0.12);
    const aspect = sprite.width / (sprite.height || 1);
    let drawW = drawH * aspect;
    if (drawW > w * 0.86) {
      drawW = w * 0.86;
      drawH = drawW / aspect;
    }

    // Bottom anchor rises into frame as proximity increases
    const anchorY = h + 28 - this.chaserProximity * 34 - sprintBounce;

    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.rotate(tilt);

    // Ground shadow under the chasing pack
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, -8, drawW * 0.44, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw the reporters crowd sprite
    ctx.drawImage(sprite.canvas, -drawW / 2, -drawH, drawW, drawH);

    // Periodic camera flash star-burst from the cameraman in the center
    if (this.chaserFlashTimer > 0) {
      const flashAlpha = Math.min(1, this.chaserFlashTimer / 0.12);
      const fx = drawW * 0.05;
      const fy = -drawH * 0.72;
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      const grad = ctx.createRadialGradient(fx, fy, 2, fx, fy, 36);
      grad.addColorStop(0, 'rgba(255, 255, 230, 0.98)');
      grad.addColorStop(0.4, 'rgba(255, 224, 102, 0.65)');
      grad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Comic question speech bubble popping above the chasing reporters
    if (this.chaserShoutTimer < 0 && this.chaserShoutTimer > -2.05) {
      const label = this.chaserQuestions[this.chaserShoutIdx] || 'सर, क्यों भाग रहे हैं?!';
      const pop = Math.min(1, (-this.chaserShoutTimer) / 0.15);
      const fade = Math.min(1, (2.05 + this.chaserShoutTimer) / 0.25);
      ctx.save();
      ctx.globalAlpha = Math.min(pop, fade);
      const bubbleX = Math.max(-w * 0.34, Math.min(w * 0.34, drawW * this.chaserShoutOffset));
      ctx.translate(bubbleX, -drawH - 10);
      ctx.scale(0.85 + pop * 0.15, 0.85 + pop * 0.15);

      ctx.font = 'bold 13px Fredoka, sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 20;
      const ph = 26;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#12172b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph, pw, ph, 11);
      ctx.fill();
      ctx.stroke();

      // Speech bubble tail pointing down to the reporter
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(6, 0);
      ctx.stroke();

      ctx.fillStyle = '#12172b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, -ph / 2);
      ctx.restore();
    }

    ctx.restore();
  }
}

window.BhagamGame = BhagamGame;
