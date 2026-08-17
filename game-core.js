(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.PuzzleBlastCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BOARD_SIZE = 9;
  const COLORS = ["cyan", "violet", "coral", "amber", "mint", "blue", "pink"];
  const SCORE_CONFIG = Object.freeze({
    PLACEMENT_SCORE_PER_BLOCK: 100,
    PAIR_SCORE: 500,
    LINE_CLEAR_SCORE: 500,
    MULTI_LINE_BONUS: 250,
    STREAK_MULTIPLIER: 0.25,
    STREAK_MULTIPLIER_CAP: 1.5,
    COMBO_BONUS: 150
  });

  const SHAPES = [
    { id: "dot", cells: [[0, 0]], weight: 9, tier: 1 },
    { id: "h2", cells: [[0, 0], [1, 0]], weight: 8, tier: 1 },
    { id: "v2", cells: [[0, 0], [0, 1]], weight: 8, tier: 1 },
    { id: "h3", cells: [[0, 0], [1, 0], [2, 0]], weight: 7, tier: 1 },
    { id: "v3", cells: [[0, 0], [0, 1], [0, 2]], weight: 7, tier: 1 },
    { id: "h4", cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 4, tier: 2 },
    { id: "v4", cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 4, tier: 2 },
    { id: "h5", cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], weight: 2, tier: 3 },
    { id: "v5", cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], weight: 2, tier: 3 },
    { id: "square", cells: [[0, 0], [1, 0], [0, 1], [1, 1]], weight: 6, tier: 2 },
    { id: "corner", cells: [[0, 0], [1, 0], [0, 1]], weight: 7, tier: 1 },
    { id: "corner-r", cells: [[0, 0], [1, 0], [1, 1]], weight: 7, tier: 1 },
    { id: "corner-b", cells: [[0, 0], [0, 1], [1, 1]], weight: 6, tier: 1 },
    { id: "corner-br", cells: [[1, 0], [0, 1], [1, 1]], weight: 6, tier: 1 },
    { id: "l4", cells: [[0, 0], [0, 1], [0, 2], [1, 2]], weight: 4, tier: 2 },
    { id: "l4-r", cells: [[1, 0], [1, 1], [0, 2], [1, 2]], weight: 4, tier: 2 },
    { id: "t4", cells: [[0, 0], [1, 0], [2, 0], [1, 1]], weight: 4, tier: 2 },
    { id: "t4-r", cells: [[1, 0], [0, 1], [1, 1], [2, 1]], weight: 4, tier: 2 },
    { id: "z4", cells: [[0, 0], [1, 0], [1, 1], [2, 1]], weight: 3, tier: 2 },
    { id: "s4", cells: [[1, 0], [2, 0], [0, 1], [1, 1]], weight: 3, tier: 2 },
    { id: "plus", cells: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]], weight: 2, tier: 3 },
    { id: "stairs", cells: [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]], weight: 2, tier: 3 },
    { id: "u5", cells: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]], weight: 2, tier: 3 },
    { id: "p5", cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]], weight: 2, tier: 3 },
    { id: "zig5", cells: [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]], weight: 2, tier: 3 }
  ].map((shape) => ({ ...shape, width: Math.max(...shape.cells.map((cell) => cell[0])) + 1, height: Math.max(...shape.cells.map((cell) => cell[1])) + 1 }));

  function createBoard(fill = null) {
    return Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => fill);
  }

  function indexOfCell(x, y) {
    return y * BOARD_SIZE + x;
  }

  function canPlace(board, shape, originX, originY) {
    return shape.cells.every(([x, y]) => {
      const boardX = originX + x;
      const boardY = originY + y;
      return boardX >= 0 && boardY >= 0 && boardX < BOARD_SIZE && boardY < BOARD_SIZE && !board[indexOfCell(boardX, boardY)];
    });
  }

  function findPlacements(board, shape) {
    const placements = [];
    for (let y = 0; y <= BOARD_SIZE - shape.height; y += 1) {
      for (let x = 0; x <= BOARD_SIZE - shape.width; x += 1) {
        if (canPlace(board, shape, x, y)) placements.push({ x, y });
      }
    }
    return placements;
  }

  function hasPlacement(board, shape) {
    for (let y = 0; y <= BOARD_SIZE - shape.height; y += 1) {
      for (let x = 0; x <= BOARD_SIZE - shape.width; x += 1) {
        if (canPlace(board, shape, x, y)) return true;
      }
    }
    return false;
  }

  function hasAnyMove(board, pieces) {
    return pieces.some((piece) => hasPlacement(board, piece));
  }

  function getCompletedLines(board, candidateRows = null, candidateColumns = null) {
    const rows = [];
    const columns = [];
    const rowsToCheck = candidateRows || Array.from({ length: BOARD_SIZE }, (_, index) => index);
    const columnsToCheck = candidateColumns || Array.from({ length: BOARD_SIZE }, (_, index) => index);
    for (const y of rowsToCheck) {
      let complete = true;
      for (let x = 0; x < BOARD_SIZE; x += 1) {
        if (!board[indexOfCell(x, y)]) { complete = false; break; }
      }
      if (complete) rows.push(y);
    }
    for (const x of columnsToCheck) {
      let complete = true;
      for (let y = 0; y < BOARD_SIZE; y += 1) {
        if (!board[indexOfCell(x, y)]) { complete = false; break; }
      }
      if (complete) columns.push(x);
    }
    return { rows, columns };
  }

  function placePiece(board, piece, originX, originY) {
    if (!canPlace(board, piece, originX, originY)) return null;
    const nextBoard = board.slice();
    const placed = [];
    const touchedRows = new Set();
    const touchedColumns = new Set();
    piece.cells.forEach(([x, y]) => {
      const boardX = originX + x;
      const boardY = originY + y;
      const index = indexOfCell(boardX, boardY);
      nextBoard[index] = piece.color;
      placed.push(index);
      touchedRows.add(boardY);
      touchedColumns.add(boardX);
    });
    const lines = getCompletedLines(nextBoard, touchedRows, touchedColumns);
    const clearSet = new Set();
    lines.rows.forEach((row) => {
      for (let x = 0; x < BOARD_SIZE; x += 1) clearSet.add(indexOfCell(x, row));
    });
    lines.columns.forEach((column) => {
      for (let y = 0; y < BOARD_SIZE; y += 1) clearSet.add(indexOfCell(column, y));
    });
    return { board: nextBoard, placed, lines, clearIndices: [...clearSet] };
  }

  function clearCells(board, indices) {
    const nextBoard = board.slice();
    indices.forEach((index) => { nextBoard[index] = null; });
    return nextBoard;
  }

  function mulberry32(seed) {
    let value = seed >>> 0;
    return function random() {
      value += 0x6D2B79F5;
      let result = value;
      result = Math.imul(result ^ (result >>> 15), result | 1);
      result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(input) {
    let hash = 2166136261;
    String(input).split("").forEach((character) => {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    });
    return hash >>> 0;
  }

  function weightedChoice(items, random = Math.random) {
    const total = items.reduce((sum, item) => sum + item.score, 0);
    let target = random() * total;
    for (const item of items) {
      target -= item.score;
      if (target <= 0) return item.value;
    }
    return items[items.length - 1].value;
  }

  function generatePiece(board, options = {}) {
    const random = options.random || Math.random;
    const recent = options.recent || [];
    const level = options.level || 1;
    const occupancy = board.filter(Boolean).length / board.length;
    const maxTier = level < 8 ? 2 : 3;
    const candidates = SHAPES.filter((shape) => shape.tier <= maxTier || random() < Math.min(0.35, level / 300)).map((shape) => {
      const fits = findPlacements(board, shape).length;
      const repeated = recent.filter((id) => id === shape.id).length;
      const rescueBoost = occupancy > 0.62 && shape.cells.length <= 3 ? 3.5 : 1;
      const fitScore = fits ? Math.min(3, 0.5 + fits / 10) : 0.08;
      const repeatPenalty = repeated ? 0.22 / repeated : 1;
      return { value: shape, score: shape.weight * rescueBoost * fitScore * repeatPenalty };
    });
    const shape = weightedChoice(candidates, random);
    return { ...shape, cells: shape.cells.map((cell) => cell.slice()), color: COLORS[Math.floor(random() * COLORS.length)] };
  }

  function generateTray(board, options = {}) {
    const random = options.random || Math.random;
    const recent = [...(options.recent || [])];
    const pieces = [];
    for (let index = 0; index < 3; index += 1) {
      const piece = generatePiece(board, { ...options, random, recent });
      pieces.push(piece);
      recent.push(piece.id);
    }
    if (!hasAnyMove(board, pieces)) {
      const rescuers = SHAPES.filter((shape) => findPlacements(board, shape).length > 0);
      if (rescuers.length) {
        const shape = rescuers.sort((a, b) => a.cells.length - b.cells.length)[0];
        pieces[Math.floor(random() * 3)] = { ...shape, cells: shape.cells.map((cell) => cell.slice()), color: COLORS[Math.floor(random() * COLORS.length)] };
      }
    }
    return pieces;
  }

  function scorePlacement(blockCount) {
    const normalizedCount = Number.isFinite(blockCount) ? Math.max(0, Math.floor(blockCount)) : 0;
    return normalizedCount * SCORE_CONFIG.PLACEMENT_SCORE_PER_BLOCK;
  }

  function scoreClear(lineCount, streak, combo) {
    if (!lineCount) return { total: 0, base: 0, multiBonus: 0, streakBonus: 0, comboBonus: 0 };
    const base = lineCount * SCORE_CONFIG.LINE_CLEAR_SCORE;
    const multiBonus = lineCount > 1 ? (lineCount - 1) * SCORE_CONFIG.MULTI_LINE_BONUS : 0;
    const streakBonus = Math.round(base * Math.min(SCORE_CONFIG.STREAK_MULTIPLIER_CAP, Math.max(0, streak - 1) * SCORE_CONFIG.STREAK_MULTIPLIER));
    const comboBonus = combo > 1 ? (combo - 1) * SCORE_CONFIG.COMBO_BONUS : 0;
    return { base, multiBonus, streakBonus, comboBonus, total: base + multiBonus + streakBonus + comboBonus };
  }

  function rankedDifficulty(level) {
    return Math.min(1, Math.log2(Math.max(1, level)) / 10);
  }

  function generateObjective(level) {
    const random = mulberry32(hashSeed(`objective-${level}`));
    const difficulty = rankedDifficulty(level);
    const types = level < 4 ? ["lines", "score"] : level < 12 ? ["lines", "score", "combo"] : ["lines", "score", "combo", "multi"];
    const type = types[Math.floor(random() * types.length)];
    if (type === "lines") {
      const target = Math.max(3, Math.round(3 + level * 0.32 + difficulty * 7));
      return { type, target, label: `Clear ${target} lines` };
    }
    if (type === "score") {
      const target = Math.round((1500 + level * 260 + difficulty * 4500) / 500) * 500;
      return { type, target, label: `Score ${target.toLocaleString()} points` };
    }
    if (type === "combo") {
      const target = Math.min(10, 2 + Math.floor(level / 12));
      return { type, target, label: `Reach combo ×${target}` };
    }
    const target = Math.min(8, 1 + Math.floor(level / 18));
    return { type, target, label: `Make ${target} multi-line clears` };
  }

  function generateRankedBoard(level) {
    if (level <= 1) return createBoard();
    const random = mulberry32(hashSeed(`board-${level}`));
    const difficulty = rankedDifficulty(level);
    const target = Math.min(30, Math.floor(2 + difficulty * 22 + Math.log2(level)));
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const board = createBoard();
      const protectedRow = Math.floor(random() * BOARD_SIZE);
      const protectedColumn = Math.floor(random() * BOARD_SIZE);
      let filled = 0;
      while (filled < target) {
        const x = Math.floor(random() * BOARD_SIZE);
        const y = Math.floor(random() * BOARD_SIZE);
        const index = indexOfCell(x, y);
        if (board[index] || (x === protectedColumn && y === protectedRow)) continue;
        const rowCount = Array.from({ length: BOARD_SIZE }, (_, cellX) => board[indexOfCell(cellX, y)]).filter(Boolean).length;
        const columnCount = Array.from({ length: BOARD_SIZE }, (_, cellY) => board[indexOfCell(x, cellY)]).filter(Boolean).length;
        if (rowCount >= 7 || columnCount >= 7) continue;
        board[index] = COLORS[Math.floor(random() * COLORS.length)];
        filled += 1;
      }
      const tray = generateTray(board, { random, level });
      if (hasAnyMove(board, tray) && tray.filter((piece) => findPlacements(board, piece).length > 2).length >= 2) return board;
    }
    return createBoard();
  }

  function objectiveProgress(objective, stats) {
    if (objective.type === "lines") return stats.lines;
    if (objective.type === "score") return stats.score;
    if (objective.type === "combo") return stats.bestCombo;
    if (objective.type === "multi") return stats.multiClears;
    return 0;
  }

  return {
    BOARD_SIZE, COLORS, SCORE_CONFIG, SHAPES, createBoard, indexOfCell, canPlace, findPlacements, hasPlacement, hasAnyMove,
    getCompletedLines, placePiece, clearCells, mulberry32, hashSeed, generatePiece, generateTray,
    scorePlacement, scoreClear, generateObjective, generateRankedBoard, objectiveProgress, rankedDifficulty
  };
});
