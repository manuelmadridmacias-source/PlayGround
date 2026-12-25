/*
 * Tres en raya · interfaz y partida
 * X = persona, O = máquina.
 */
(function () {
  'use strict';

  const AI = window.TresEnRayaAI;
  const STORAGE_KEY = 'club-tres-en-raya-v1';
  const MAX_SCORE = 999;

  const CELL_NAMES = [
    'arriba a la izquierda', 'arriba en el centro', 'arriba a la derecha',
    'en el centro a la izquierda', 'en el centro', 'en el centro a la derecha',
    'abajo a la izquierda', 'abajo en el centro', 'abajo a la derecha'
  ];

  const DIFFICULTY_HINTS = {
    easy: 'Se le escapan las jugadas. Ideal para calentar.',
    normal: 'Juega con cabeza, pero de vez en cuando se despista.',
    impossible: 'No perdona. Tu mejor resultado posible es el empate.'
  };

  const GHOST_SVG = '<svg class="cell__ghost" viewBox="0 0 100 100" aria-hidden="true"><path d="M22 21C36 36 62 62 78 79" pathLength="1"/><path d="M78 21C63 36 38 62 22 79" pathLength="1"/></svg>';

  const MARK_SVG = {
    X: '<svg class="mark mark--x" viewBox="0 0 100 100" aria-hidden="true"><path d="M22 21C36 36 62 62 78 79" pathLength="1"/><path d="M78 21C63 36 38 62 22 79" pathLength="1"/></svg>',
    O: '<svg class="mark mark--o" viewBox="0 0 100 100" aria-hidden="true"><path d="M52 21C68 20 80 33 80 50C80 68 66 80 48 79C30 78 20 65 21 47C22 30 35 20 51 21" pathLength="1"/></svg>'
  };

  const BADGE_SVG = {
    x: '<svg class="badge-icon" viewBox="0 0 32 32"><path d="M7 7l18 18M25 7L7 25"/></svg>',
    o: '<svg class="badge-icon" viewBox="0 0 32 32"><circle cx="16" cy="16" r="9.5"/></svg>',
    star: '<svg class="badge-icon badge-icon--fill" viewBox="0 0 32 32"><path d="M16 3.2l3.7 8.3 9 .9-6.8 6 2 8.9L16 22.8 8.1 27.3l2-8.9-6.8-6 9-.9z"/></svg>',
    eq: '<svg class="badge-icon" viewBox="0 0 32 32"><path d="M8 12.5h16M8 19.5h16"/></svg>'
  };

  /* ---------- Referencias del DOM ---------- */

  const $ = function (id) { return document.getElementById(id); };

  const boardEl = $('board');
  const turnBar = $('turnBar');
  const badgeEl = $('turnBadge');
  const turnKicker = $('turnKicker');
  const turnTitleText = $('turnTitleText');
  const turnHint = $('turnHint');
  const roundLabel = $('roundLabel');
  const winLine = $('winLine');
  const winLineHalo = $('winLineHalo');
  const winLineStroke = $('winLineStroke');
  const newRoundBtn = $('newRoundBtn');
  const newRoundLabel = $('newRoundLabel');
  const difficultyHint = $('difficultyHint');
  const resetScoresBtn = $('resetScoresBtn');
  const soundToggle = $('soundToggle');
  const confettiLayer = $('confettiLayer');
  const scoreEls = {
    wins: $('scoreWins'),
    draws: $('scoreDraws'),
    losses: $('scoreLosses')
  };
  const difficultyInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="difficulty"]'));
  const starterInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="starter"]'));

  const cells = [];

  /* ---------- Preferencias y marcador ---------- */

  function readSaved() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function safeScore(value) {
    const number = Number(value);
    if (!isFinite(number)) return 0;
    return Math.min(MAX_SCORE, Math.max(0, Math.floor(number)));
  }

  const saved = readSaved();
  const savedScores = saved.scores && typeof saved.scores === 'object' ? saved.scores : {};

  const state = {
    board: [null, null, null, null, null, null, null, null, null],
    turn: 'X',
    starter: saved.starter === 'machine' ? 'machine' : 'human',
    difficulty: saved.difficulty === 'easy' || saved.difficulty === 'impossible' ? saved.difficulty : 'normal',
    sound: saved.sound !== false,
    scores: {
      wins: safeScore(savedScores.wins),
      draws: safeScore(savedScores.draws),
      losses: safeScore(savedScores.losses)
    },
    status: 'playing',
    result: null,
    round: 1
  };

  let roundToken = 0;
  let pendingTimer = null;
  let resetLabelTimer = null;
  let confettiTimer = null;

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        scores: state.scores,
        difficulty: state.difficulty,
        starter: state.starter,
        sound: state.sound
      }));
    } catch (error) {
      /* El juego sigue funcionando aunque el navegador bloquee el almacenamiento. */
    }
  }

  /* ---------- Sonido (Web Audio, sin archivos externos) ---------- */

  let audioCtx = null;
  let audioUnlocked = false;

  function unlockAudio() { audioUnlocked = true; }
  window.addEventListener('pointerdown', unlockAudio, { capture: true, once: true });
  window.addEventListener('keydown', unlockAudio, { capture: true, once: true });

  function getAudio() {
    if (!state.sound || !audioUnlocked) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      try { audioCtx = new Ctx(); } catch (error) { return null; }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function tone(freq, options) {
    const ctx = getAudio();
    if (!ctx) return;
    const opts = Object.assign({ delay: 0, duration: 0.12, type: 'sine', volume: 0.05, glide: null }, options || {});
    const start = ctx.currentTime + opts.delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(freq, start);
    if (opts.glide) {
      osc.frequency.exponentialRampToValueAtTime(opts.glide, start + opts.duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.volume), start + Math.min(0.018, opts.duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + opts.duration + 0.04);
  }

  const sfx = {
    ui: function () {
      tone(640, { duration: 0.055, type: 'triangle', volume: 0.028 });
    },
    placeX: function () {
      tone(392, { duration: 0.09, type: 'triangle', volume: 0.065, glide: 523.25 });
      tone(659.25, { delay: 0.045, duration: 0.13, type: 'sine', volume: 0.035 });
    },
    placeO: function () {
      tone(293.66, { duration: 0.11, type: 'triangle', volume: 0.065, glide: 220 });
      tone(220, { delay: 0.05, duration: 0.15, type: 'sine', volume: 0.035 });
    },
    win: function () {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (note, i) {
        tone(note, { delay: i * 0.085, duration: 0.22, type: 'triangle', volume: 0.06 });
        tone(note * 2, { delay: i * 0.085, duration: 0.16, type: 'sine', volume: 0.018 });
      });
    },
    lose: function () {
      [329.63, 277.18, 220].forEach(function (note, i) {
        tone(note, { delay: i * 0.12, duration: 0.22, type: 'triangle', volume: 0.048 });
      });
    },
    draw: function () {
      tone(392, { duration: 0.14, type: 'triangle', volume: 0.045 });
      tone(392, { delay: 0.15, duration: 0.18, type: 'triangle', volume: 0.04 });
    }
  };

  /* ---------- Tablero y render ---------- */

  function cellLabel(index, mark) {
    const name = CELL_NAMES[index];
    if (mark === 'X') return 'Casilla ' + (index + 1) + ', ' + name + ': tu X';
    if (mark === 'O') return 'Casilla ' + (index + 1) + ', ' + name + ': O de la máquina';
    return 'Casilla ' + (index + 1) + ', ' + name + ': libre';
  }

  function buildBoard() {
    for (let i = 0; i < 9; i += 1) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.dataset.index = String(i);
      cell.innerHTML = GHOST_SVG;
      cell.setAttribute('aria-label', cellLabel(i, null));
      cell.setAttribute('aria-disabled', 'false');
      cell.addEventListener('click', (function (index) {
        return function () { onCellClick(index); };
      })(i));
      boardEl.appendChild(cell);
      cells.push(cell);
    }
  }

  function clearBoard() {
    boardEl.classList.remove('has-winner', 'is-draw');
    winLine.classList.remove('is-visible');
    winLine.removeAttribute('data-winner');

    for (let i = 0; i < 9; i += 1) {
      const cell = cells[i];
      cell.className = 'cell';
      cell.innerHTML = GHOST_SVG;
      cell.setAttribute('aria-disabled', 'false');
      cell.setAttribute('aria-label', cellLabel(i, null));
    }
  }

  function formatScore(value) {
    return String(value).padStart(2, '0');
  }

  function updateScoreboard(bumpKey) {
    const labels = {
      wins: 'Tus victorias: ',
      draws: 'Empates: ',
      losses: 'Victorias de la máquina: '
    };
    Object.keys(scoreEls).forEach(function (key) {
      const el = scoreEls[key];
      const value = state.scores[key];
      el.textContent = formatScore(value);
      el.setAttribute('aria-label', labels[key] + value);
      if (bumpKey === key) {
        el.classList.remove('is-bumped');
        void el.offsetWidth;
        el.classList.add('is-bumped');
      }
    });
  }

  function updateRoundLabel() {
    roundLabel.textContent = 'Ronda ' + String(state.round).padStart(2, '0');
  }

  function updateNewRoundButton() {
    const finished = state.status === 'over';
    newRoundLabel.textContent = finished ? 'Jugar otra vez' : 'Nueva ronda';
    newRoundBtn.classList.toggle('is-ready', finished);
  }

  function getRoundView() {
    if (state.status === 'over' && state.result) {
      if (state.result.winner === 'X') {
        return {
          key: 'won', kicker: 'Fin de la ronda', title: '¡Línea! Ganaste', badge: 'star',
          hint: 'Tres X en raya. La máquina se queda con las ganas.'
        };
      }
      if (state.result.winner === 'O') {
        return {
          key: 'lost', kicker: 'Fin de la ronda', title: 'Ganó la máquina', badge: 'o',
          hint: 'Tres O en raya. La revancha es tuya.'
        };
      }
      return {
        key: 'draw', kicker: 'Fin de la ronda', title: 'Empate técnico', badge: 'eq',
        hint: 'Nadie alineó tres. ¿Jugamos otra ronda?'
      };
    }

    if (state.turn === 'X') {
      return {
        key: 'human', kicker: 'Tu turno', title: 'Elige una casilla', badge: 'x',
        hint: 'Coloca una X en un hueco libre.'
      };
    }

    return {
      key: 'machine', kicker: 'Turno de la máquina', title: 'La máquina está pensando', badge: 'o',
      hint: 'Está buscando su mejor jugada…'
    };
  }

  function renderTurnState() {
    const view = getRoundView();
    const finished = state.status === 'over';
    const playable = !finished && state.turn === 'X';

    turnBar.dataset.state = view.key;
    turnBar.classList.toggle('is-thinking', view.key === 'machine');
    turnKicker.textContent = view.kicker;
    turnTitleText.textContent = view.title;
    turnHint.textContent = view.hint;
    badgeEl.innerHTML = BADGE_SVG[view.badge];

    boardEl.dataset.turn = finished ? 'over' : (state.turn === 'X' ? 'human' : 'machine');

    for (let i = 0; i < 9; i += 1) {
      const blocked = state.board[i] !== null || !playable;
      cells[i].setAttribute('aria-disabled', blocked ? 'true' : 'false');
    }
  }

  function updateDifficultyHint(animate) {
    difficultyHint.textContent = DIFFICULTY_HINTS[state.difficulty];
    if (animate) {
      difficultyHint.classList.remove('is-swapping');
      void difficultyHint.offsetWidth;
      difficultyHint.classList.add('is-swapping');
    }
  }

  function syncSoundButton() {
    soundToggle.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    soundToggle.setAttribute('aria-label', state.sound
      ? 'Sonido activado. Pulsa para desactivarlo.'
      : 'Sonido desactivado. Pulsa para activarlo.');
  }

  function syncControls() {
    difficultyInputs.forEach(function (input) {
      input.checked = input.value === state.difficulty;
    });
    starterInputs.forEach(function (input) {
      input.checked = input.value === state.starter;
    });
    syncSoundButton();
    updateDifficultyHint(false);
  }

  /* ---------- Línea ganadora ---------- */

  function showWinLine(line, winner) {
    const centres = [16.6667, 50, 83.3333];
    const first = line[0];
    const last = line[2];
    const x1c = centres[first % 3];
    const y1c = centres[Math.floor(first / 3)];
    const x2c = centres[last % 3];
    const y2c = centres[Math.floor(last / 3)];
    const dx = x2c - x1c;
    const dy = y2c - y1c;
    const length = Math.sqrt(dx * dx + dy * dy) || 1;
    const extension = 7.2;
    const coords = {
      x1: (x1c - (dx / length) * extension).toFixed(2),
      y1: (y1c - (dy / length) * extension).toFixed(2),
      x2: (x2c + (dx / length) * extension).toFixed(2),
      y2: (y2c + (dy / length) * extension).toFixed(2)
    };

    [winLineHalo, winLineStroke].forEach(function (lineEl) {
      lineEl.setAttribute('x1', coords.x1);
      lineEl.setAttribute('y1', coords.y1);
      lineEl.setAttribute('x2', coords.x2);
      lineEl.setAttribute('y2', coords.y2);
    });

    winLine.dataset.winner = winner;
    // Forzamos un reflujo para que la animación de trazo empiece desde cero.
    void winLine.getBoundingClientRect();
    winLine.classList.add('is-visible');
  }

  /* ---------- Confeti ---------- */

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function launchConfetti() {
    if (!confettiLayer || prefersReducedMotion()) return;

    if (confettiTimer) window.clearTimeout(confettiTimer);
    confettiLayer.innerHTML = '';

    const rect = boardEl.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height * 0.42;
    const colors = ['#E8553D', '#0F7C77', '#F4B83F', '#1B2A41', '#FBF6EC', '#E8553D', '#F4B83F'];
    const count = window.innerWidth < 600 ? 38 : 56;
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < count; i += 1) {
      const piece = document.createElement('i');
      const angle = (-165 + Math.random() * 150) * Math.PI / 180;
      const force = 110 + Math.random() * (window.innerWidth < 600 ? 160 : 250);
      const dx = Math.cos(angle) * force;
      const dy = Math.sin(angle) * force - 40;
      const round = Math.random() < 0.28;
      const width = 7 + Math.random() * 6;
      const height = round ? width : 10 + Math.random() * 9;

      piece.className = 'confetti';
      piece.style.left = originX.toFixed(1) + 'px';
      piece.style.top = originY.toFixed(1) + 'px';
      piece.style.width = width.toFixed(1) + 'px';
      piece.style.height = height.toFixed(1) + 'px';
      piece.style.borderRadius = round ? '50%' : '2px';
      piece.style.background = colors[i % colors.length];
      piece.style.setProperty('--mx', (dx * 0.55).toFixed(1) + 'px');
      piece.style.setProperty('--my', dy.toFixed(1) + 'px');
      piece.style.setProperty('--mr', Math.round((Math.random() - 0.5) * 260) + 'deg');
      piece.style.setProperty('--ex', (dx * 1.12).toFixed(1) + 'px');
      piece.style.setProperty('--ey', (dy + 300 + Math.random() * 190).toFixed(1) + 'px');
      piece.style.setProperty('--er', Math.round((Math.random() - 0.5) * 980) + 'deg');
      piece.style.animationDelay = Math.round(Math.random() * 130) + 'ms';
      fragment.appendChild(piece);
    }

    confettiLayer.appendChild(fragment);
    confettiTimer = window.setTimeout(function () {
      confettiLayer.innerHTML = '';
      confettiTimer = null;
    }, 2100);
  }

  /* ---------- Desarrollo de la partida ---------- */

  function makeMove(index, mark) {
    state.board[index] = mark;
    const cell = cells[index];
    cell.classList.add('is-filled');
    cell.innerHTML = MARK_SVG[mark];
    cell.setAttribute('aria-disabled', 'true');
    cell.setAttribute('aria-label', cellLabel(index, mark));

    if (mark === 'X') sfx.placeX();
    else sfx.placeO();

    const outcome = AI.getOutcome(state.board);
    if (outcome) {
      finishRound(outcome);
      return;
    }

    state.turn = mark === 'X' ? 'O' : 'X';
    renderTurnState();

    if (state.turn === 'O') queueMachineMove();
  }

  function onCellClick(index) {
    if (state.status !== 'playing' || state.turn !== 'X') return;
    if (state.board[index] !== null) return;
    makeMove(index, 'X');
  }

  function queueMachineMove() {
    if (pendingTimer) window.clearTimeout(pendingTimer);
    const token = roundToken;
    const delay = 540 + Math.round(Math.random() * 220);

    pendingTimer = window.setTimeout(function () {
      pendingTimer = null;
      if (token !== roundToken || state.status !== 'playing' || state.turn !== 'O') return;

      let move = AI.chooseMove(state.board, state.difficulty, Math.random);
      if (move === null || move === undefined || state.board[move] !== null) {
        move = state.board.indexOf(null);
      }
      if (move === -1) return;
      makeMove(move, 'O');
    }, delay);
  }

  function finishRound(outcome) {
    state.status = 'over';
    state.result = outcome;
    state.turn = null;

    let bumpKey;
    if (outcome.winner === 'X') {
      state.scores.wins = Math.min(MAX_SCORE, state.scores.wins + 1);
      bumpKey = 'wins';
    } else if (outcome.winner === 'O') {
      state.scores.losses = Math.min(MAX_SCORE, state.scores.losses + 1);
      bumpKey = 'losses';
    } else {
      state.scores.draws = Math.min(MAX_SCORE, state.scores.draws + 1);
      bumpKey = 'draws';
    }

    persist();
    updateScoreboard(bumpKey);

    if (outcome.winner) {
      outcome.line.forEach(function (index) {
        cells[index].classList.add('is-winning');
      });
      boardEl.classList.add('has-winner');
      showWinLine(outcome.line, outcome.winner);
    } else {
      boardEl.classList.add('is-draw');
    }

    updateNewRoundButton();
    renderTurnState();

    if (outcome.winner === 'X') {
      sfx.win();
      launchConfetti();
    } else if (outcome.winner === 'O') {
      sfx.lose();
    } else {
      sfx.draw();
    }
  }

  function startRound(options) {
    const opts = Object.assign({ advanceRound: true }, options || {});

    roundToken += 1;
    if (pendingTimer) {
      window.clearTimeout(pendingTimer);
      pendingTimer = null;
    }

    if (opts.advanceRound) state.round += 1;

    state.board = [null, null, null, null, null, null, null, null, null];
    state.result = null;
    state.status = 'playing';
    state.turn = state.starter === 'human' ? 'X' : 'O';

    clearBoard();
    updateRoundLabel();
    updateNewRoundButton();
    renderTurnState();

    if (state.turn === 'O') queueMachineMove();
  }

  /* ---------- Eventos ---------- */

  newRoundBtn.addEventListener('click', function () {
    sfx.ui();
    startRound({ advanceRound: true });
  });

  difficultyInputs.forEach(function (input) {
    input.addEventListener('change', function () {
      if (!input.checked) return;
      state.difficulty = input.value;
      persist();
      updateDifficultyHint(true);
      sfx.ui();
    });
  });

  starterInputs.forEach(function (input) {
    input.addEventListener('change', function () {
      if (!input.checked) return;
      state.starter = input.value;
      persist();
      sfx.ui();
      startRound({ advanceRound: true });
    });
  });

  soundToggle.addEventListener('click', function () {
    if (state.sound) {
      sfx.ui();
      state.sound = false;
    } else {
      state.sound = true;
      sfx.ui();
    }
    persist();
    syncSoundButton();
  });

  resetScoresBtn.addEventListener('click', function () {
    state.scores = { wins: 0, draws: 0, losses: 0 };
    persist();
    updateScoreboard();
    sfx.ui();

    resetScoresBtn.textContent = 'Marcador a cero';
    if (resetLabelTimer) window.clearTimeout(resetLabelTimer);
    resetLabelTimer = window.setTimeout(function () {
      resetScoresBtn.textContent = 'Borrar marcador';
      resetLabelTimer = null;
    }, 1600);
  });

  boardEl.addEventListener('keydown', function (event) {
    const key = event.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown') return;
    const target = event.target && event.target.closest ? event.target.closest('.cell') : null;
    if (!target) return;

    event.preventDefault();
    const current = Number(target.dataset.index);
    let row = Math.floor(current / 3);
    let col = current % 3;
    if (key === 'ArrowLeft') col = (col + 2) % 3;
    if (key === 'ArrowRight') col = (col + 1) % 3;
    if (key === 'ArrowUp') row = (row + 2) % 3;
    if (key === 'ArrowDown') row = (row + 1) % 3;
    cells[row * 3 + col].focus();
  });

  /* ---------- Arranque ---------- */

  buildBoard();
  syncControls();
  updateScoreboard();
  startRound({ advanceRound: false });
})();
