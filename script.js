(() => {
  "use strict";

  const Core = window.PuzzleBlastCore;
  const STORAGE_KEY = "puzzleBlast.v1";
  const STREAK_WINDOW = 12000;
  const mobileQuery = window.matchMedia?.("(hover: none) and (pointer: coarse)");
  const isMobile = Boolean(mobileQuery?.matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
  const isLowEnd = Boolean((navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4));
  const performanceProfile = {
    mobile: isMobile,
    lowEnd: isLowEnd,
    particleLimit: isLowEnd ? 18 : isMobile ? 32 : 56,
    particleScale: isLowEnd ? 0.35 : isMobile ? 0.58 : 1,
    shakeScale: isLowEnd ? 0 : isMobile ? 0.55 : 1
  };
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
    { heading: "Place and score", copy: "Every block scores 100 points. Lines, combos, and streaks stack on top.", demo: "clear" },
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
  game.boardCells = [];
  game.renderedBoard = Array(81).fill(undefined);
  game.previewIndices = [];
  game.boardMetrics = null;
  game.dragFrame = 0;
  game.pendingPointer = null;
  game.scoreFrame = 0;
  game.streakFrame = 0;
  game.particlePool = [];
  game.activeParticles = new Set();
  game.scorePopup = null;

  function applyTheme() {
    let theme = data.settings.theme;
    if (theme === "system") theme = prefersDark() ? "dark" : "light";
    document.body.dataset.theme = theme;
    document.body.classList.toggle("reduced-motion", data.settings.reducedMotion);
    document.body.classList.toggle("mobile-performance", performanceProfile.mobile);
    document.body.classList.toggle("low-end-performance", performanceProfile.lowEnd);
  }

  function enablePerformanceMode() {
    if (performanceProfile.lowEnd) return;
    performanceProfile.lowEnd = true;
    performanceProfile.particleLimit = 18;
    performanceProfile.particleScale = 0.35;
    performanceProfile.shakeScale = 0;
    document.body.classList.add("low-end-performance");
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
    if (!document.hidden) sound.play("open");
  }

  function closeModal() {
    elements.modalLayer.classList.remove("is-open");
    elements.modalLayer.setAttribute("aria-hidden", "true");
    document.querySelectorAll(".modal-card").forEach((modal) => modal.classList.remove("is-active"));
    if (!document.hidden) sound.play("close");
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

  function renderBoard(indices = null, force = false) {
    if (!game.boardCells.length) {
      const fragment = document.createDocumentFragment();
      for (let index = 0; index < 81; index += 1) {
        const cell = document.createElement("div");
        cell.className = "cell";
        cell.dataset.index = index;
        cell.setAttribute("role", "gridcell");
        fragment.append(cell);
      }
      elements.board.append(fragment);
      game.boardCells = Array.from(elements.board.children);
    }
    const updates = indices || game.board.map((_, index) => index);
    updates.forEach((index) => {
      const cell = game.boardCells[index];
      const color = game.board[index];
      if (!force && game.renderedBoard[index] === color) return;
      cell.className = `cell${color ? ` filled color-${color}` : ""}`;
      cell.setAttribute("aria-label", color ? "Occupied cell" : "Empty cell");
      game.renderedBoard[index] = color;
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
      if (!Core.hasPlacement(game.board, piece)) slot.classList.add("is-disabled");
      slot.append(buildPiece(piece));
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

  function resetTransientEffects() {
    clearDrag();
    if (game.scoreFrame) cancelAnimationFrame(game.scoreFrame);
    if (game.streakFrame) cancelAnimationFrame(game.streakFrame);
    window.clearTimeout(game.scorePopupTimer);
    game.scoreFrame = 0;
    game.streakFrame = 0;
    game.scorePopupTimer = 0;
    game.pendingPointer = null;
    elements.scoreValue.parentElement.classList.remove("is-pulsing");
    game.scorePopup?.classList.remove("is-active");
    game.activeParticles.forEach((particle) => particle.getAnimations().forEach((animation) => animation.cancel()));
  }

  function startGame(mode, options = {}) {
    resetTransientEffects();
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
    game.renderedBoard.fill(undefined);
    renderBoard(null, true);
    renderTray();
    updateHud();
    updateStreakDisplay();
    showScreen("game");
    cacheBoardMetrics();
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

  function cacheBoardMetrics() {
    if (!game.boardCells.length) return;
    const boardRect = elements.board.getBoundingClientRect();
    const firstCell = game.boardCells[0].getBoundingClientRect();
    const secondCell = game.boardCells[1].getBoundingClientRect();
    game.boardMetrics = {
      boardRect,
      cellWidth: firstCell.width,
      cellHeight: firstCell.height,
      firstLeft: firstCell.left,
      firstTop: firstCell.top,
      pitch: secondCell.left - firstCell.left
    };
  }

  function beginDrag(event, slot = event.currentTarget) {
    if (game.locked || game.paused || game.state !== "PLAYING") return;
    const pieceIndex = Number(slot.dataset.pieceIndex);
    const piece = game.pieces[pieceIndex];
    if (!piece) return;
    event.preventDefault();
    slot.setPointerCapture?.(event.pointerId);
    game.drag = { pointerId: event.pointerId, pieceIndex, piece, slot, valid: false, originX: null, originY: null };
    slot.classList.add("is-dragging");
    elements.dragGhost.innerHTML = "";
    elements.dragGhost.append(buildPiece(piece));
    elements.dragGhost.style.setProperty("--ghost-cell", `${game.boardMetrics.cellWidth}px`);
    elements.dragGhost.querySelector(".piece").style.gridTemplateColumns = `repeat(${piece.width}, var(--ghost-cell))`;
    elements.dragGhost.querySelector(".piece").style.gridTemplateRows = `repeat(${piece.height}, var(--ghost-cell))`;
    elements.dragGhost.classList.add("is-active");
    sound.play("pickup");
    haptic(8);
    updateDrag(event.clientX, event.clientY);
  }

  function updateDrag(clientX, clientY) {
    if (!game.drag) return;
    game.pendingPointer = { clientX, clientY };
    if (game.dragFrame) return;
    game.dragFrame = requestAnimationFrame(() => {
      game.dragFrame = 0;
      if (!game.pendingPointer) return;
      const pointer = game.pendingPointer;
      game.pendingPointer = null;
      processDragPosition(pointer.clientX, pointer.clientY);
    });
  }

  function processDragPosition(clientX, clientY) {
    if (!game.drag || !game.boardMetrics) return;
    const offset = Math.max(76, Math.min(118, window.innerHeight * .105));
    const ghostY = clientY - offset;
    elements.dragGhost.style.transform = `translate3d(${clientX}px, ${ghostY}px, 0) translate(-50%, -50%)`;
    const ghostLeft = clientX - game.drag.piece.width * game.boardMetrics.cellWidth / 2;
    const ghostTop = ghostY - game.drag.piece.height * game.boardMetrics.cellHeight / 2;
    const originX = Math.round((ghostLeft - game.boardMetrics.firstLeft) / game.boardMetrics.pitch);
    const originY = Math.round((ghostTop - game.boardMetrics.firstTop) / game.boardMetrics.pitch);
    if (originX === game.drag.originX && originY === game.drag.originY) return;
    game.drag.originX = originX;
    game.drag.originY = originY;
    game.drag.valid = Core.canPlace(game.board, game.drag.piece, originX, originY);
    showPreview(game.drag.piece, originX, originY, game.drag.valid);
  }

  function showPreview(piece, originX, originY, valid) {
    game.previewIndices.forEach((index) => game.boardCells[index].classList.remove("preview-valid", "preview-invalid"));
    const nextPreview = [];
    piece.cells.forEach(([x, y]) => {
      const boardX = originX + x;
      const boardY = originY + y;
      if (boardX < 0 || boardY < 0 || boardX >= 9 || boardY >= 9) return;
      const index = Core.indexOfCell(boardX, boardY);
      game.boardCells[index].classList.add(valid ? "preview-valid" : "preview-invalid");
      nextPreview.push(index);
    });
    game.previewIndices = nextPreview;
  }

  function clearDrag() {
    if (!game.drag) return;
    game.drag.slot?.classList.remove("is-dragging");
    elements.dragGhost.classList.remove("is-active");
    elements.dragGhost.innerHTML = "";
    game.previewIndices.forEach((index) => game.boardCells[index].classList.remove("preview-valid", "preview-invalid"));
    game.previewIndices = [];
    game.pendingPointer = null;
    if (game.dragFrame) cancelAnimationFrame(game.dragFrame);
    game.dragFrame = 0;
    game.drag = null;
  }

  function endDrag(event) {
    if (!game.drag) return;
    if (event) processDragPosition(event.clientX, event.clientY);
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
    renderBoard(result.placed);
    sound.play("place");
    haptic(24);
    spawnParticles(result.placed, piece.color, 1);
    const placementScore = Core.scorePlacement(result.placed.length);
    addScore(placementScore);
    showScoreFeedback({ placement: placementScore, placed: result.placed });
    const lineCount = result.lines.rows.length + result.lines.columns.length;
    if (lineCount) {
      await resolveClear(result, lineCount, placementScore);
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

  async function resolveClear(result, lineCount, placementScore) {
    game.combo += 1;
    game.bestCombo = Math.max(game.bestCombo, game.combo);
    game.streak += 1;
    game.streakExpires = performance.now() + STREAK_WINDOW;
    if (lineCount > 1) game.multiClears += 1;
    const scoring = Core.scoreClear(lineCount, game.streak, game.combo);
    result.clearIndices.forEach((index) => game.boardCells[index].classList.add("clearing"));
    elements.boardFlash.getAnimations().forEach((animation) => animation.cancel());
    elements.boardFlash.animate?.([
      { opacity: 0 },
      { opacity: 1, offset: .3 },
      { opacity: 0 }
    ], { duration: performanceProfile.mobile ? 340 : 450, easing: "ease-out" });
    spawnParticles(result.clearIndices, null, Math.min(2.2, 1 + lineCount * .25));
    showScoreFeedback({ placement: placementScore, clear: scoring, lineCount, streak: game.streak, combo: game.combo, placed: result.placed });
    if (lineCount > 1 && !data.settings.reducedMotion && performanceProfile.shakeScale) {
      const shake = 3 * performanceProfile.shakeScale;
      elements.gameStage.closest(".game-screen").animate?.([
        { transform: "translateX(0)" },
        { transform: `translateX(${-shake}px)` },
        { transform: `translateX(${shake}px)` },
        { transform: "translateX(0)" }
      ], { duration: 240, easing: "ease-out" });
    }
    sound.play(lineCount > 1 ? "combo" : "clear", Math.min(1.3, .85 + lineCount * .12));
    haptic(lineCount > 1 ? [28, 35, 42] : 38);
    await wait(data.settings.reducedMotion ? 40 : 360);
    game.board = Core.clearCells(game.board, result.clearIndices);
    game.lines += lineCount;
    data.totalLines += lineCount;
    addScore(scoring.total);
    renderBoard(result.clearIndices);
    updateStreakDisplay();
    updateHud();
  }

  function addScore(points) {
    game.score += points;
    const start = game.displayedScore;
    const target = game.score;
    const duration = data.settings.reducedMotion ? 20 : 420;
    const started = performance.now();
    if (game.scoreFrame) cancelAnimationFrame(game.scoreFrame);
    elements.scoreValue.parentElement.classList.add("is-pulsing");
    const tick = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      game.displayedScore = Math.round(start + (target - start) * eased);
      elements.scoreValue.textContent = formatNumber(game.displayedScore);
      if (progress < 1) game.scoreFrame = requestAnimationFrame(tick);
      else {
        game.scoreFrame = 0;
        game.displayedScore = target;
        elements.scoreValue.parentElement.classList.remove("is-pulsing");
      }
    };
    game.scoreFrame = requestAnimationFrame(tick);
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
      elements.newBestBadge.getAnimations().forEach((animation) => animation.cancel());
      elements.newBestBadge.animate?.([
        { opacity: 0, transform: "translateY(5px) scale(.8)" },
        { opacity: 1, transform: "none", offset: .2 },
        { opacity: 1, transform: "none", offset: .7 },
        { opacity: 0, transform: "translateY(-5px)" }
      ], { duration: 1400, easing: "cubic-bezier(.2,.8,.2,1)" });
      sound.play("best");
      haptic([20, 30, 20, 30, 50]);
      spawnParticles([4], "amber", 1.5);
    }
    saveData();
    updateHud();
  }

  function showScoreFeedback({ placement, clear = null, lineCount = 0, streak = 0, combo = 0, placed = [] }) {
    if (!game.scorePopup) {
      game.scorePopup = document.createElement("div");
      game.scorePopup.className = "score-popup";
      elements.scoreLayer.append(game.scorePopup);
    }
    const centerIndex = placed[Math.floor(placed.length / 2)] ?? 40;
    const metrics = game.boardMetrics;
    if (metrics) {
      const x = centerIndex % Core.BOARD_SIZE;
      const y = Math.floor(centerIndex / Core.BOARD_SIZE);
      game.scorePopup.style.left = `${metrics.firstLeft - metrics.boardRect.left + x * metrics.pitch + metrics.cellWidth / 2}px`;
      game.scorePopup.style.top = `${metrics.firstTop - metrics.boardRect.top + y * metrics.pitch}px`;
    }
    const rows = [`<span><small>PLACEMENT</small><b>+${formatNumber(placement)}</b></span>`];
    if (clear) {
      rows.push(`<span><small>${lineCount > 1 ? `${lineCount} LINE CLEAR` : "LINE CLEAR"}</small><b>+${formatNumber(clear.base)}</b></span>`);
      if (clear.multiBonus) rows.push(`<span><small>MULTI-LINE BONUS</small><b>+${formatNumber(clear.multiBonus)}</b></span>`);
      if (clear.streakBonus) rows.push(`<span><small>STREAK ×${streak}</small><b>+${formatNumber(clear.streakBonus)}</b></span>`);
      if (clear.comboBonus) rows.push(`<span><small>COMBO ×${combo}</small><b>+${formatNumber(clear.comboBonus)}</b></span>`);
      rows.push(`<strong><small>TOTAL</small>+${formatNumber(placement + clear.total)}</strong>`);
    }
    game.scorePopup.innerHTML = rows.join("");
    game.scorePopup.classList.toggle("is-combined", Boolean(clear));
    game.scorePopup.classList.remove("is-active");
    requestAnimationFrame(() => game.scorePopup?.classList.add("is-active"));
    window.clearTimeout(game.scorePopupTimer);
    game.scorePopupTimer = window.setTimeout(() => game.scorePopup?.classList.remove("is-active"), clear ? 1100 : 760);
  }

  function spawnParticles(indices, fixedColor, intensity = 1) {
    if (document.hidden) return;
    if (data.settings.reducedMotion) intensity *= .2;
    intensity *= performanceProfile.particleScale;
    const metrics = game.boardMetrics;
    if (!metrics) return;
    let remaining = Math.max(0, performanceProfile.particleLimit - game.activeParticles.size);
    if (!remaining) return;
    const limited = indices.slice(0, Math.min(indices.length, Math.ceil(16 * intensity)));
    limited.forEach((index, order) => {
      const count = Math.max(1, Math.floor(2 * intensity));
      for (let particleIndex = 0; particleIndex < count && remaining; particleIndex += 1) {
        const particle = game.particlePool.pop() || document.createElement("i");
        const color = fixedColor || game.board[index] || Core.COLORS[(order + particleIndex) % Core.COLORS.length];
        particle.className = "particle";
        const x = index % Core.BOARD_SIZE;
        const y = Math.floor(index / Core.BOARD_SIZE);
        particle.style.left = `${metrics.firstLeft - metrics.boardRect.left + x * metrics.pitch + metrics.cellWidth / 2}px`;
        particle.style.top = `${metrics.firstTop - metrics.boardRect.top + y * metrics.pitch + metrics.cellHeight / 2}px`;
        particle.style.setProperty("--particle-color", colorToHex(color));
        elements.particleLayer.append(particle);
        game.activeParticles.add(particle);
        remaining -= 1;
        const dx = (Math.random() - .5) * 78 * intensity;
        const dy = -18 - Math.random() * 52 * intensity;
        const animation = particle.animate([
          { transform: "translate3d(-50%, -50%, 0) scale(1)", opacity: 1 },
          { transform: `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) rotate(160deg) scale(.35)`, opacity: 0 }
        ], { duration: 520, delay: Math.random() * 45, easing: "cubic-bezier(.2,.7,.2,1)" });
        animation.onfinish = () => recycleParticle(particle);
        animation.oncancel = () => recycleParticle(particle);
      }
    });
  }

  function recycleParticle(particle) {
    if (!game.activeParticles.delete(particle)) return;
    particle.remove();
    if (game.particlePool.length < performanceProfile.particleLimit) game.particlePool.push(particle);
  }

  function colorToHex(color) {
    return { cyan: "#63efff", violet: "#a77cff", coral: "#ff6883", amber: "#ffd25d", mint: "#54e6ac", blue: "#5c9cff", pink: "#f276c6" }[color] || "#ffffff";
  }

  function updateStreakDisplay() {
    const active = game.streak > 1 && game.streakExpires > performance.now();
    elements.streakBanner.classList.toggle("is-active", active);
    elements.streakValue.textContent = `×${game.streak}`;
    if (!active) elements.streakBar.style.transform = "scaleX(0)";
    if (active && !game.streakFrame && !document.hidden) game.streakFrame = requestAnimationFrame(animateStreak);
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
    if (game.streakExpires && !game.paused && !document.hidden) game.streakFrame = requestAnimationFrame(animateStreak);
    else game.streakFrame = 0;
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
    game.pausedAt = performance.now();
    game.state = "PAUSED";
    clearDrag();
    if (game.streakFrame) cancelAnimationFrame(game.streakFrame);
    game.streakFrame = 0;
    sound.stopMusic();
    openModal("pause");
  }

  function resumeGame() {
    closeModal();
    if (game.streakExpires && game.pausedAt) game.streakExpires += performance.now() - game.pausedAt;
    game.pausedAt = 0;
    game.paused = false;
    game.state = "PLAYING";
    sound.startMusic();
    updateStreakDisplay();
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

  elements.pieceTray.addEventListener("pointerdown", (event) => {
    const slot = event.target.closest(".piece-slot");
    if (slot) beginDrag(event, slot);
  });

  document.addEventListener("pointermove", (event) => {
    if (game.drag && event.pointerId === game.drag.pointerId) {
      updateDrag(event.clientX, event.clientY);
    }
  }, { passive: true });
  document.addEventListener("pointerup", (event) => { if (game.drag && event.pointerId === game.drag.pointerId) endDrag(event); }, { passive: true });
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

  let resizeFrame = 0;
  const refreshLayoutMetrics = () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      cacheBoardMetrics();
    });
  };
  window.addEventListener("resize", refreshLayoutMetrics, { passive: true });
  window.addEventListener("orientationchange", refreshLayoutMetrics, { passive: true });

  document.addEventListener("visibilitychange", () => {
    document.body.classList.toggle("app-hidden", document.hidden);
    if (document.hidden) {
      game.activeParticles.forEach((particle) => particle.getAnimations().forEach((animation) => animation.cancel()));
      if (game.streakFrame) cancelAnimationFrame(game.streakFrame);
      game.streakFrame = 0;
      sound.stopMusic();
      if (game.state === "PLAYING") pauseGame();
      return;
    }
    cacheBoardMetrics();
    if (!game.paused) sound.startMusic();
    updateStreakDisplay();
  });
  window.addEventListener("contextmenu", (event) => { if (event.target.closest(".game-screen")) event.preventDefault(); });
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (data.settings.theme === "system") applyTheme(); });

  if (performanceProfile.mobile && !performanceProfile.lowEnd && "PerformanceObserver" in window) {
    let longTasks = 0;
    try {
      const observer = new PerformanceObserver((list) => {
        longTasks += list.getEntries().filter((entry) => entry.duration >= 80).length;
        if (longTasks >= 3) {
          enablePerformanceMode();
          observer.disconnect();
        }
      });
      observer.observe({ type: "longtask", buffered: true });
    } catch { /* Long-task detection is optional. */ }
  }

  applyTheme();
  syncSettings();
  updateHome();
  renderBoard(null, true);
  cacheBoardMetrics();
  renderTutorial();
  window.setTimeout(() => {
    showScreen("home");
    if (!data.tutorialComplete) window.setTimeout(() => { showScreen("tutorial"); game.tutorialIndex = 0; renderTutorial(); }, 500);
  }, data.settings.reducedMotion ? 100 : 1800);
})();
