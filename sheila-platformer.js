(() => {
  const canvas = document.getElementById("sheila-game");
  const ctx = canvas.getContext("2d");
  let W = canvas.width;
  const H = canvas.height;
  const WORLD = { w: 6600, h: 720 };
  const SAVE_KEY = "sheila-platformer-best-v1";
  const CELL = { w: 192, h: 208 };
  const DEATH_FLOOR_Y = 638;

  const STEP = 1 / 60;
  const stage = document.querySelector(".stage-wrap");
  const els = {
    retry: document.getElementById("retry-btn"),
    pause: document.getElementById("pause-btn"),
    sound: document.getElementById("sound-btn"),
    full: document.getElementById("full-btn"),
    menu: document.getElementById("sheila-menu"),
    title: document.getElementById("menu-title"),
    copy: document.getElementById("menu-copy"),
    start: document.getElementById("start-btn"),
    left: document.getElementById("touch-left"),
    right: document.getElementById("touch-right"),
    jump: document.getElementById("touch-jump"),
    scratch: document.getElementById("touch-scratch")
  };

  const assets = {
    sheila: loadImage(assetUrl("sheila", "assets/sheila/sheila-spritesheet.webp")),
    room: loadImage(assetUrl("room", "assets/sheila/generated/living-room-background.png")),
    props: loadImage(assetUrl("props", "assets/sheila/generated/props-sheet.png"))
  };

  // Tight atlas bounds and the walkable depth of each perspective view.
  const propCuts = {
    sofa: [47, 63, 552, 263],
    blanket: [624, 140, 379, 153],
    table: [1032, 164, 434, 145],
    console: [65, 500, 510, 161],
    cabinet: [633, 335, 271, 344],
    box: [990, 486, 161, 176],
    catTree: [1232, 385, 205, 313],
    treat: [61, 782, 106, 115],
    yarn: [233, 762, 171, 136],
    roomba: [448, 767, 189, 132],
    mouse: [690, 785, 183, 100],
    pillow: [907, 775, 218, 127],
    rug: [1145, 767, 350, 148]
  };
  const contact = { sofa: 0.61, table: 0.25, blanket: 0.14, console: 0.13,
    cabinet: 0.05, pillow: 0.13, rug: 0.35 };

  // Last opaque row in each animation frame.
  const feet = [
    [202,202,202,202,202,202], [179,182,176,181,187,169,189,188],
    [173,174,172,170,174,175,175,170], [], [171,202,202,188,195],
    [202,202,199,185,158,179,202,202], [202,202,202,202,202,202],
    [], [202,202,202,190,202,202]
  ];

  const rows = {
    idle: { row: 0, frames: 6, speed: 0.16 },
    runRight: { row: 1, frames: 8, speed: 0.095 },
    runLeft: { row: 2, frames: 8, speed: 0.095 },
    wave: { row: 3, frames: 4, speed: 0.13 },
    jump: { row: 4, frames: 5, speed: 0.12 },
    failed: { row: 5, frames: 8, speed: 0.16 },
    waiting: { row: 6, frames: 6, speed: 0.18 },
    scratch: { row: 8, frames: 6, speed: 0.07 }
  };

  const input = {
    left: false,
    right: false,
    jump: false,
    scratch: false,
    jumpPressed: false,
    scratchPressed: false
  };

  const audio = {
    ctx: null,
    muted: false,
    ensure() {
      if (this.muted) return;
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!this.ctx) this.ctx = new Audio();
      if (this.ctx.state === "suspended") this.ctx.resume();
    },
    blip(type) {
      if (this.muted) return;
      this.ensure();
      if (!this.ctx) return;
      const params = {
        jump: [260, 620, 0.1, "triangle", 0.035],
        treat: [720, 1120, 0.1, "sine", 0.028],
        yarn: [420, 980, 0.22, "triangle", 0.04],
        stomp: [240, 120, 0.12, "square", 0.035],
        hurt: [140, 70, 0.18, "sawtooth", 0.05],
        box: [380, 780, 0.12, "square", 0.03],
        goal: [360, 1180, 0.34, "triangle", 0.045],
        scratch: [520, 240, 0.08, "sawtooth", 0.025]
      }[type] || [300, 520, 0.08, "sine", 0.025];
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = params[3];
      osc.frequency.setValueAtTime(params[0], now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, params[1]), now + params[2]);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(params[4], now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + params[2]);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + params[2] + 0.02);
    }
  };

  const level = makeLevel();
  let state = createState("menu");

  function loadImage(src) {
    const img = new Image();
    img.src = src;
    return img;
  }

  function assetUrl(key, fallback) {
    return window.SHEILA_EMBEDDED_ASSETS?.[key] || fallback;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function makeLevel() {
    const platforms = [
      { x: 70, y: 500, w: 520, h: 58, kind: "sofa" },
      { x: 650, y: 458, w: 320, h: 44, kind: "table" },
      { x: 1100, y: 420, w: 260, h: 42, kind: "blanket" },
      { x: 1510, y: 374, w: 290, h: 42, kind: "console" },
      { x: 1980, y: 330, w: 300, h: 42, kind: "cabinet" },
      { x: 2440, y: 420, w: 200, h: 42, kind: "pillow" },
      { x: 2810, y: 360, w: 260, h: 42, kind: "table" },
      { x: 3280, y: 452, w: 320, h: 42, kind: "rug" },
      { x: 3760, y: 360, w: 220, h: 40, kind: "blanket" },
      { x: 4150, y: 470, w: 210, h: 42, kind: "pillow" },
      { x: 4500, y: 408, w: 300, h: 42, kind: "table" },
      { x: 4880, y: 338, w: 250, h: 40, kind: "blanket" },
      { x: 5240, y: 450, w: 310, h: 42, kind: "console" },
      { x: 5620, y: 382, w: 240, h: 42, kind: "pillow" },
      { x: 5960, y: 330, w: 300, h: 42, kind: "cabinet" },
      { x: 6280, y: 470, w: 190, h: 42, kind: "pillow" }
    ];

    const boxes = [
      [738, 284], [1170, 246, "yarn"], [2050, 156], [2870, 186],
      [4570, 234], [5310, 276, "yarn"], [6040, 156]
    ].map(([x, y, contains = "treat"], i) => ({ id: i + 1, x, y, w: 58, h: 58, hit: false, contains }));

    const treats = [
      [210, 455], [320, 455], [720, 410], [820, 410], [1180, 375], [1290, 375],
      [1610, 326], [1710, 326], [2220, 286], [2160, 286], [2490, 376], [2880, 316],
      [2980, 316], [3370, 408], [3480, 408], [3820, 316], [4240, 426], [4560, 364],
      [4680, 364], [4960, 294], [5050, 294], [5500, 406], [5440, 406], [5680, 338],
      [5790, 338], [6040, 286], [6150, 286], [6350, 426]
    ].map((p, i) => ({ id: i + 1, x: p[0], y: p[1], r: 15, collected: false }));

    const yarns = [
      { id: 1, x: 2070, y: 286, r: 22, collected: false },
      { id: 2, x: 3910, y: 312, r: 22, collected: false },
      { id: 3, x: 5380, y: 406, r: 22, collected: false }
    ];

    const enemies = [
      { id: 1, type: "mouse", x: 1180, y: 386, w: 48, h: 34, vx: 48, min: 1110, max: 1350, hp: 1, alive: true },
      { id: 2, type: "roomba", x: 1670, y: 338, w: 72, h: 36, vx: -46, min: 1520, max: 1780, hp: 2, alive: true },
      { id: 3, type: "mouse", x: 2890, y: 326, w: 48, h: 34, vx: 50, min: 2820, max: 3070, hp: 1, alive: true },
      { id: 4, type: "roomba", x: 4650, y: 372, w: 72, h: 36, vx: -44, min: 4510, max: 4790, hp: 2, alive: true },
      { id: 5, type: "mouse", x: 5290, y: 416, w: 48, h: 34, vx: 48, min: 5250, max: 5550, hp: 1, alive: true },
      { id: 6, type: "roomba", x: 6030, y: 294, w: 72, h: 36, vx: -44, min: 5980, max: 6260, hp: 2, alive: true },
      { id: 7, type: "mouse", x: 5650, y: 348, w: 48, h: 34, vx: 46, min: 5628, max: 5848, hp: 1, alive: true }
    ];

    const moving = [
      { baseX: 3610, y: 402, w: 132, kind: "pillow", phase: 0, amp: 48, speed: 1.1 },
      { baseX: 5480, y: 308, w: 140, kind: "pillow", phase: 1.7, amp: 74, speed: 1 }
    ];

    return { platforms, boxes, treats, yarns, enemies, moving, goal: { x: 6440, y: 410, w: 150, h: 228 } };
  }

  function createState(mode) {
    const best = readBest();
    return {
      mode,
      elapsed: 0,
      score: 0,
      treatCount: 0,
      bestScore: best.bestScore,
      bestTime: best.bestTime,
      camera: { x: 0, y: 128 },
      checkpoint: null,
      moving: level.moving.map(m => ({ ...m, x: m.baseX + Math.sin(m.phase) * m.amp })),
      message: "",
      messageTimer: 0,
      player: {
        x: 126,
        y: 442,
        w: 42,
        h: 58,
        vx: 0,
        vy: 0,
        facing: 1,
        onGround: true,
        support: level.platforms[0],
        jumpBuffer: 0,
        jumpsUsed: 0,
        maxJumps: 2,
        health: 3,
        invuln: 0,
        scratchTimer: 0,
        scratchCooldown: 0,
        yarnTimer: 0,
        extraHit: false,
        animTime: 0
      },
      boxes: level.boxes.map((b) => ({ ...b })),
      treats: level.treats.map((t) => ({ ...t })),
      yarns: level.yarns.map((y) => ({ ...y })),
      enemies: level.enemies.map((e) => ({ ...e, stun: 0 })),
      particles: []
    };
  }

  function readBest() {
    try {
      return Object.assign({ bestScore: 0, bestTime: null }, JSON.parse(localStorage.getItem(SAVE_KEY) || "{}"));
    } catch {
      return { bestScore: 0, bestTime: null };
    }
  }

  function saveBest() {
    const bestTime = state.bestTime == null ? state.elapsed : Math.min(state.bestTime, state.elapsed);
    const bestScore = Math.max(state.bestScore, state.score);
    state.bestScore = bestScore;
    state.bestTime = bestTime;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ bestScore, bestTime }));
    } catch {
      addMessage("Rekor bu tarayıcıda kaydedilemedi");
    }
  }

  function clock(seconds) {
    return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  }

  function clearInput() {
    for (const key of Object.keys(input)) input[key] = false;
    state.player.jumpBuffer = 0;
  }

  function showOverlay(title, copy, label) {
    clearInput();
    els.title.textContent = title;
    els.copy.textContent = copy;
    els.start.textContent = label;
    els.retry.hidden = state.mode !== "lost" || !state.checkpoint;
    els.menu.classList.remove("hidden");
  }

  function hideOverlay() {
    els.menu.classList.add("hidden");
    canvas.focus({ preventScroll: true });
  }

  function startGame(fromCheckpoint = false) {
    const checkpoint = fromCheckpoint && state.checkpoint;
    const elapsed = state.elapsed;
    state = createState("playing");
    if (checkpoint) {
      Object.assign(state, structuredClone(checkpoint), { checkpoint, elapsed });
      const rug = level.platforms.find(p => p.kind === "rug");
      Object.assign(state.player, { x: rug.x + 80, y: rug.y - state.player.h, support: rug });
      state.camera.x = state.player.x - W * 0.4;
    }
    clearInput();
    hideOverlay();
    render();
    audio.ensure();
  }

  function completeLevel() {
    state.mode = "win";
    state.score += Math.max(0, Math.round(5000 - state.elapsed * 25));
    saveBest();
    audio.blip("goal");
    showOverlay("Başardın!", `${state.score} puan · ${clock(state.elapsed)}  |  Rekor ${state.bestScore} · ${clock(state.bestTime)}`, "Tekrar oyna");
  }

  function failLevel() {
    state.mode = "lost";
    showOverlay("Tur bitti", `${state.score} puan · ${state.treatCount} ödül · ${clock(state.elapsed)}`,
      state.checkpoint ? "Halıdan devam et" : "Tekrar dene");
  }

  function addMessage(text) {
    state.message = text;
    state.messageTimer = 1.8;
  }

  function update(dt) {
    if (state.mode !== "playing") return;
    state.elapsed += dt;
    state.messageTimer = Math.max(0, state.messageTimer - dt);
    for (const m of state.moving) {
      const oldX = m.x;
      m.phase += dt * m.speed;
      m.x = m.baseX + Math.sin(m.phase) * m.amp;
      if (state.player.support === m) state.player.x += m.x - oldX;
    }
    updatePlayer(dt);
    const p = state.player;
    if (p.y + p.h >= DEATH_FLOOR_Y) {
      p.health = 0;
      audio.blip("hurt");
      failLevel();
    } else {
      collectItems();
      updateEnemies(dt);
      if (state.mode === "playing" && rectsOverlap(p, level.goal)) completeLevel();
      if (!state.checkpoint && p.support?.kind === "rug") {
        const { score, treatCount, boxes, treats, yarns, enemies, moving } = state;
        state.checkpoint = structuredClone({ score, treatCount, boxes, treats, yarns, enemies, moving });
        addMessage("Kontrol noktası");
      }
    }
    updateParticles(dt);
    updateCamera();
    input.jumpPressed = false;
    input.scratchPressed = false;
  }

  function updatePlayer(dt) {
    const p = state.player;
    const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const accel = p.onGround ? 2300 : 1500;
    const maxSpeed = p.yarnTimer > 0 ? 335 : 285;
    p.vx += move * accel * dt;
    if (move) p.facing = move;
    if (!move) p.vx *= Math.exp(-(p.onGround ? 16 : 3) * dt);
    if (Math.abs(p.vx) < 1) p.vx = 0;
    p.vx = clamp(p.vx, -maxSpeed, maxSpeed);

    p.jumpBuffer = input.jumpPressed ? 0.1 : Math.max(0, p.jumpBuffer - dt);
    if (p.jumpBuffer > 0 && p.jumpsUsed < p.maxJumps) {
      p.jumpBuffer = 0;
      p.vy = -690;
      p.onGround = false;
      p.jumpsUsed += 1;
      if (p.jumpsUsed === 2) burst(p.x + p.w / 2, p.y + p.h, "#fff7cf", 5);
      audio.blip("jump");
    }

    if (input.scratchPressed && p.scratchCooldown <= 0) {
      p.scratchTimer = 0.18;
      p.scratchCooldown = p.yarnTimer > 0 ? 0.18 : 0.42;
      audio.blip("scratch");
    }

    p.scratchTimer = Math.max(0, p.scratchTimer - dt);
    p.scratchCooldown = Math.max(0, p.scratchCooldown - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.yarnTimer = Math.max(0, p.yarnTimer - dt);
    p.animTime += dt;

    p.vy += 1900 * dt;
    p.vy = Math.min(980, p.vy);

    // Furniture supports feet from above. Only boxes block the sides and head.
    p.x = clamp(p.x + p.vx * dt, 0, WORLD.w - p.w);
    for (const box of state.boxes) {
      if (!rectsOverlap(p, box)) continue;
      p.x = p.vx > 0 ? box.x - p.w : box.x + box.w;
      p.vx = 0;
    }

    const oldBottom = p.y + p.h;
    p.y += p.vy * dt;
    p.onGround = false;
    p.support = null;
    if (p.vy < 0) {
      for (const box of state.boxes) {
        if (!rectsOverlap(p, box)) continue;
        p.y = box.y + box.h;
        p.vy = 80;
        hitBox(box);
      }
      return;
    }
    for (const s of [...level.platforms, ...state.moving, ...state.boxes]) {
      if (oldBottom > s.y || p.y + p.h < s.y) continue;
      const inset = s.kind ? 12 : 0;
      if (p.x + p.w - inset <= s.x || p.x + inset >= s.x + s.w) continue;
      p.y = s.y - p.h;
      p.vy = 0;
      p.onGround = true;
      p.support = s;
      p.jumpsUsed = 0;
    }
  }

  function hitBox(box) {
    if (box.hit) return;
    box.hit = true;
    state.score += 120;
    audio.blip("box");
    if (box.contains === "yarn") {
      state.yarns.push({ id: 100 + box.id, x: box.x + box.w / 2, y: box.y - 34, r: 22, collected: false });
    } else {
      state.treats.push({ id: 100 + box.id, x: box.x + box.w / 2, y: box.y - 28, r: 15, collected: false });
    }
    burst(box.x + box.w / 2, box.y, "#eeb64a", 8);
  }

  function collectItems() {
    const p = state.player;
    for (const t of state.treats) {
      if (t.collected) continue;
      if (Math.hypot(p.x + p.w / 2 - t.x, p.y + p.h / 2 - t.y) < 44) {
        t.collected = true;
        state.score += 100;
        state.treatCount += 1;
        audio.blip("treat");
        burst(t.x, t.y, "#f2c466", 6);
      }
    }
    for (const y of state.yarns) {
      if (y.collected) continue;
      if (Math.hypot(p.x + p.w / 2 - y.x, p.y + p.h / 2 - y.y) < 50) {
        y.collected = true;
        p.yarnTimer = 8;
        p.extraHit = true;
        state.score += 350;
        audio.blip("yarn");
        addMessage("Güçlü pati + kalkan");
        burst(y.x, y.y, "#d54a3f", 12);
      }
    }
  }

  function updateEnemies(dt) {
    for (const e of state.enemies) {
      if (!e.alive) continue;
      e.stun = Math.max(0, e.stun - dt);
      if (e.stun > 0) continue;
      e.x += e.vx * dt;
      if (e.x < e.min || e.x + e.w > e.max) {
        e.vx *= -1;
        e.x = clamp(e.x, e.min, e.max - e.w);
      }

      const p = state.player;
      const overlap = rectsOverlap(p, e);
      if (overlap && p.vy > 0 && p.y + p.h - p.vy * dt <= e.y + 3) {
        defeatEnemy(e);
        p.y = e.y - p.h;
        p.vy = -430;
        p.jumpsUsed = 1;
      } else if (p.scratchTimer > 0 && rectsOverlap(scratchRect(), e)) {
        e.hp -= p.yarnTimer > 0 ? 2 : 1;
        if (e.hp <= 0) defeatEnemy(e);
        else {
          e.stun = 0.68;
          e.vx = p.facing * Math.abs(e.vx);
          burst(e.x + e.w / 2, e.y, "#73d0e3", 5);
        }
      } else if (overlap) {
        damagePlayer(1, e.x < p.x ? 1 : -1);
        if (state.mode === "lost") return;
      }
    }
  }

  function scratchRect() {
    const p = state.player;
    return {
      x: p.facing > 0 ? p.x + p.w - 4 : p.x - 34,
      y: p.y + 14,
      w: 38,
      h: 30
    };
  }

  function defeatEnemy(enemy) {
    if (!enemy.alive) return;
    enemy.alive = false;
    state.score += enemy.type === "roomba" ? 320 : 180;
    audio.blip("stomp");
    burst(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, enemy.type === "roomba" ? "#73d0e3" : "#c98677", 12);
  }

  function damagePlayer(amount, knockDir) {
    const p = state.player;
    if (p.invuln > 0 || state.mode !== "playing") return;
    if (p.extraHit) {
      p.extraHit = false;
      p.yarnTimer = Math.max(0, p.yarnTimer - 3);
      addMessage("Kalkan kullanıldı");
    } else {
      p.health -= amount;
      addMessage("Dikkat!");
    }
    audio.blip("hurt");
    p.invuln = 1.2;
    p.vx = knockDir * 310;
    p.onGround = false;
    p.support = null;
    p.vy = -330;
    burst(p.x + p.w / 2, p.y + 24, "#f4e3c5", 10);
    if (p.health <= 0) failLevel();
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
      state.particles.push({
        x,
        y,
        vx: Math.cos(i * 2.399) * (70 + (i % 4) * 24),
        vy: Math.sin(i * 2.399) * (70 + (i % 5) * 18) - 40,
        life: 0.45 + (i % 4) * 0.08,
        color
      });
    }
  }

  function updateParticles(dt) {
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 520 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }

  function updateCamera() {
    const p = state.player;
    state.camera.x += (p.x + p.w / 2 - state.camera.x - W * 0.42) * 0.09;
    const targetY = p.y + p.h - H * 0.62;
    state.camera.y += (targetY - state.camera.y) * 0.055;
    state.camera.x = clamp(state.camera.x, 0, WORLD.w - W);
    // Keep both high double jumps and fast falls within the viewport.
    state.camera.y = clamp(state.camera.y, p.y + p.h - H + 50, Math.min(p.y - 120, 145));
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    renderBackground();
    ctx.save();
    ctx.translate(-Math.round(state.camera.x), -Math.round(state.camera.y));
    renderLevel();
    renderEntities();
    ctx.restore();
    renderHud();
  }

  function renderBackground() {
    ctx.fillStyle = "#211d18";
    ctx.fillRect(0, 0, W, H);
    const img = assets.room;
    if (img.complete && img.naturalWidth) {
      const drawH = H * 1.14;
      const drawW = img.width * drawH / img.height;
      const x = -(drawW - W) * state.camera.x / (WORLD.w - W);
      ctx.drawImage(img, x, H - drawH, drawW, drawH);
      ctx.fillStyle = "rgba(22, 18, 15, 0.08)";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function renderLevel() {
    for (const p of [...level.platforms, ...state.moving]) {
      if (p.x + p.w < state.camera.x || p.x > state.camera.x + W) continue;
      const cut = propCuts[p.kind];
      const h = Math.min(p.w * cut[3] / cut[2], DEATH_FLOOR_Y - p.y + 12);
      drawProp(p.kind, p.x, p.y - h * contact[p.kind], p.w, h);
    }
    for (const box of state.boxes) {
      if (box.x + box.w < state.camera.x || box.x > state.camera.x + W) continue;
      if (box.hit) ctx.filter = "grayscale(1) brightness(0.68)";
      drawProp("box", box.x, box.y, box.w, box.h);
      ctx.filter = "none";
    }
    const goal = level.goal;
    drawProp("catTree", goal.x, goal.y, goal.w, goal.h);
  }

  function drawProp(name, x, y, w, h, alpha = 1) {
    const img = assets.props;
    const cut = propCuts[name];
    if (img.complete && img.naturalWidth && cut) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, cut[0], cut[1], cut[2], cut[3], x, y, w, h);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.fillStyle = "#9f7b4f";
    ctx.fillRect(x, y, w, h);
  }

  function renderEntities() {
    for (const t of state.treats) {
      if (!t.collected) drawProp("treat", t.x - 16, t.y - 16, 32, 32, 1);
    }
    for (const y of state.yarns) {
      if (!y.collected) drawProp("yarn", y.x - 24, y.y - 20, 48, 40, 1);
    }
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const prop = e.type === "roomba" ? "roomba" : "mouse";
      ctx.save();
      ctx.translate(e.x + e.w / 2, e.y + e.h + 1);
      if (e.vx > 0) ctx.scale(-1, 1);
      drawProp(prop, -e.w / 2 - 4, -e.h - 3, e.w + 8, e.h + 3, e.stun > 0 ? 0.45 : 1);
      ctx.restore();
    }
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life * 2.4, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
      ctx.globalAlpha = 1;
    }
    drawSheila();
  }

  function drawSheila() {
    const p = state.player;
    const sprite = chooseSprite();
    const img = assets.sheila;
    const flicker = p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0;
    if (flicker) ctx.globalAlpha = 0.55;
    const drawW = 76;
    const drawH = 78;
    const dx = p.x + p.w / 2 - drawW / 2;
    const dy = p.y + p.h + 2 - drawH * (feet[sprite.row][sprite.frame] + 1) / CELL.h;
    if (p.onGround) {
      ctx.fillStyle = "rgba(38, 20, 19, 0.35)";
      ctx.beginPath();
      ctx.ellipse(p.x + p.w / 2, p.y + p.h, 25, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (img.complete && img.naturalWidth) {
      ctx.save();
      if (p.facing < 0 && sprite.row !== rows.runLeft.row) {
        ctx.translate(2 * p.x + p.w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(img, sprite.frame * CELL.w, sprite.row * CELL.h, CELL.w, CELL.h, dx, dy, drawW, drawH);
      ctx.restore();
    } else {
      ctx.fillStyle = "#6f675d";
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
    ctx.globalAlpha = 1;
    if (p.scratchTimer > 0) {
      const hit = scratchRect();
      ctx.strokeStyle = "#f4e3c5";
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        const yy = hit.y + 7 + i * 8;
        ctx.beginPath();
        ctx.moveTo(hit.x + (p.facing > 0 ? 4 : hit.w - 4), yy);
        ctx.lineTo(hit.x + (p.facing > 0 ? hit.w - 5 : 5), yy - 4);
        ctx.stroke();
      }
    }
  }

  function chooseSprite() {
    const p = state.player;
    let key = "idle";
    if (state.mode === "lost") key = "failed";
    else if (p.scratchTimer > 0) key = "scratch";
    else if (!p.onGround) key = "jump";
    else if (Math.abs(p.vx) > 25) key = p.facing < 0 ? "runLeft" : "runRight";
    else if (p.yarnTimer > 0) key = "waiting";
    const def = rows[key];
    return { row: def.row, frame: Math.floor(p.animTime / def.speed) % def.frames };
  }

  function renderHud() {
    if (state.mode !== "playing") return;
    const p = state.player;
    ctx.save();
    ctx.fillStyle = "rgba(26, 21, 21, 0.88)";
    ctx.beginPath();
    ctx.roundRect(12, 12, 336, 50, 9);
    ctx.fill();
    ctx.fillStyle = "#fff4de";
    ctx.font = "bold 21px system-ui";
    drawProp("treat", 109, 21, 25, 27);
    ctx.fillText(state.treatCount, 140, 43);
    ctx.fillText(state.score, 187, 43, 77);
    ctx.fillText(clock(state.elapsed), 271, 43, 71);
    ctx.fillStyle = "#eeb64a";
    ctx.fillRect(24, 55, 309 * clamp(p.x / level.goal.x, 0, 1), 3);
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < state.player.health ? "#e85f68" : "rgba(255, 255, 255, 0.25)";
      ctx.beginPath();
      const x = 32 + i * 28;
      const y = 36;
      ctx.moveTo(x, y + 8);
      ctx.bezierCurveTo(x - 15, y - 5, x - 5, y - 16, x, y - 7);
      ctx.bezierCurveTo(x + 5, y - 16, x + 15, y - 5, x, y + 8);
      ctx.fill();
    }
    if (p.scratchCooldown > 0) {
      ctx.fillStyle = "#8ae0d6";
      ctx.fillRect(24, 49, 72 * clamp(p.scratchCooldown / 0.42, 0, 1), 3);
    }
    if (p.yarnTimer > 0 || p.extraHit || state.messageTimer > 0) {
      const info = state.messageTimer > 0 ? state.message :
        [p.yarnTimer > 0 ? "Güçlü pati " + Math.ceil(p.yarnTimer) + " sn" : "", p.extraHit ? "Kalkan" : ""].filter(Boolean).join(" · ");
      ctx.font = "bold 18px system-ui";
      ctx.fillStyle = "#231c19eb";
      ctx.fillRect(14, 68, ctx.measureText(info).width + 24, 32);
      ctx.fillStyle = "#ffdf95";
      ctx.fillText(info, 26, 90);
    }
    ctx.restore();
  }

  function renderGameToText() {
    const p = state.player;
    const cam = state.camera;
    const visible = (e) => e.x + (e.w || 0) > cam.x - 80 && e.x < cam.x + W + 80 && e.y + (e.h || 0) > cam.y - 80 && e.y < cam.y + H + 80;
    return JSON.stringify({
      coordinateSystem: "world origin top-left, x right, y down",
      mode: state.mode,
      player: {
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        health: p.health,
        support: p.support?.kind ?? (p.support ? "box" : null),
        invulnerable: p.invuln > 0,
        scratching: p.scratchTimer > 0,
        onGround: p.onGround,
        jumpsUsed: p.jumpsUsed,
        maxJumps: p.maxJumps,
        facing: p.facing,
        yarnSeconds: Number(p.yarnTimer.toFixed(1)),
        extraHit: p.extraHit,
        scratchCooldown: Number(p.scratchCooldown.toFixed(2))
      },
      camera: { x: Math.round(cam.x), y: Math.round(cam.y), w: W, h: H },
      score: state.score,
      treats: state.treatCount,
      elapsed: Number(state.elapsed.toFixed(2)),
      visibleEnemies: state.enemies.filter((e) => e.alive && visible(e)).map((e) => ({ id: e.id, type: e.type, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp })),
      visibleTreats: state.treats.filter((t) => !t.collected && visible({ x: t.x, y: t.y, w: 1, h: 1 })).map((t) => ({ id: t.id, x: Math.round(t.x), y: Math.round(t.y) })),
      visibleYarn: state.yarns.filter((y) => !y.collected && visible({ x: y.x, y: y.y, w: 1, h: 1 })).map((y) => ({ id: y.id, x: Math.round(y.x), y: Math.round(y.y) })),
      platforms: [...level.platforms, ...state.moving].filter(visible).map(({kind,x,y,w}) => ({kind,x:Math.round(x),y,w})),
      boxes: state.boxes.map(({id,x,y,hit}) => ({id,x,y,hit})),
      checkpoint: Boolean(state.checkpoint),
      goal: { x: level.goal.x, reached: state.mode === "win" },
      bestScore: state.bestScore,
      bestTime: state.bestTime
    });
  }

  function setKey(code, value) {
    const map = {
      ArrowLeft: "left",
      KeyA: "left",
      ArrowRight: "right",
      KeyD: "right",
      ArrowUp: "jump",
      KeyW: "jump",
      Space: "jump",
      KeyB: "scratch",
      KeyJ: "scratch",
      KeyK: "scratch"
    };
    const key = map[code];
    if (!key) return false;
    if (value && !input[key]) {
      if (key === "jump") input.jumpPressed = true;
      if (key === "scratch") input.scratchPressed = true;
    }
    input[key] = value;
    return true;
  }

  function togglePause() {
    if (state.mode === "playing") {
      state.mode = "paused";
      showOverlay("Duraklatıldı", `${state.score} puan · ${clock(state.elapsed)}`, "Devam et");
    } else if (state.mode === "paused") {
      state.mode = "playing";
      hideOverlay();
    }
    render();
  }

  function primaryAction() {
    if (els.start.disabled) return;
    if (state.mode === "paused") togglePause();
    else if (state.mode !== "playing") startGame(state.mode === "lost");
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      addMessage("Tam ekran kullanılamıyor");
    }
  }

  window.addEventListener("keydown", event => {
    const code = event.code;
    if (els.start.disabled) return;
    if (event.repeat) {
      if (["Space", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
      return;
    }
    if (event.target.tagName === "BUTTON" && ["Space", "Enter"].includes(code)) return;
    if (code === "KeyF") toggleFullscreen();
    if (code === "KeyP" || (code === "Escape" && !document.fullscreenElement)) togglePause();
    if (code === "KeyR" && ["lost", "win"].includes(state.mode)) startGame();
    if (state.mode !== "playing") {
      if (code === "Enter" || code === "Space") {
        event.preventDefault();
        primaryAction();
      }
      return;
    }
    if (setKey(code, true)) event.preventDefault();
  });

  window.addEventListener("keyup", event => {
    if (setKey(event.code, false)) event.preventDefault();
  });
  window.addEventListener("blur", () => {
    if (state.mode === "playing") togglePause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.mode === "playing") togglePause();
  });

  function bindTouch(button, key) {
    const down = (event) => {
      event.preventDefault();
      audio.ensure();
      if (!input[key]) {
        if (key === "jump") input.jumpPressed = true;
        if (key === "scratch") input.scratchPressed = true;
      }
      input[key] = true;
      button.setPointerCapture?.(event.pointerId);
    };
    const up = (event) => {
      event.preventDefault();
      input[key] = false;
      if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    };
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
    button.addEventListener("lostpointercapture", up);
  }

  bindTouch(els.left, "left");
  bindTouch(els.right, "right");
  bindTouch(els.jump, "jump");
  bindTouch(els.scratch, "scratch");
  els.start.addEventListener("click", primaryAction);
  els.retry.addEventListener("click", () => startGame());
  els.pause.addEventListener("click", togglePause);
  els.sound.addEventListener("click", () => {
    audio.muted = !audio.muted;
    els.sound.setAttribute("aria-pressed", String(audio.muted));
    els.sound.title = audio.muted ? "Sesi aç" : "Sesi kapat";
    els.sound.setAttribute("aria-label", els.sound.title);
    canvas.focus();
  });
  document.addEventListener("fullscreenchange", () => {
    els.full.title = document.fullscreenElement ? "Tam ekrandan çık" : "Tam ekran";
    els.full.setAttribute("aria-label", els.full.title);
  });
  els.full.hidden = !document.fullscreenEnabled;
  els.full.addEventListener("click", () => {
    toggleFullscreen();
    canvas.focus();
  });

  let manual = false;
  let accumulator = 0;
  function advance(seconds) {
    accumulator += seconds;
    while (accumulator >= STEP - 1e-9) {
      update(STEP);
      accumulator -= STEP;
    }
    render();
  }

  window.render_game_to_text = renderGameToText;
  window.advanceTime = ms => {
    if (!Number.isFinite(ms) || ms < 0) return;
    manual = true;
    advance(ms / 1000);
  };
  if (new URLSearchParams(window.location.search).has("debug")) {
    window.__sheila_debug_view = (x, y = 120) => {
      hideOverlay();
      state.mode = "paused";
      state.camera.x = clamp(Number(x) || 0, 0, WORLD.w - W);
      state.camera.y = clamp(Number(y) || 120, 80, 190);
      render();
      return renderGameToText();
    };
  }

  function resize() {
    W = matchMedia("(orientation: portrait)").matches ? 600 : 960;
    canvas.width = W;
    state.camera.x = clamp(state.player.x + state.player.w / 2 - W * 0.42, 0, WORLD.w - W);
    render();
  }

  let last = performance.now();
  function loop(now) {
    if (!manual && state.mode === "playing") advance(clamp((now - last) / 1000, 0, 0.1));
    last = now;
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  Promise.all(Object.values(assets).map(img => img.decode())).then(() => {
    resize();
    showOverlay("Sheila", "Yere düşmeden ödülleri topla ve kedi ağacına ulaş.", "Başla");
    els.start.disabled = false;
  }).catch(() => {
    els.copy.textContent = "Görseller yüklenemedi. Sayfayı yenile.";
    els.start.textContent = "Yenile";
    els.start.disabled = false;
    els.start.addEventListener("click", () => location.reload());
  });
  requestAnimationFrame(loop);
})();
