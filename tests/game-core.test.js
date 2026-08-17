const assert = require("node:assert/strict");
const Core = require("../game-core.js");

const color = "cyan";
const shape = (id) => ({ ...Core.SHAPES.find((item) => item.id === id), color });

function fillRow(board, row, except = []) {
  for (let x = 0; x < 9; x += 1) if (!except.includes(x)) board[Core.indexOfCell(x, row)] = color;
}

function fillColumn(board, column, except = []) {
  for (let y = 0; y < 9; y += 1) if (!except.includes(y)) board[Core.indexOfCell(column, y)] = color;
}

{
  const board = Core.createBoard();
  const result = Core.placePiece(board, shape("dot"), 4, 4);
  assert.equal(result.board[Core.indexOfCell(4, 4)], color, "single block places");
  assert.equal(board[Core.indexOfCell(4, 4)], null, "placement is immutable");
}

{
  const board = Core.createBoard();
  board[0] = color;
  assert.equal(Core.canPlace(board, shape("dot"), 0, 0), false, "occupied collision rejects");
  assert.equal(Core.canPlace(board, shape("h3"), 8, 0), false, "right boundary rejects");
  assert.equal(Core.canPlace(board, shape("v3"), 0, 8), false, "bottom boundary rejects");
  assert.equal(Core.placePiece(board, shape("dot"), 0, 0), null, "invalid placement returns null");
}

{
  const board = Core.createBoard();
  fillRow(board, 2, [8]);
  const result = Core.placePiece(board, shape("dot"), 8, 2);
  assert.deepEqual(result.lines.rows, [2], "horizontal line detects");
  assert.equal(result.clearIndices.length, 9, "horizontal clear has nine unique cells");
}

{
  const board = Core.createBoard();
  fillColumn(board, 5, [8]);
  const result = Core.placePiece(board, shape("dot"), 5, 8);
  assert.deepEqual(result.lines.columns, [5], "vertical line detects");
}

{
  const board = Core.createBoard();
  fillRow(board, 4, [4]);
  fillColumn(board, 4, [4]);
  const result = Core.placePiece(board, shape("dot"), 4, 4);
  assert.deepEqual(result.lines.rows, [4], "cross row detects");
  assert.deepEqual(result.lines.columns, [4], "cross column detects");
  assert.equal(result.clearIndices.length, 17, "intersection clears once");
  assert.equal(Core.clearCells(result.board, result.clearIndices).filter(Boolean).length, 0, "clear removes full cross");
}

{
  const board = Core.createBoard();
  fillRow(board, 0, [8]);
  fillRow(board, 1, [8]);
  const result = Core.placePiece(board, shape("v2"), 8, 0);
  assert.deepEqual(result.lines.rows, [0, 1], "multiple horizontal lines clear together");
}

{
  const board = Core.createBoard();
  fillColumn(board, 0, [8]);
  fillColumn(board, 1, [8]);
  const result = Core.placePiece(board, shape("h2"), 0, 8);
  assert.deepEqual(result.lines.columns, [0, 1], "multiple vertical lines clear together");
}

{
  assert.equal(Core.SCORE_CONFIG.PLACEMENT_SCORE_PER_BLOCK, 100, "placement score is centrally configured");
  assert.equal(Core.scorePlacement(1), 100, "single block placement scores 100");
  assert.equal(Core.scorePlacement(5), 500, "placement score counts individual piece cells");
  assert.equal(Core.scorePlacement(8), 800, "large pieces score every placed block");
  assert.equal(Core.scorePlacement(Number.NaN), 0, "invalid placement counts cannot corrupt the score");
}

{
  const scoring = Core.scoreClear(1, 1, 1);
  assert.equal(scoring.total, 500, "single clear base score is 500");
  assert.ok(Core.scoreClear(2, 2, 2).total > 1000, "multi clear and streak earn a transparent bonus");
}

{
  const board = Core.createBoard(color);
  board[Core.indexOfCell(7, 7)] = null;
  const tray = Core.generateTray(board, { random: Core.mulberry32(9), level: 500 });
  assert.equal(Core.hasAnyMove(board, tray), true, "fair tray includes a legal rescue piece");
  assert.equal(Core.hasAnyMove(board, [shape("square")]), false, "game over detection rejects impossible tray");
}

{
  [1, 2, 10, 50, 300, 10000].forEach((level) => {
    const first = Core.generateRankedBoard(level);
    const second = Core.generateRankedBoard(level);
    assert.deepEqual(first, second, `ranked level ${level} is deterministic`);
    const tray = Core.generateTray(first, { random: Core.mulberry32(level), level });
    assert.equal(Core.hasAnyMove(first, tray), true, `ranked level ${level} starts playable`);
    const objective = Core.generateObjective(level);
    assert.ok(objective.target > 0 && objective.label, `ranked level ${level} has a valid objective`);
  });
}

console.log("Puzzle Blast core tests passed.");
