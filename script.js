(() => {
  "use strict";

  const Core = window.PuzzleBlastCore;
  const STORAGE_KEY = "puzzleBlast.v1";
  const STREAK_WINDOW = 12000;
  const ACHIEVEMENTS = [
    { id: "firstLine", icon: "✦", title: "First Spark", text: "Clear your first line." },
    { id: "lineMaster", icon: "≡", title: "Line Master", text: "Clear 100 lines." },
    { id: "comboKing", icon: "×", title: "Combo King", text: "Reach combo ×10." },
    { id: "highScorer", icon: "↑", title: "High Scorer", text: "Reach 1,000 points." },
    { id: "blockMaster", icon: "◆", title: "Block Master", text: "Reach 5,000 points." },
    { id: "unstoppable", icon: "∞", title: "Unstoppable", text: "Reach 10,000 points." }
  ];
  const TUTORIAL = [
    { heading: "Drag a block", copy: "Press and hold any piece, then move it toward the board.", demo: "drag" },
    { heading: "Place it on the grid", copy: "The glowing preview shows exactly where your piece lands.", demo: "place" },
    { heading: "Complete a line", copy: "Fill every cell in a row or column to complete it.", demo: "line" },
    { heading: "Clear and score", copy: "Multiple lines, combos, and streaks award more points.", demo: "clear" },
    { heading: "Keep your flow", copy: "The run ends only when none of your three pieces can fit.", demo: "moves" }
  ];

  const defaultData = () => ({
    version: 1,
    settings: { sound: true, music: true, haptic: true, reducedMotion: false, volume: 70, theme: "system" },
    classic: { bestScore: 0, bestLines: 0, bestCombo: 0 },
    ranked: { currentLevel: 1, highestLevel: 1, bestScore: 0, levelScores: {} },
    daily: {},
    leaderboard: { classic: [], ranked: [], daily: [] },
    achievements: {},
    totalLines: 0,
    tutorialComplete: false,
    modeExplained: { classic: false, ranked: false }
  });

  function loadData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const defaults = defaultData();
      if (!parsed || typeof parsed !== "object") return defaults;
      return {
        ...defaults,
        ...parsed,
        settings: { ...defaults.settings, ...(parsed.settings || {}) },
        classic: { ...defaults.classic, ...(parsed.classic || {}) },
        ranked: { ...defaults.ranked, ...(parsed.ranked || {}), levelScores: { ...(parsed.ranked?.levelScores || {}) } },
        daily: { ...(parsed.daily || {}) },
        leaderboard: { ...defaults.leaderboard, ...(parsed.leaderboard || {}) },
        achievements: { ...(parsed.achievements || {}) },
        modeExplained: { ...defaults.modeExplained, ...(parsed.modeExplained || {}) }
      };
    } catch {
      return defaultData();
    }
  }

  let data = loadData();
  const saveData = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* Storage is optional. */ }
  };
  const formatNumber = (value) => Math.max(0, Math.round(value || 0)).toLocaleString();
  const todayKey = () => new Date().toISOString().slice(0, 10);
  const prefersDark = () => !window.matchMedia || window.matchMedia("(prefers-color-scheme: dark)").matches;

  class SoundEngine {
    constructor() {
      this.context = null;
      this.musicTimer = null;
      this.musicStep = 0;
    }
    ensure() {
      if (!this.context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return false;
        this.context = new AudioContext();
      }
      if (this.context.state === "suspended") this.context.resume().catch(() => {});
      return true;
    }
    tone(frequency, duration = .08, type = "sine", volume = .08, delay = 0) {
      if (!data.settings.sound || !this.ensure()) return;
      const now = this.context.currentTime + delay;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume * data.settings.volume / 100, now + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      oscillator.connect(gain).connect(this.context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + .02);
    }
    play(name, intensity = 1) {
      const patterns = {
        tap: [[420, .045, "sine", .04, 0]],
        open: [[330, .06, "sine", .04, 0], [520, .08, "sine", .045, .04]],
        close: [[480, .05, "sine", .035, 0], [310, .08, "sine", .03, .04]],
        pickup: [[280, .06, "triangle", .035, 0], [440, .07, "sine", .03, .03]],
        place: [[180, .07, "triangle", .055, 0], [360, .1, "sine", .04, .02]],
        invalid: [[130, .12, "sawtooth", .025, 0]],
        clear: [[440, .12, "sine", .06, 0], [660, .14, "triangle", .055, .05]],
        combo: [[520, .1, "triangle", .05, 0], [780, .13, "sine", .06, .04], [1040, .15, "sine", .04, .08]],
        best: [[659, .12, "sine", .05, 0], [831, .14, "sine", .05, .06], [1047, .2, "sine", .055, .12]],
        level: [[392, .1, "triangle", .05, 0], [523, .12, "triangle", .05, .05], [659, .16, "sine", .06, .1], [784, .22, "sine", .05, .16]],
        gameover: [[330, .18, "sine", .04, 0], [262, .25, "triangle", .035, .14]],
        achievement: [[587, .1, "sine", .04, 0], [880, .18, "triangle", .05, .08]]
      };
      (patterns[name] || patterns.tap).forEach(([frequency, duration, type, volume, delay]) => this.tone(frequency, duration, type, volume * intensity, delay));
    }
    startMusic() {
      if (!data.settings.music || this.musicTimer || !this.ensure()) return;
      const notes = [196, 247, 294, 247, 220, 262, 330, 262];
      this.musicTimer = window.setInterval(() => {
        if (document.hidden || game.paused || !data.settings.music) return;
        const frequency = notes[this.musicStep % notes.length];
        this.toneMusic(frequency, .9, .018);
        if (this.musicStep % 2 === 0) this.toneMusic(frequency / 2, 1.5, .012);
        this.musicStep += 1;
      }, 950);
    }
    toneMusic(frequency, duration, volume) {
      if (!this.context || !data.settings.music) return;
      const now = this.context.currentTime;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume * data.settings.volume / 100, now + .16);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      oscillator.connect(gain).connect(this.context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + .05);
    }
    stopMusic() {
      if (this.musicTimer) window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  const sound = new SoundEngine();
  const haptic = (pattern) => {
    if (!data.settings.haptic || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch { /* Haptics are optional. */ }
  };

  const elements = {};
  const ids = ["appShell","homeBest","dailyDate","dailyBest","classicCardBest","classicCardLines","rankedCardLevel","rankedCardBest","modeLabel","levelLabel","scoreValue","bestLabel","bestValue","newBestBadge","objectiveWrap","objectiveLabel","objectiveProgress","objectiveBar","classicMeta","linesValue","comboValue","pauseButton","gameStage","streakBanner","streakValue","streakBar","boardWrap","board","boardFlash","particleLayer","scoreLayer","dragHint","pieceTray","dragGhost","tutorialDemo","tutorialStep","tutorialHeading","tutorialCopy","tutorialDots","tutorialPrev","tutorialNext","soundSetting","musicSetting","volumeSetting","volumeReadout","hapticSetting","motionSetting","themeSetting","resetProgress","achievementCount","achievementGrid","leaderboardList","modalLayer","gameOverMode","resultCallout","finalScore","finalBest","finalLines","finalCombo","finalLevel","completedObjective","levelScore","levelLines","levelBest","levelCombo","nextLevel","confirmCopy","modeInfoTitle","modeInfoCopy","toastStack"];
  ids.forEach((id) => { elements[id] = document.getElementById(id); });

  const game = {
    state: "BOOT",
    mode: null,
    level: 1,
    board: Core.createBoard(),
    pieces: [],
    recentPieces: [],
    score: 0,
    displayedScore: 0,
    lines: 0,
    combo: 0,
    bestCombo: 0,
    streak: 0,
    multiClears: 0,
    streakExpires: 0,
    objective: null,
    paused: false,
    locked: false,
    newBestShown: false,
    drag: null,
    random: Math.random,
    leaderboardMode: "classic",
    tutorialIndex: 0,
    pendingMode: null,
    returnScreen: "home"
  };

  function applyTheme() {
    let theme = data.settings.theme;
    if (theme === "system") theme = prefersDark() ? "dark" : "light";
    document.body.dataset.theme = theme;
    document.body.classList.toggle("reduced-motion", data.settings.reducedMotion);
  }

  function updateHome() {
    elements.homeBest.textContent = formatNumber(data.classic.bestScore);
    elements.classicCardBest.textContent = formatNumber(data.classic.bestScore);
    elements.classicCardLines.textContent = formatNumber(data.classic.bestLines);
    elements.rankedCardLevel.textContent = formatNumber(data.ranked.currentLevel);
    elements.rankedCardBest.textContent = formatNumber(data.ranked.bestScore);
    const key = todayKey();
    const date = new Date(`${key}T12:00:00`);
    elements.dailyDate.textContent = date.toLocaleDateString(undefined, { month: "short", day: "numeric" }).toUpperCase();
    elements.dailyBest.textContent = formatNumber(data.daily[key]?.bestScore || 0);
  }

  function showScreen(name) {
    document.querySelectorAll(".screen").forEach((screen) => screen.classList.toggle("is-active", screen.dataset.screen === name));
    game.state = name === "game" ? (game.paused ? "PAUSED" : "PLAYING") : name.toUpperCase().replaceAll("-", "_");
    if (name !== "game") clearDrag();
    if (name === "achievements") renderAchievements();
    if (name === "leaderboard") renderLeaderboard();
    if (name === "settings") syncSettings();
    updateHome();
  }

  function openModal(name) {
    elements.modalLayer.classList.add("is-open");
    elements.modalLayer.setAttribute("aria-hidden", "false");
    document.querySelectorAll(".modal-card").forEach((modal) => modal.classList.toggle("is-active", modal.dataset.modal === name));
    sound.play("open");
  }

  function closeModal() {
    elements.modalLayer.classList.remove("is-open");
    elements.modalLayer.setAttribute("aria-hidden", "true");
    document.querySelectorAll(".modal-card").forEach((modal) => modal.classList.remove("is-active"));
    sound.play("close");
  }

  function toast(message) {
    const item = document.createElement("div");
    item.className = "toast";
    item.innerHTML = message;
    elements.toastStack.append(item);
    window.setTimeout(() => item.remove(), 2800);
  }

  function syncSettings() {
    elements.soundSetting.checked = data.settings.sound;
    elements.musicSetting.checked = data.settings.music;
    elements.hapticSetting.checked = data.settings.haptic;
    elements.motionSetting.checked = data.settings.reducedMotion;
    elements.volumeSetting.value = data.settings.volume;
    elements.volumeReadout.textContent = `${data.settings.volume}%`;
    elements.themeSetting.value = data.settings.theme;
  }

  function renderBoard() {
    if (!elements.board.children.length) {
      const fragment = document.createDocumentFragment();
      for (let index = 0; index < 81; index += 1) {
        const cell = document.createElement("div");
        cell.className = "cell";
        cell.dataset.index = index;
        cell.setAttribute("role", "gridcell");
        fragment.append(cell);
      }
      elements.board.append(fragment);
    }
    [...elements.board.children].forEach((cell, index) => {
      const color = game.board[index];
      cell.className = `cell${color ? ` filled color-${color}` : ""}`;
      cell.setAttribute("aria-label", color ? "Occupied cell" : "Empty cell");
    });
  }

  function buildPiece(piece, className = "piece") {
    const pieceElement = document.createElement("div");
    pieceElement.className = className;
    pieceElement.style.gridTemplateColumns = `repeat(${piece.width}, var(--tray-cell))`;
    pieceElement.style.gridTemplateRows = `repeat(${piece.height}, var(--tray-cell))`;
    piece.cells.forEach(([x, y]) => {
      const cell = document.createElement("i");
      cell.className = `piece-cell color-${piece.color}`;
      cell.style.gridColumn = x + 1;
      cell.style.gridRow = y + 1;
      pieceElement.append(cell);
    });
    return pieceElement;
  }

  function renderTray() {
    elements.pieceTray.innerHTML = "";
    game.pieces.forEach((piece, index) => {
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "piece-slot";
      slot.dataset.pieceIndex = index;
      slot.setAttribute("aria-label", `${piece.id} puzzle piece`);
      if (!Core.findPlacements(game.board, piece).length) slot.classList.add("is-disabled");
      slot.append(buildPiece(piece));
      slot.addEventListener("pointerdown", beginDrag);
      elements.pieceTray.append(slot);
    });
  }

  function getBestForMode() {
    if (game.mode === "classic") return data.classic.bestScore;
    if (game.mode === "ranked") return data.ranked.bestScore;
    return data.daily[todayKey()]?.bestScore || 0;
  }

  function getLevelBest() {
    return Number(data.ranked.levelScores[game.level] || 0);
  }

  function updateHud() {
    elements.modeLabel.textContent = game.mode === "daily" ? "DAILY SPARK" : game.mode.toUpperCase();
    elements.levelLabel.textContent = game.mode === "ranked" ? `LEVEL ${formatNumber(game.level)}` : "ENDLESS";
    elements.scoreValue.textContent = formatNumber(game.displayedScore);
    elements.bestLabel.textContent = game.mode === "ranked" ? "RANKED BEST" : "BEST";
    elements.bestValue.textContent = formatNumber(getBestForMode());
    elements.linesValue.textContent = formatNumber(game.lines);
    elements.comboValue.textContent = `×${game.combo}`;
    elements.classicMeta.style.display = game.mode === "ranked" ? "none" : "flex";
    elements.objectiveWrap.style.display = game.mode === "ranked" || game.mode === "daily" ? "grid" : "none";
    if (game.objective) {
      const progress = Core.objectiveProgress(game.objective, game);
      elements.objectiveLabel.textContent = game.objective.label;
      elements.objectiveProgress.textContent = `${formatNumber(Math.min(progress, game.objective.target))} / ${formatNumber(game.objective.target)}`;
      elements.objectiveBar.style.width = `${Math.min(100, progress / game.objective.target * 100)}%`;
    }
  }

  function startGame(mode, options = {}) {
    closeModal();
    game.mode = mode;
    game.level = mode === "ranked" ? data.ranked.currentLevel : 1;
    game.random = mode === "daily" ? Core.mulberry32(Core.hashSeed(todayKey())) : Math.random;
    game.board = mode === "ranked" ? Core.generateRankedBoard(game.level) : mode === "daily" ? Core.generateRankedBoard((Core.hashSeed(todayKey()) % 40) + 8) : Core.createBoard();
    game.score = 0;
    game.displayedScore = 0;
    game.lines = 0;
    game.combo = 0;
    game.bestCombo = 0;
    game.streak = 0;
    game.multiClears = 0;
    game.streakExpires = 0;
    game.recentPieces = [];
    game.objective = mode === "ranked" ? Core.generateObjective(game.level) : mode === "daily" ? { type: "lines", target: 12, label: "Clear 12 lines" } : null;
    game.pieces = Core.generateTray(game.board, { random: game.random, level: game.level, recent: game.recentPieces });
    game.pieces.forEach((piece) => game.recentPieces.push(piece.id));
    game.paused = false;
    game.locked = false;
    game.newBestShown = false;
    renderBoard();
    renderTray();
    updateHud();
    updateStreakDisplay();
    showScreen("game");
    sound.ensure();
    sound.startMusic();
    haptic(12);
    if (!options.silent) toast(mode === "ranked" ? `<strong>LEVEL ${game.level}</strong> · ${game.objective.label}` : mode === "daily" ? "<strong>DAILY SPARK</strong> · Same challenge all day" : "<strong>CLASSIC</strong> · Chase your best flow");
  }

  function requestMode(mode) {
    sound.ensure();
    if (!data.modeExplained[mode]) {
      game.pendingMode = mode;
      elements.modeInfoTitle.textContent = mode === "classic" ? "Classic" : "Ranked";
      elements.modeInfoCopy.textContent = mode === "classic"
        ? "Classic is pure endless gameplay. There are no levels or objectives. Play until no move remains and chase your personal best."
        : "Ranked gives you unlimited procedural levels with simple objectives. Complete each challenge and master increasing difficulty.";
      openModal("mode-info");
      return;
    }
    startGame(mode);
  }

  function beginDrag(event) {
    if (game.locked || game.paused || game.state !== "PLAYING") return;
    const slot = event.currentTarget;
    const pieceIndex = Number(slot.dataset.pieceIndex);
    const piece = game.pieces[pieceIndex];
    if (!piece) return;
    event.preventDefault();
    slot.setPointerCapture?.(event.pointerId);
    game.drag = { pointerId: event.pointerId, pieceIndex, piece, slot, valid: false, originX: 0, originY: 0 };
    slot.classList.add("is-dragging");
    elements.dragGhost.innerHTML = "";
    elements.dragGhost.append(buildPiece(piece));
    const firstCell = elements.board.firstElementChild.getBoundingClientRect();
    elements.dragGhost.style.setProperty("--ghost-cell", `${firstCell.width}px`);
    elements.dragGhost.querySelector(".piece").style.gridTemplateColumns = `repeat(${piece.width}, var(--ghost-cell))`;
    elements.dragGhost.querySelector(".piece").style.gridTemplateRows = `repeat(${piece.height}, var(--ghost-cell))`;
    elements.dragGhost.classList.add("is-active");
    sound.play("pickup");
    haptic(8);
    updateDrag(event.clientX, event.clientY);
  }

  function updateDrag(clientX, clientY) {
    if (!game.drag) return;
    const offset = Math.max(76, Math.min(118, window.innerHeight * .105));
    const ghostY = clientY - offset;
    elements.dragGhost.style.left = `${clientX}px`;
    elements.dragGhost.style.top = `${ghostY}px`;
    const firstCell = elements.board.firstElementChild.getBoundingClientRect();
    const secondCell = elements.board.children[1].getBoundingClientRect();
    const pitch = secondCell.left - firstCell.left;
    const ghostLeft = clientX - game.drag.piece.width * firstCell.width / 2;
    const ghostTop = ghostY - game.drag.piece.height * firstCell.height / 2;
    const originX = Math.round((ghostLeft - firstCell.left) / pitch);
    const originY = Math.round((ghostTop - firstCell.top) / pitch);
    game.drag.originX = originX;
    game.drag.originY = originY;
    game.drag.valid = Core.canPlace(game.board, game.drag.piece, originX, originY);
    showPreview(game.drag.piece, originX, originY, game.drag.valid);
  }

  function showPreview(piece, originX, originY, valid) {
    [...elements.board.children].forEach((cell) => cell.classList.remove("preview-valid", "preview-invalid"));
    piece.cells.forEach(([x, y]) => {
      const boardX = originX + x;
      const boardY = originY + y;
      if (boardX < 0 || boardY < 0 || boardX >= 9 || boardY >= 9) return;
      elements.board.children[Core.indexOfCell(boardX, boardY)].classList.add(valid ? "preview-valid" : "preview-invalid");
    });
  }

  function clearDrag() {
    if (!game.drag) return;
    game.drag.slot?.classList.remove("is-dragging");
    elements.dragGhost.classList.remove("is-active");
    elements.dragGhost.innerHTML = "";
    [...elements.board.children].forEach((cell) => cell.classList.remove("preview-valid", "preview-invalid"));
    game.drag = null;
  }

  function endDrag() {
    if (!game.drag) return;
    const { valid, pieceIndex, piece, originX, originY } = game.drag;
    clearDrag();
    if (!valid) {
      sound.play("invalid");
      haptic([12, 28, 12]);
      elements.boardWrap.animate?.([{ transform: "translateX(-2px)" }, { transform: "translateX(2px)" }, { transform: "none" }], { duration: 160 });
      return;
    }
    commitPlacement(pieceIndex, piece, originX, originY);
  }

  async function commitPlacement(pieceIndex, piece, originX, originY) {
    if (game.locked) return;
    const result = Core.placePiece(game.board, piece, originX, originY);
    if (!result) return;
    game.locked = true;
    game.board = result.board;
    renderBoard();
    sound.play("place");
    haptic(24);
    spawnParticles(result.placed, piece.color, 1);
    const lineCount = result.lines.rows.length + result.lines.columns.length;
    if (lineCount) {
      await resolveClear(result, lineCount);
    } else {
      game.combo = 0;
      game.streak = 0;
      game.streakExpires = 0;
      updateStreakDisplay();
      updateHud();
    }
    replacePiece(pieceIndex);
    checkAchievements();
    if (game.mode === "ranked" || game.mode === "daily") {
      if (Core.objectiveProgress(game.objective, game) >= game.objective.target) {
        game.locked = true;
        window.setTimeout(completeObjective, 240);
        return;
      }
    }
    game.locked = false;
    renderTray();
    if (!Core.hasAnyMove(game.board, game.pieces)) window.setTimeout(endGame, 460);
  }

  function replacePiece(index) {
    const nextPiece = Core.generatePiece(game.board, { random: game.random, level: game.level, recent: game.recentPieces.slice(-8) });
    game.pieces[index] = nextPiece;
    game.recentPieces.push(nextPiece.id);
    game.recentPieces = game.recentPieces.slice(-12);
  }

  async function resolveClear(result, lineCount) {
    game.combo += 1;
    game.bestCombo = Math.max(game.bestCombo, game.combo);
    game.streak += 1;
    game.streakExpires = performance.now() + STREAK_WINDOW;
    if (lineCount > 1) game.multiClears += 1;
    const scoring = Core.scoreClear(lineCount, game.streak, game.combo);
    result.clearIndices.forEach((index) => elements.board.children[index].classList.add("clearing"));
    elements.boardFlash.classList.remove("is-active");
    void elements.boardFlash.offsetWidth;
    elements.boardFlash.classList.add("is-active");
    spawnParticles(result.clearIndices, null, Math.min(2.2, 1 + lineCount * .25));
    showScorePopup(scoring.total, lineCount, game.streak);
    if (lineCount > 1 && !data.settings.reducedMotion) {
      elements.gameStage.closest(".game-screen").classList.add("is-shaking");
      window.setTimeout(() => elements.gameStage.closest(".game-screen").classList.remove("is-shaking"), 300);
    }
    sound.play(lineCount > 1 ? "combo" : "clear", Math.min(1.3, .85 + lineCount * .12));
    haptic(lineCount > 1 ? [28, 35, 42] : 38);
    await wait(data.settings.reducedMotion ? 40 : 360);
    game.board = Core.clearCells(game.board, result.clearIndices);
    game.lines += lineCount;
    data.totalLines += lineCount;
    addScore(scoring.total);
    renderBoard();
    updateStreakDisplay();
    updateHud();
  }

  function addScore(points) {
    const start = game.score;
    game.score += points;
    const duration = data.settings.reducedMotion ? 20 : 420;
    const started = performance.now();
    elements.scoreValue.parentElement.classList.add("is-pulsing");
    const tick = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      game.displayedScore = Math.round(start + points * eased);
      elements.scoreValue.textContent = formatNumber(game.displayedScore);
      if (progress < 1) requestAnimationFrame(tick);
      else elements.scoreValue.parentElement.classList.remove("is-pulsing");
    };
    requestAnimationFrame(tick);
    updateBestScores();
  }

  function updateBestScores() {
    const previous = getBestForMode();
    if (game.mode === "classic" && game.score > data.classic.bestScore) data.classic.bestScore = game.score;
    if (game.mode === "ranked") {
      if (game.score > data.ranked.bestScore) data.ranked.bestScore = game.score;
      if (game.score > getLevelBest()) data.ranked.levelScores[game.level] = game.score;
    }
    if (game.mode === "daily") {
      const key = todayKey();
      data.daily[key] = { ...(data.daily[key] || {}), bestScore: Math.max(data.daily[key]?.bestScore || 0, game.score) };
    }
    if (game.score > previous && !game.newBestShown) {
      game.newBestShown = true;
      elements.newBestBadge.classList.remove("is-visible");
      void elements.newBestBadge.offsetWidth;
      elements.newBestBadge.classList.add("is-visible");
      sound.play("best");
      haptic([20, 30, 20, 30, 50]);
      spawnParticles([4], "amber", 1.5);
    }
    saveData();
    updateHud();
  }

  function showScorePopup(points, lines, streak) {
    const popup = document.createElement("div");
    popup.className = "score-popup";
    const reason = lines > 1 ? `${lines} LINES · COMBO ×${lines}` : streak > 1 ? `STREAK ×${streak}` : "LINE CLEAR";
    popup.innerHTML = `<small>${reason}</small><strong>+${formatNumber(points)}</strong>`;
    elements.scoreLayer.append(popup);
    window.setTimeout(() => popup.remove(), 950);
  }

  function spawnParticles(indices, fixedColor, intensity = 1) {
    if (data.settings.reducedMotion) intensity *= .25;
    const boardRect = elements.board.getBoundingClientRect();
    const limited = indices.slice(0, Math.ceil(22 * intensity));
    limited.forEach((index, order) => {
      const rect = elements.board.children[index]?.getBoundingClientRect();
      if (!rect) return;
      const count = Math.max(1, Math.floor(2 * intensity));
      for (let particleIndex = 0; particleIndex < count; particleIndex += 1) {
        const particle = document.createElement("i");
        const color = fixedColor || game.board[index] || Core.COLORS[(order + particleIndex) % Core.COLORS.length];
        particle.className = "particle";
        particle.style.left = `${rect.left - boardRect.left + rect.width / 2}px`;
        particle.style.top = `${rect.top - boardRect.top + rect.height / 2}px`;
        particle.style.setProperty("--particle-color", colorToHex(color));
        particle.style.setProperty("--dx", `${(Math.random() - .5) * 84 * intensity}px`);
        particle.style.setProperty("--dy", `${-22 - Math.random() * 58 * intensity}px`);
        particle.style.animationDelay = `${Math.random() * 60}ms`;
        elements.particleLayer.append(particle);
        window.setTimeout(() => particle.remove(), 750);
      }
    });
  }

  function colorToHex(color) {
    return { cyan: "#63efff", violet: "#a77cff", coral: "#ff6883", amber: "#ffd25d", mint: "#54e6ac", blue: "#5c9cff", pink: "#f276c6" }[color] || "#ffffff";
  }

  function updateStreakDisplay() {
    const active = game.streak > 1 && game.streakExpires > performance.now();
    elements.streakBanner.classList.toggle("is-active", active);
    elements.streakValue.textContent = `×${game.streak}`;
    if (!active) elements.streakBar.style.transform = "scaleX(0)";
  }

  function animateStreak(now) {
    if (game.streakExpires && !game.paused) {
      const remaining = Math.max(0, game.streakExpires - now);
      elements.streakBar.style.transform = `scaleX(${remaining / STREAK_WINDOW})`;
      if (!remaining && game.streak) {
        game.streak = 0;
        game.streakExpires = 0;
        updateStreakDisplay();
      }
    }
    requestAnimationFrame(animateStreak);
  }

  function checkAchievements() {
    const unlock = [];
    if (data.totalLines >= 1) unlock.push("firstLine");
    if (data.totalLines >= 100) unlock.push("lineMaster");
    if (game.bestCombo >= 10) unlock.push("comboKing");
    if (game.score >= 1000) unlock.push("highScorer");
    if (game.score >= 5000) unlock.push("blockMaster");
    if (game.score >= 10000) unlock.push("unstoppable");
    unlock.forEach((id) => {
      if (data.achievements[id]) return;
      data.achievements[id] = new Date().toISOString();
      const achievement = ACHIEVEMENTS.find((item) => item.id === id);
      toast(`<strong>ACHIEVEMENT</strong> · ${achievement.title}`);
      sound.play("achievement");
    });
    saveData();
  }

  function completeObjective() {
    addLeaderboardEntry(game.mode, game.score, game.level);
    if (game.mode === "daily") {
      data.daily[todayKey()] = { ...(data.daily[todayKey()] || {}), completed: true, bestScore: Math.max(data.daily[todayKey()]?.bestScore || 0, game.score) };
      saveData();
      elements.gameOverMode.textContent = "DAILY COMPLETE";
      elements.resultCallout.textContent = "Today's spark is complete. Come back tomorrow for a fresh board.";
      populateResult();
      openModal("game-over");
      sound.play("level");
      return;
    }
    data.ranked.levelScores[game.level] = Math.max(getLevelBest(), game.score);
    data.ranked.currentLevel = game.level + 1;
    data.ranked.highestLevel = Math.max(data.ranked.highestLevel, game.level + 1);
    saveData();
    elements.completedObjective.textContent = game.objective.label;
    elements.levelScore.textContent = formatNumber(game.score);
    elements.levelLines.textContent = formatNumber(game.lines);
    elements.levelBest.textContent = formatNumber(getLevelBest());
    elements.levelCombo.textContent = `×${game.bestCombo}`;
    elements.nextLevel.textContent = formatNumber(game.level + 1);
    openModal("level-complete");
    sound.play("level");
    haptic([30, 45, 30, 45, 70]);
    spawnParticles([30,31,32,39,40,41,48,49,50], null, 2.2);
  }

  function endGame() {
    if (game.state !== "PLAYING" && game.state !== "PAUSED") return;
    game.locked = true;
    if (game.mode === "classic") {
      data.classic.bestLines = Math.max(data.classic.bestLines, game.lines);
      data.classic.bestCombo = Math.max(data.classic.bestCombo, game.bestCombo);
    }
    addLeaderboardEntry(game.mode, game.score, game.level);
    saveData();
    populateResult();
    window.setTimeout(() => openModal("game-over"), data.settings.reducedMotion ? 20 : 380);
    sound.play("gameover");
    haptic([40, 50, 80]);
  }

  function populateResult() {
    elements.gameOverMode.textContent = game.mode === "classic" ? "CLASSIC GAME OVER" : game.mode === "ranked" ? "RANKED RUN OVER" : "DAILY CHALLENGE";
    elements.resultCallout.textContent = game.newBestShown ? "A new personal best is now yours." : "Every filled cell made this run count.";
    elements.finalScore.textContent = formatNumber(game.score);
    elements.finalBest.textContent = formatNumber(getBestForMode());
    elements.finalLines.textContent = formatNumber(game.lines);
    elements.finalCombo.textContent = `×${game.bestCombo}`;
    elements.finalLevel.textContent = game.mode === "ranked" ? formatNumber(game.level) : "—";
  }

  function addLeaderboardEntry(mode, score, level) {
    const key = mode === "daily" ? "daily" : mode;
    const entry = { score, date: new Date().toISOString(), level: mode === "ranked" ? level : undefined, day: mode === "daily" ? todayKey() : undefined };
    const entries = Array.isArray(data.leaderboard[key]) ? data.leaderboard[key] : [];
    entries.push(entry);
    data.leaderboard[key] = entries.sort((a, b) => b.score - a.score).slice(0, 10);
    saveData();
  }

  function pauseGame() {
    if (game.locked || game.state !== "PLAYING") return;
    game.paused = true;
    game.state = "PAUSED";
    clearDrag();
    openModal("pause");
  }

  function resumeGame() {
    closeModal();
    game.paused = false;
    game.state = "PLAYING";
  }

  function renderTutorial() {
    const item = TUTORIAL[game.tutorialIndex];
    elements.tutorialStep.textContent = `STEP ${game.tutorialIndex + 1} OF ${TUTORIAL.length}`;
    elements.tutorialHeading.textContent = item.heading;
    elements.tutorialCopy.textContent = item.copy;
    elements.tutorialPrev.disabled = game.tutorialIndex === 0;
    elements.tutorialPrev.style.opacity = game.tutorialIndex === 0 ? .35 : 1;
    elements.tutorialNext.textContent = game.tutorialIndex === TUTORIAL.length - 1 ? "Got it!" : "Next";
    elements.tutorialDots.innerHTML = TUTORIAL.map((_, index) => `<i class="${index === game.tutorialIndex ? "is-active" : ""}"></i>`).join("");
    renderTutorialDemo(item.demo);
  }

  function renderTutorialDemo(type) {
    if (type === "drag") {
      elements.tutorialDemo.innerHTML = `<div class="demo-piece"><i></i><i></i><i></i></div>`;
      return;
    }
    const on = type === "line" ? [0,1,2,3] : type === "clear" ? [0,1,2,3,4,5,10,15,20] : type === "moves" ? [0,1,2,3,5,6,8,9,10,12,14,16,17,18,20,21,23,24] : [6,7,11,12];
    elements.tutorialDemo.innerHTML = `<div class="demo-grid">${Array.from({ length: 25 }, (_, index) => `<i class="${on.includes(index) ? "on" : ""}"></i>`).join("")}</div>`;
  }

  function renderAchievements() {
    const unlocked = ACHIEVEMENTS.filter((achievement) => data.achievements[achievement.id]).length;
    elements.achievementCount.textContent = `${unlocked} / ${ACHIEVEMENTS.length}`;
    elements.achievementGrid.innerHTML = ACHIEVEMENTS.map((achievement) => `<article class="achievement ${data.achievements[achievement.id] ? "" : "is-locked"}"><div class="badge">${data.achievements[achievement.id] ? achievement.icon : "○"}</div><h3>${achievement.title}</h3><p>${achievement.text}</p></article>`).join("");
  }

  function renderLeaderboard() {
    document.querySelectorAll("[data-board-mode]").forEach((button) => button.classList.toggle("is-active", button.dataset.boardMode === game.leaderboardMode));
    const entries = data.leaderboard[game.leaderboardMode] || [];
    if (!entries.length) {
      elements.leaderboardList.innerHTML = `<li class="empty-board">Play ${game.leaderboardMode} mode to set the first local score.</li>`;
      return;
    }
    elements.leaderboardList.innerHTML = entries.map((entry, index) => `<li><span class="rank">#${index + 1}</span><span><strong>${game.leaderboardMode === "ranked" ? `Level ${entry.level}` : game.leaderboardMode === "daily" ? entry.day : "Classic run"}</strong><small>${new Date(entry.date).toLocaleDateString()}</small></span><strong class="board-score">${formatNumber(entry.score)}</strong></li>`).join("");
  }

  function handleAction(action) {
    sound.play("tap");
    haptic(8);
    if (action === "choose-mode") showScreen("mode-select");
    if (action === "start-classic") requestMode("classic");
    if (action === "start-ranked") requestMode("ranked");
    if (action === "daily") startGame("daily");
    if (action === "resume") resumeGame();
    if (action === "restart") { closeModal(); startGame(game.mode); }
    if (action === "play-again") startGame(game.mode);
    if (action === "next-level") startGame("ranked");
    if (action === "home") { closeModal(); game.paused = false; game.locked = false; showScreen("home"); }
    if (action === "pause-settings") { closeModal(); game.returnScreen = "pause"; showScreen("settings"); }
    if (action === "close-modal") closeModal();
    if (action === "confirm-reset") resetAllProgress();
    if (action === "accept-mode") {
      data.modeExplained[game.pendingMode] = true;
      saveData();
      startGame(game.pendingMode);
    }
  }

  function resetAllProgress() {
    localStorage.removeItem(STORAGE_KEY);
    data = defaultData();
    applyTheme();
    syncSettings();
    updateHome();
    closeModal();
    showScreen("home");
    toast("Progress reset. A fresh grid awaits.");
  }

  function wait(duration) { return new Promise((resolve) => window.setTimeout(resolve, duration)); }

  document.addEventListener("pointermove", (event) => {
    if (game.drag && event.pointerId === game.drag.pointerId) {
      event.preventDefault();
      updateDrag(event.clientX, event.clientY);
    }
  }, { passive: false });
  document.addEventListener("pointerup", (event) => { if (game.drag && event.pointerId === game.drag.pointerId) endDrag(); });
  document.addEventListener("pointercancel", clearDrag);

  document.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-action]");
    if (actionButton) handleAction(actionButton.dataset.action);
    const openButton = event.target.closest("[data-open]");
    if (openButton) {
      game.returnScreen = game.state === "PLAYING" || game.state === "PAUSED" ? "game" : "home";
      showScreen(openButton.dataset.open);
      if (openButton.dataset.open === "tutorial") { game.tutorialIndex = 0; renderTutorial(); }
    }
    const backButton = event.target.closest("[data-back]");
    if (backButton) {
      if (game.returnScreen === "pause" && game.paused) { showScreen("game"); openModal("pause"); game.returnScreen = "home"; }
      else showScreen(backButton.dataset.back || "home");
    }
    const boardMode = event.target.closest("[data-board-mode]");
    if (boardMode) { game.leaderboardMode = boardMode.dataset.boardMode; renderLeaderboard(); }
  });

  elements.pauseButton.addEventListener("click", pauseGame);
  elements.tutorialPrev.addEventListener("click", () => { if (game.tutorialIndex > 0) { game.tutorialIndex -= 1; renderTutorial(); sound.play("tap"); } });
  elements.tutorialNext.addEventListener("click", () => {
    sound.play("tap");
    if (game.tutorialIndex < TUTORIAL.length - 1) { game.tutorialIndex += 1; renderTutorial(); return; }
    data.tutorialComplete = true;
    saveData();
    showScreen("home");
  });
  elements.resetProgress.addEventListener("click", () => openModal("confirm"));

  [[elements.soundSetting,"sound"],[elements.musicSetting,"music"],[elements.hapticSetting,"haptic"],[elements.motionSetting,"reducedMotion"]].forEach(([element, key]) => {
    element.addEventListener("change", () => {
      data.settings[key] = element.checked;
      if (key === "music") element.checked ? sound.startMusic() : sound.stopMusic();
      applyTheme(); saveData(); sound.play("tap");
    });
  });
  elements.volumeSetting.addEventListener("input", () => { data.settings.volume = Number(elements.volumeSetting.value); elements.volumeReadout.textContent = `${data.settings.volume}%`; saveData(); });
  elements.themeSetting.addEventListener("change", () => { data.settings.theme = elements.themeSetting.value; applyTheme(); saveData(); });

  document.addEventListener("visibilitychange", () => { if (document.hidden && game.state === "PLAYING") pauseGame(); });
  window.addEventListener("contextmenu", (event) => { if (event.target.closest(".game-screen")) event.preventDefault(); });
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (data.settings.theme === "system") applyTheme(); });

  applyTheme();
  syncSettings();
  updateHome();
  renderBoard();
  renderTutorial();
  requestAnimationFrame(animateStreak);
  window.setTimeout(() => {
    showScreen("home");
    if (!data.tutorialComplete) window.setTimeout(() => { showScreen("tutorial"); game.tutorialIndex = 0; renderTutorial(); }, 500);
  }, data.settings.reducedMotion ? 100 : 1800);
})();
