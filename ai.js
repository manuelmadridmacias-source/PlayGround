/*
 * Tres en raya · lógica de la máquina
 * X = persona, O = máquina.
 * Funciones puras, sin dependencias del DOM. Se puede cargar en el navegador
 * (window.TresEnRayaAI) o en Node (require('./ai.js')) para probarla.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TresEnRayaAI = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HUMAN = 'X';
  const MACHINE = 'O';
  const EMPTY = null;
  const SYMBOLS = [HUMAN, MACHINE];

  const LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // filas
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // columnas
    [0, 4, 8], [2, 4, 6]             // diagonales
  ];

  function emptyCells(board) {
    const result = [];
    for (let i = 0; i < 9; i += 1) {
      if (board[i] === EMPTY || board[i] === undefined) result.push(i);
    }
    return result;
  }

  /**
   * Devuelve null si la partida sigue, o { winner, line, draw } si ha terminado.
   * winner es 'X', 'O' o null (en empate).
   */
  function getOutcome(board) {
    for (let i = 0; i < LINES.length; i += 1) {
      const line = LINES[i];
      const mark = board[line[0]];
      if (mark && mark === board[line[1]] && mark === board[line[2]]) {
        return { winner: mark, line: line.slice(), draw: false };
      }
    }
    if (emptyCells(board).length === 0) {
      return { winner: null, line: null, draw: true };
    }
    return null;
  }

  /** ¿Colocar `mark` en `index` completa una línea? */
  function createsWin(board, index, mark) {
    for (let i = 0; i < LINES.length; i += 1) {
      const line = LINES[i];
      if (line.indexOf(index) === -1) continue;
      let complete = true;
      for (let j = 0; j < line.length; j += 1) {
        const cell = line[j];
        const value = cell === index ? mark : board[cell];
        if (value !== mark) { complete = false; break; }
      }
      if (complete) return true;
    }
    return false;
  }

  function winningMoves(board, mark) {
    return emptyCells(board).filter(function (index) {
      return createsWin(board, index, mark);
    });
  }

  /**
   * Minimax con profundidad: la máquina prefiere ganar cuanto antes y
   * perder cuanto más tarde. Puntuación desde el punto de vista de O.
   */
  function solve(board, player, depth, memo) {
    const outcome = getOutcome(board);
    if (outcome) {
      if (outcome.winner === MACHINE) return 10 - depth;
      if (outcome.winner === HUMAN) return depth - 10;
      return 0;
    }

    const key = board.map(function (cell) { return cell || '-'; }).join('') + player;
    if (memo && Object.prototype.hasOwnProperty.call(memo, key)) return memo[key];

    const maximizing = player === MACHINE;
    let best = maximizing ? -Infinity : Infinity;
    const next = player === MACHINE ? HUMAN : MACHINE;
    const options = emptyCells(board);

    for (let i = 0; i < options.length; i += 1) {
      const index = options[i];
      board[index] = player;
      const score = solve(board, next, depth + 1, memo);
      board[index] = EMPTY;
      if (maximizing) {
        if (score > best) best = score;
      } else if (score < best) {
        best = score;
      }
    }

    if (memo) memo[key] = best;
    return best;
  }

  /**
   * Puntúa todas las casillas libres para `player` (por defecto O) y devuelve
   * { moves: [{ index, score }], best: [...], worstScore }.
   */
  function rankMoves(board, player) {
    const current = player || MACHINE;
    const other = current === MACHINE ? HUMAN : MACHINE;
    const memo = {};
    const maximize = current === MACHINE;
    const moves = [];

    for (let i = 0; i < 9; i += 1) {
      if (board[i] !== EMPTY && board[i] !== undefined) continue;
      board[i] = current;
      const score = solve(board, other, 1, memo);
      board[i] = EMPTY;
      moves.push({ index: i, score: score });
    }

    if (moves.length === 0) return { moves: [], best: [] };

    let extreme = moves[0].score;
    for (let i = 1; i < moves.length; i += 1) {
      if (maximize ? moves[i].score > extreme : moves[i].score < extreme) {
        extreme = moves[i].score;
      }
    }

    return {
      moves: moves,
      best: moves.filter(function (move) { return move.score === extreme; }),
      extreme: extreme
    };
  }

  function pick(list, rng) {
    if (!list.length) return null;
    const roll = Math.min(0.999999999, Math.max(0, Number(rng()) || 0));
    return list[Math.floor(roll * list.length)];
  }

  function normalizeDifficulty(value) {
    return value === 'easy' || value === 'impossible' ? value : 'normal';
  }

  /**
   * Elige la casilla de la máquina (O).
   * - easy: se despista a menudo; a veces bloquea o juega bien.
   * - normal: juega casi siempre de forma óptima, con despistes ocasionales.
   * - impossible: minimax perfecto; nunca pierde.
   */
  function chooseMove(board, difficulty, rng) {
    const random = typeof rng === 'function' ? rng : Math.random;
    const level = normalizeDifficulty(difficulty);
    if (getOutcome(board)) return null;

    const empties = emptyCells(board);
    if (!empties.length) return null;

    function bestIndexes() {
      return rankMoves(board, MACHINE).best.map(function (move) { return move.index; });
    }

    if (level === 'impossible') {
      return pick(bestIndexes(), random);
    }

    const winning = winningMoves(board, MACHINE);
    const blocking = winningMoves(board, HUMAN);

    if (level === 'easy') {
      if (winning.length && random() < 0.55) return pick(winning, random);
      if (blocking.length && random() < 0.12) return pick(blocking, random);
      if (random() < 0.05) return pick(bestIndexes(), random);
      return pick(empties, random);
    }

    // normal: casi siempre óptima, con algún despiste
    if (random() < 0.65) return pick(bestIndexes(), random);
    return pick(empties, random);
  }

  return {
    HUMAN: HUMAN,
    MACHINE: MACHINE,
    EMPTY: EMPTY,
    SYMBOLS: SYMBOLS,
    LINES: LINES,
    emptyCells: emptyCells,
    getOutcome: getOutcome,
    createsWin: createsWin,
    winningMoves: winningMoves,
    rankMoves: rankMoves,
    chooseMove: chooseMove
  };
});
