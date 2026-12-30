/**
 * Canonical Conway's Game of Life pattern library, matrix transforms, and custom stamp persistence.
 */
(function (global) {
  'use strict';

  // Parses ASCII lines ('O', 'o', '#', '1' -> ALIVE; all others -> DEAD) into a rectangular binary matrix.
  function parsePattern(lines) {
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new Error('Pattern lines must be a non-empty array of strings.');
    }
    const width = Math.max(...lines.map((line) => line.length));
    return lines.map((line) => {
      const row = new Array(width);
      for (let c = 0; c < width; c++) {
        const ch = line[c] || '.';
        row[c] = ch === 'O' || ch === 'o' || ch === '#' || ch === '1' ? 1 : 0;
      }
      return row;
    });
  }

  // Rotates a 2D matrix clockwise by `turns * 90` degrees.
  function rotateMatrix(matrix, turns = 1) {
    const normalized = ((turns % 4) + 4) % 4;
    let current = matrix.map((row) => row.slice());

    for (let t = 0; t < normalized; t++) {
      const rows = current.length;
      const cols = current[0].length;
      const next = Array.from({ length: cols }, () => new Array(rows));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          next[c][rows - 1 - r] = current[r][c];
        }
      }
      current = next;
    }

    return current;
  }

  function flipMatrixHorizontal(matrix) {
    return matrix.map((row) => row.slice().reverse());
  }

  function flipMatrixVertical(matrix) {
    return matrix.slice().reverse().map((row) => row.slice());
  }

  // Strips outer all-zero borders; returns null if the matrix has no live cells.
  function trimMatrix(matrix) {
    if (!Array.isArray(matrix) || matrix.length === 0) {
      return null;
    }
    let minR = Infinity;
    let maxR = -1;
    let minC = Infinity;
    let maxC = -1;

    for (let r = 0; r < matrix.length; r++) {
      const row = matrix[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c]) {
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }

    if (maxR < minR || maxC < minC) {
      return null;
    }

    const trimmed = [];
    for (let r = minR; r <= maxR; r++) {
      trimmed.push(matrix[r].slice(minC, maxC + 1));
    }
    return trimmed;
  }

  function definePattern({ id, name, category, description, lines }) {
    const matrix = parsePattern(lines);
    let cells = 0;
    for (const row of matrix) {
      for (const value of row) {
        cells += value;
      }
    }
    return Object.freeze({
      id,
      name,
      category,
      description,
      rows: matrix.length,
      cols: matrix[0].length,
      cells,
      matrix,
    });
  }

  const PATTERNS = Object.freeze({
    glider: definePattern({
      id: 'glider',
      name: 'Glider',
      category: 'Spaceship',
      description: 'Smallest diagonal spaceship — translates (+1, +1) every 4 generations.',
      lines: [
        '.O.',
        '..O',
        'OOO',
      ],
    }),

    lwss: definePattern({
      id: 'lwss',
      name: 'Lightweight Spaceship',
      category: 'Spaceship',
      description: 'Orthogonal spaceship — glides right by 2 cells every 4 generations.',
      lines: [
        'O..O.',
        '....O',
        'O...O',
        '.OOOO',
      ],
    }),

    blinker: definePattern({
      id: 'blinker',
      name: 'Blinker',
      category: 'Oscillator',
      description: 'Smallest oscillator — period 2.',
      lines: [
        'OOO',
      ],
    }),

    toad: definePattern({
      id: 'toad',
      name: 'Toad',
      category: 'Oscillator',
      description: '6-cell oscillator — period 2.',
      lines: [
        '.OOO',
        'OOO.',
      ],
    }),

    beacon: definePattern({
      id: 'beacon',
      name: 'Beacon',
      category: 'Oscillator',
      description: 'Two diagonally touching blocks flashing with period 2.',
      lines: [
        'OO..',
        'OO..',
        '..OO',
        '..OO',
      ],
    }),

    pulsar: definePattern({
      id: 'pulsar',
      name: 'Pulsar',
      category: 'Oscillator',
      description: 'Iconic 4-fold symmetric oscillator — period 3.',
      lines: [
        '..OOO...OOO..',
        '.............',
        'O....O.O....O',
        'O....O.O....O',
        'O....O.O....O',
        '..OOO...OOO..',
        '.............',
        '..OOO...OOO..',
        'O....O.O....O',
        'O....O.O....O',
        'O....O.O....O',
        '.............',
        '..OOO...OOO..',
      ],
    }),

    rPentomino: definePattern({
      id: 'rPentomino',
      name: 'R-pentomino',
      category: 'Methuselah',
      description: 'Just 5 cells that evolve chaotically for 1,103 generations on an unbounded plane.',
      lines: [
        '.OO',
        'OO.',
        '.O.',
      ],
    }),

    acorn: definePattern({
      id: 'acorn',
      name: 'Acorn',
      category: 'Methuselah',
      description: '7-cell methuselah that takes 5,206 generations to stabilize on an unbounded plane.',
      lines: [
        '.O.....',
        '...O...',
        'OO..OOO',
      ],
    }),

    gosperGliderGun: definePattern({
      id: 'gosperGliderGun',
      name: 'Gosper Glider Gun',
      category: 'Gun',
      description: 'First known finite pattern with infinite growth — emits a Glider every 30 generations.',
      lines: [
        '........................O...........',
        '......................O.O...........',
        '............OO......OO............OO',
        '...........O...O....OO............OO',
        'OO........O.....O...OO..............',
        'OO........O...O.OO....O.O...........',
        '..........O.....O.......O...........',
        '...........O...O....................',
        '............OO......................',
      ],
    }),

    block: definePattern({
      id: 'block',
      name: 'Block',
      category: 'Still Life',
      description: 'Smallest stable 2x2 fixed point.',
      lines: [
        'OO',
        'OO',
      ],
    }),

    beehive: definePattern({
      id: 'beehive',
      name: 'Beehive',
      category: 'Still Life',
      description: '6-cell hexagonal still life.',
      lines: [
        '.OO.',
        'O..O',
        '.OO.',
      ],
    }),
  });

  const CUSTOM_STORAGE_KEY = 'gol_custom_patterns_v1';
  const customPatterns = new Map();

  function countLiveInMatrix(matrix) {
    let cells = 0;
    for (const row of matrix) {
      for (const value of row) {
        cells += value ? 1 : 0;
      }
    }
    return cells;
  }

  function persistCustomPatterns() {
    try {
      if (typeof global.localStorage === 'undefined') {
        return;
      }
      const payload = Array.from(customPatterns.values()).map((p) => ({
        id: p.id,
        name: p.name,
        matrix: p.matrix,
      }));
      global.localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(payload));
    } catch (_err) {
      // Ignore storage quota or file:// privacy restrictions cleanly
    }
  }

  function loadCustomPatterns() {
    try {
      if (typeof global.localStorage === 'undefined') {
        return;
      }
      const raw = global.localStorage.getItem(CUSTOM_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (item && item.id && item.name && Array.isArray(item.matrix) && item.matrix.length > 0) {
          customPatterns.set(
            item.id,
            Object.freeze({
              id: String(item.id),
              name: String(item.name),
              category: 'Custom',
              description: 'User-saved custom pattern.',
              rows: item.matrix.length,
              cols: item.matrix[0].length,
              cells: countLiveInMatrix(item.matrix),
              matrix: item.matrix.map((row) => row.map((v) => (v ? 1 : 0))),
              isCustom: true,
            })
          );
        }
      }
    } catch (_err) {
      // Ignore malformed or inaccessible storage cleanly
    }
  }

  loadCustomPatterns();

  function saveCustomPattern(name, matrix) {
    const cleanName = String(name || '').trim() || `Custom ${customPatterns.size + 1}`;
    const trimmed = trimMatrix(matrix);
    if (!trimmed) {
      throw new Error('Cannot save an empty pattern with zero live cells.');
    }
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pattern';
    const id = `custom_${slug}_${Date.now().toString(36)}`;
    const entry = Object.freeze({
      id,
      name: cleanName,
      category: 'Custom',
      description: 'User-saved custom pattern.',
      rows: trimmed.length,
      cols: trimmed[0].length,
      cells: countLiveInMatrix(trimmed),
      matrix: trimmed,
      isCustom: true,
    });
    customPatterns.set(id, entry);
    persistCustomPatterns();
    return entry;
  }

  function deleteCustomPattern(id) {
    const removed = customPatterns.delete(id);
    if (removed) {
      persistCustomPatterns();
    }
    return removed;
  }

  function listPatterns() {
    return [...Object.values(PATTERNS), ...Array.from(customPatterns.values())];
  }

  function getPattern(id) {
    const pattern = PATTERNS[id] || customPatterns.get(id);
    if (!pattern) {
      throw new Error(`Unknown pattern "${id}". Available: ${Object.keys(PATTERNS).join(', ')}`);
    }
    return pattern;
  }

  const PatternsAPI = Object.freeze({
    PATTERNS,
    parsePattern,
    rotateMatrix,
    flipMatrixHorizontal,
    flipMatrixVertical,
    trimMatrix,
    saveCustomPattern,
    deleteCustomPattern,
    listPatterns,
    getPattern,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PatternsAPI;
  } else {
    global.GameOfLife = Object.assign(global.GameOfLife || {}, PatternsAPI);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
