/**
 * UI-agnostic simulation controller: fixed-timestep loop, circular Step -1 history,
 * snapshots, batch/region operations, and brush/symmetry stroke expansion.
 */
(function (global) {
  'use strict';

  const Automaton =
    typeof module !== 'undefined' && module.exports
      ? require('./automaton.js')
      : global.GameOfLife;

  const PatternsModule =
    typeof module !== 'undefined' && module.exports
      ? require('./patterns.js')
      : global.GameOfLife;

  const { DEAD, ALIVE, BoundaryMode, Lattice } = Automaton;
  const { getPattern, rotateMatrix } = PatternsModule;

  const MIN_TPS = 1;
  const MAX_TPS = 120;
  const DEFAULT_MAX_DELTA_MS = 250;
  const DEFAULT_MAX_STEPS_PER_FRAME = 10;

  // Mulberry32 deterministic PRNG in [0, 1) for seeded randomize() runs.
  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function nextRandom() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  class SimulationEngine {
    constructor(options = {}) {
      const {
        rows = 60,
        cols = 90,
        boundaryMode = BoundaryMode.ABSORBING,
        ticksPerSecond = 12,
        maxDeltaMs = DEFAULT_MAX_DELTA_MS,
        maxStepsPerFrame = DEFAULT_MAX_STEPS_PER_FRAME,
        maxHistory = 200,
      } = options;

      this.lattice = new Lattice(rows, cols, boundaryMode);
      this.ticksPerSecond = clamp(Number(ticksPerSecond) || 12, MIN_TPS, MAX_TPS);
      this.maxDeltaMs = maxDeltaMs;
      this.maxStepsPerFrame = maxStepsPerFrame;
      this.maxHistory = Math.max(0, Math.floor(Number(maxHistory) || 0));

      this.running = false;
      this._rafId = null;
      this._lastFrameTime = null;
      this._accumulatorMs = 0;

      this._lastStats = {
        population: 0,
        births: 0,
        deaths: 0,
        changed: 0,
        hasActiveTrails: false,
      };

      // t=0 snapshot for Reset; circular ring buffer for zero-GC Step -1.
      this._initialSnapshot = new Uint8Array(this.lattice.cells.length);
      this._historyRing = [];
      this._historyHead = 0;
      this._historyCount = 0;
      this._listeners = new Set();

      this._onFrame = this._onFrame.bind(this);
    }

    // Event types: 'step' | 'state' | 'play' | 'pause' | 'speed' | 'boundary' | 'resize'
    subscribe(listener) {
      if (typeof listener !== 'function') {
        throw new TypeError('Listener must be a function.');
      }
      this._listeners.add(listener);
      return () => {
        this._listeners.delete(listener);
      };
    }

    _emit(eventType) {
      if (this._listeners.size === 0) {
        return;
      }
      const state = this.getState();
      for (const listener of this._listeners) {
        listener(eventType, state);
      }
    }

    getState() {
      const totalCells = this.lattice.rows * this.lattice.cols;
      const population = this._lastStats.population;
      return {
        rows: this.lattice.rows,
        cols: this.lattice.cols,
        totalCells,
        generation: this.lattice.generation,
        population,
        density: totalCells > 0 ? population / totalCells : 0,
        births: this._lastStats.births,
        deaths: this._lastStats.deaths,
        changed: this._lastStats.changed,
        hasActiveTrails: Boolean(this._lastStats.hasActiveTrails),
        isStable: this.lattice.generation > 0 && this._lastStats.changed === 0,
        canStepBack: this._historyCount > 0,
        historyLength: this._historyCount,
        running: this.running,
        ticksPerSecond: this.ticksPerSecond,
        boundaryMode: this.lattice.boundaryMode,
      };
    }

    /**
     * Records the current generation into the circular ring buffer, recycling
     * pre-allocated Uint8Arrays so stepping produces zero GC churn.
     */
    _pushHistory() {
      if (this.maxHistory <= 0) {
        return;
      }
      const len = this.lattice.cells.length;
      let slot = this._historyRing[this._historyHead];
      if (!slot || slot.cells.length !== len) {
        slot = {
          cells: new Uint8Array(len),
          ages: new Uint8Array(len),
          trails: new Uint8Array(len),
          generation: 0,
          population: 0,
          births: 0,
          deaths: 0,
          changed: 0,
          hasActiveTrails: false,
        };
        this._historyRing[this._historyHead] = slot;
      }

      slot.cells.set(this.lattice.cells);
      slot.ages.set(this.lattice.ages);
      slot.trails.set(this.lattice.trails);
      slot.generation = this.lattice.generation;
      slot.population = this._lastStats.population;
      slot.births = this._lastStats.births;
      slot.deaths = this._lastStats.deaths;
      slot.changed = this._lastStats.changed;
      slot.hasActiveTrails = Boolean(this._lastStats.hasActiveTrails);

      this._historyHead = (this._historyHead + 1) % this.maxHistory;
      if (this._historyCount < this.maxHistory) {
        this._historyCount++;
      }
    }

    _clearHistory(releaseBuffers = false) {
      this._historyHead = 0;
      this._historyCount = 0;
      if (releaseBuffers) {
        this._historyRing.length = 0;
      }
    }

    _syncStatsFromLattice() {
      this._lastStats = {
        population: this.lattice.countPopulation(),
        births: 0,
        deaths: 0,
        changed: 0,
        hasActiveTrails: false,
      };
    }

    captureSnapshot() {
      if (this._initialSnapshot.length !== this.lattice.cells.length) {
        this._initialSnapshot = new Uint8Array(this.lattice.cells.length);
      }
      this._initialSnapshot.set(this.lattice.cells);
    }

    step() {
      this._pushHistory();
      const stats = this.lattice.step();
      this._lastStats = {
        population: stats.population,
        births: stats.births,
        deaths: stats.deaths,
        changed: stats.changed,
        hasActiveTrails: stats.hasActiveTrails,
      };
      this._emit('step');
      return stats;
    }

    // Conway's Life is non-invertible, so Step -1 restores from the circular snapshot ring.
    stepBack() {
      if (this._historyCount === 0) {
        return null;
      }
      this._historyHead = (this._historyHead - 1 + this.maxHistory) % this.maxHistory;
      this._historyCount--;
      const prev = this._historyRing[this._historyHead];

      this.lattice.cells.set(prev.cells);
      this.lattice._nextCells.fill(DEAD);
      this.lattice.ages.set(prev.ages);
      this.lattice.trails.set(prev.trails);
      this.lattice.generation = prev.generation;
      this._lastStats = {
        population: prev.population,
        births: prev.births,
        deaths: prev.deaths,
        changed: prev.changed,
        hasActiveTrails: prev.hasActiveTrails,
      };
      this._emit('step');
      return {
        generation: prev.generation,
        population: prev.population,
        births: prev.births,
        deaths: prev.deaths,
        changed: prev.changed,
      };
    }

    // Fixed-timestep accumulator decoupled from display refresh rate.
    advanceByTime(deltaMs) {
      if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
        return 0;
      }

      const clampedDelta = Math.min(deltaMs, this.maxDeltaMs);
      const stepIntervalMs = 1000 / this.ticksPerSecond;
      this._accumulatorMs += clampedDelta;

      let stepsExecuted = 0;
      while (this._accumulatorMs >= stepIntervalMs && stepsExecuted < this.maxStepsPerFrame) {
        this._accumulatorMs -= stepIntervalMs;
        this.step();
        stepsExecuted++;
      }

      // Drop excess backlog when throttled below target TPS.
      if (stepsExecuted === this.maxStepsPerFrame && this._accumulatorMs > stepIntervalMs) {
        this._accumulatorMs = 0;
      }

      return stepsExecuted;
    }

    _onFrame(timestamp) {
      if (!this.running) {
        return;
      }
      if (this._lastFrameTime !== null) {
        const deltaMs = timestamp - this._lastFrameTime;
        this.advanceByTime(deltaMs);
      }
      this._lastFrameTime = timestamp;

      if (this.running && typeof global.requestAnimationFrame === 'function') {
        this._rafId = global.requestAnimationFrame(this._onFrame);
      }
    }

    start() {
      if (this.running) {
        return;
      }
      this.running = true;
      this._lastFrameTime = null;
      this._accumulatorMs = 0;
      this._emit('play');

      if (typeof global.requestAnimationFrame === 'function') {
        this._rafId = global.requestAnimationFrame(this._onFrame);
      }
    }

    pause() {
      if (!this.running) {
        return;
      }
      this.running = false;
      this._lastFrameTime = null;
      this._accumulatorMs = 0;

      if (this._rafId !== null && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(this._rafId);
      }
      this._rafId = null;
      this._emit('pause');
    }

    togglePlay() {
      if (this.running) {
        this.pause();
      } else {
        this.start();
      }
      return this.running;
    }

    setSpeed(tps) {
      const parsed = Number(tps);
      if (!Number.isFinite(parsed)) {
        throw new RangeError(`ticksPerSecond must be a finite number, got ${tps}.`);
      }
      this.ticksPerSecond = clamp(parsed, MIN_TPS, MAX_TPS);
      this._accumulatorMs = 0;
      this._emit('speed');
      return this.ticksPerSecond;
    }

    setBoundaryMode(mode) {
      this.lattice.setBoundaryMode(mode);
      this._emit('boundary');
    }

    setCell(row, col, state) {
      const target = state ? ALIVE : DEAD;
      const before = this.lattice.getCell(row, col);
      const written = this.lattice.setCell(row, col, target);
      if (!written || before === target) {
        return false;
      }

      this._lastStats.population += target === ALIVE ? 1 : -1;
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
      return true;
    }

    setCells(coords, state) {
      const target = state ? ALIVE : DEAD;
      let deltaPop = 0;
      let modified = 0;

      for (let i = 0; i < coords.length; i++) {
        const { row, col } = coords[i];
        const before = this.lattice.getCell(row, col);
        const written = this.lattice.setCell(row, col, target);
        if (written && before !== target) {
          deltaPop += target === ALIVE ? 1 : -1;
          modified++;
        }
      }

      if (modified === 0) {
        return 0;
      }

      this._lastStats.population += deltaPop;
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
      return modified;
    }

    clearRegion(r1, c1, r2, c2) {
      const startRow = Math.max(0, Math.min(r1, r2));
      const endRow = Math.min(this.lattice.rows - 1, Math.max(r1, r2));
      const startCol = Math.max(0, Math.min(c1, c2));
      const endCol = Math.min(this.lattice.cols - 1, Math.max(c1, c2));

      if (startRow > endRow || startCol > endCol) {
        return 0;
      }

      let cleared = 0;
      const cells = this.lattice.cells;
      const cols = this.lattice.cols;

      for (let r = startRow; r <= endRow; r++) {
        const rowOffset = r * cols;
        for (let c = startCol; c <= endCol; c++) {
          const idx = rowOffset + c;
          if (cells[idx] === ALIVE) {
            cells[idx] = DEAD;
            this.lattice.ages[idx] = 0;
            cleared++;
          }
        }
      }

      if (cleared === 0) {
        return 0;
      }

      this._lastStats.population -= cleared;
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
      return cleared;
    }

    randomizeRegion(r1, c1, r2, c2, density = 0.26, seed = null) {
      const startRow = Math.max(0, Math.min(r1, r2));
      const endRow = Math.min(this.lattice.rows - 1, Math.max(r1, r2));
      const startCol = Math.max(0, Math.min(c1, c2));
      const endCol = Math.min(this.lattice.cols - 1, Math.max(c1, c2));

      if (startRow > endRow || startCol > endCol) {
        return 0;
      }

      const p = clamp(Number(density), 0, 1);
      const rng = seed !== null && seed !== undefined ? createSeededRandom(seed) : Math.random;
      const cells = this.lattice.cells;
      const cols = this.lattice.cols;
      let deltaPop = 0;

      for (let r = startRow; r <= endRow; r++) {
        const rowOffset = r * cols;
        for (let c = startCol; c <= endCol; c++) {
          const idx = rowOffset + c;
          const before = cells[idx];
          const next = rng() < p ? ALIVE : DEAD;
          if (before !== next) {
            cells[idx] = next;
            this.lattice.ages[idx] = next === ALIVE ? 1 : 0;
            if (next === ALIVE) {
              this.lattice.trails[idx] = 0;
            }
            deltaPop += next === ALIVE ? 1 : -1;
          }
        }
      }

      this._lastStats.population += deltaPop;
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
      return deltaPop;
    }

    invertRegion(r1, c1, r2, c2) {
      const startRow = Math.max(0, Math.min(r1, r2));
      const endRow = Math.min(this.lattice.rows - 1, Math.max(r1, r2));
      const startCol = Math.max(0, Math.min(c1, c2));
      const endCol = Math.min(this.lattice.cols - 1, Math.max(c1, c2));

      if (startRow > endRow || startCol > endCol) {
        return 0;
      }

      const cells = this.lattice.cells;
      const ages = this.lattice.ages;
      const trails = this.lattice.trails;
      const cols = this.lattice.cols;
      let deltaPop = 0;

      for (let r = startRow; r <= endRow; r++) {
        const rowOffset = r * cols;
        for (let c = startCol; c <= endCol; c++) {
          const idx = rowOffset + c;
          if (cells[idx] === ALIVE) {
            cells[idx] = DEAD;
            ages[idx] = 0;
            deltaPop--;
          } else {
            cells[idx] = ALIVE;
            ages[idx] = 1;
            trails[idx] = 0;
            deltaPop++;
          }
        }
      }

      this._lastStats.population += deltaPop;
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
      return deltaPop;
    }

    // Transforms a region in place while preserving live cell ages and clearing stale trails.
    transformRegion(r1, c1, r2, c2, transformFn) {
      const startRow = Math.max(0, Math.min(r1, r2));
      const endRow = Math.min(this.lattice.rows - 1, Math.max(r1, r2));
      const startCol = Math.max(0, Math.min(c1, c2));
      const endCol = Math.min(this.lattice.cols - 1, Math.max(c1, c2));

      if (startRow > endRow || startCol > endCol) {
        return;
      }

      const height = endRow - startRow + 1;
      const width = endCol - startCol + 1;
      const cols = this.lattice.cols;
      const cells = this.lattice.cells;
      const ages = this.lattice.ages;
      const trails = this.lattice.trails;

      // Extract ages alongside binary states (age > 0 iff cell is ALIVE)
      const ageMatrix = new Array(height);
      for (let r = 0; r < height; r++) {
        const row = new Array(width);
        const rowOffset = (startRow + r) * cols + startCol;
        for (let c = 0; c < width; c++) {
          const idx = rowOffset + c;
          row[c] = cells[idx] === ALIVE ? ages[idx] || 1 : 0;
        }
        ageMatrix[r] = row;
      }

      const transformedAges = transformFn(ageMatrix);
      for (let r = 0; r < transformedAges.length; r++) {
        const destRow = startRow + r;
        if (destRow < 0 || destRow >= this.lattice.rows) continue;
        const rowOffset = destRow * cols;
        const row = transformedAges[r];
        for (let c = 0; c < row.length; c++) {
          const destCol = startCol + c;
          if (destCol < 0 || destCol >= cols) continue;
          const idx = rowOffset + destCol;
          const age = row[c] | 0;
          cells[idx] = age > 0 ? ALIVE : DEAD;
          ages[idx] = age > 0 ? age : 0;
          trails[idx] = 0;
        }
      }

      this._syncStatsFromLattice();
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
    }

    toggleCell(row, col) {
      const next = this.lattice.toggleCell(row, col);
      if (next === null) {
        return null;
      }
      this._lastStats.population += next === ALIVE ? 1 : -1;
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
      return next;
    }

    // Preserves the t=0 snapshot when clearing a non-empty board so Reset can recover.
    clear() {
      const hadLiveCells = this._lastStats.population > 0;
      if (this.lattice.generation === 0 && hadLiveCells) {
        this.captureSnapshot();
      }
      this.pause();
      this._clearHistory(false);
      this.lattice.clear();
      this._syncStatsFromLattice();
      this._emit('state');
    }

    reset() {
      this.pause();
      this._clearHistory();
      this.lattice.cells.set(this._initialSnapshot);
      this.lattice._nextCells.fill(DEAD);
      this.lattice.trails.fill(0);
      for (let i = 0; i < this.lattice.cells.length; i++) {
        this.lattice.ages[i] = this.lattice.cells[i] === ALIVE ? 1 : 0;
      }
      this.lattice.generation = 0;
      this._syncStatsFromLattice();
      this._emit('state');
    }

    randomize(density = 0.28, seed = null) {
      const p = clamp(Number(density), 0, 1);
      const rng = seed !== null && seed !== undefined ? createSeededRandom(seed) : Math.random;

      this._clearHistory();
      this.lattice.clear();
      const cells = this.lattice.cells;
      const ages = this.lattice.ages;
      let population = 0;

      for (let i = 0; i < cells.length; i++) {
        if (rng() < p) {
          cells[i] = ALIVE;
          ages[i] = 1;
          population++;
        }
      }

      this._lastStats = { population, births: 0, deaths: 0, changed: 0 };
      this.captureSnapshot();
      this._emit('state');
    }

    // When `onlyAlive` is true, dead cells in the matrix do not overwrite existing live cells.
    stampMatrix(matrix, offsetRow, offsetCol, options = {}) {
      const { rotations = 0, onlyAlive = true } = options;
      const oriented = rotations % 4 === 0 ? matrix : rotateMatrix(matrix, rotations);

      for (let r = 0; r < oriented.length; r++) {
        const row = oriented[r];
        for (let c = 0; c < row.length; c++) {
          if (onlyAlive && row[c] === DEAD) {
            continue;
          }
          this.lattice.setCell(offsetRow + r, offsetCol + c, row[c]);
        }
      }

      this._syncStatsFromLattice();
      if (this.lattice.generation === 0) {
        this.captureSnapshot();
      }
      this._emit('state');
    }

    loadPattern(patternId, options = {}) {
      const pattern = getPattern(patternId);
      const {
        clear = true,
        center = true,
        row = 0,
        col = 0,
        rotations = 0,
        onlyAlive = !clear,
      } = options;

      const oriented = rotations % 4 === 0 ? pattern.matrix : rotateMatrix(pattern.matrix, rotations);
      const targetRow = center ? Math.floor((this.lattice.rows - oriented.length) / 2) : row;
      const targetCol = center ? Math.floor((this.lattice.cols - oriented[0].length) / 2) : col;

      if (clear) {
        this._clearHistory();
        this.lattice.clear();
      }

      this.stampMatrix(oriented, targetRow, targetCol, { rotations: 0, onlyAlive });
    }

    resize(newRows, newCols, options = {}) {
      const { preserveState = true } = options;
      const oldLattice = this.lattice;
      const nextLattice = new Lattice(newRows, newCols, oldLattice.boundaryMode);

      if (preserveState) {
        const rowShift = Math.floor((newRows - oldLattice.rows) / 2);
        const colShift = Math.floor((newCols - oldLattice.cols) / 2);

        for (let r = 0; r < oldLattice.rows; r++) {
          const destRow = r + rowShift;
          if (destRow < 0 || destRow >= newRows) {
            continue;
          }
          for (let c = 0; c < oldLattice.cols; c++) {
            const destCol = c + colShift;
            if (destCol < 0 || destCol >= newCols) {
              continue;
            }
            const oldIdx = r * oldLattice.cols + c;
            const destIdx = destRow * newCols + destCol;
            if (oldLattice.cells[oldIdx] === ALIVE) {
              nextLattice.cells[destIdx] = ALIVE;
              nextLattice.ages[destIdx] = oldLattice.ages[oldIdx] || 1;
            }
            nextLattice.trails[destIdx] = oldLattice.trails[oldIdx];
          }
        }
        nextLattice.generation = oldLattice.generation;
      }

      this.lattice = nextLattice;
      this._clearHistory(true);
      this._syncStatsFromLattice();
      this.captureSnapshot();
      this._emit('resize');
    }
  }

  const SymmetryMode = Object.freeze({
    NONE: 'none',
    HORIZONTAL: 'horizontal',
    VERTICAL: 'vertical',
    QUAD: 'quad',
  });

  const SPRAY_RADIUS = 3;
  const SPRAY_RADIUS_SQ = SPRAY_RADIUS * SPRAY_RADIUS;
  const SPRAY_PROBABILITY = 0.26;

  // Expands stroke anchor cells by brush size and mirror symmetry, deduplicating output coordinates.
  function expandBrushCells(anchors, rows, cols, options = {}) {
    if (!Array.isArray(anchors) || anchors.length === 0 || rows <= 0 || cols <= 0) {
      return [];
    }

    const {
      brushSize = '1',
      symmetryMode = SymmetryMode.NONE,
      boundaryMode = BoundaryMode.ABSORBING,
      rng = Math.random,
      guaranteeOne = false,
    } = options;

    const toroidal = boundaryMode === BoundaryMode.TOROIDAL;
    const mirrorH = symmetryMode === SymmetryMode.HORIZONTAL || symmetryMode === SymmetryMode.QUAD;
    const mirrorV = symmetryMode === SymmetryMode.VERTICAL || symmetryMode === SymmetryMode.QUAD;
    const seen = new Set();
    const out = [];

    function emitPoint(r, c) {
      let rr = r;
      let cc = c;
      if (toroidal) {
        rr = ((rr % rows) + rows) % rows;
        cc = ((cc % cols) + cols) % cols;
      } else if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) {
        return;
      }
      const key = rr * cols + cc;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ row: rr, col: cc });
      }
    }

    function emitWithSymmetry(r, c) {
      emitPoint(r, c);
      if (mirrorH) {
        emitPoint(r, cols - 1 - c);
      }
      if (mirrorV) {
        emitPoint(rows - 1 - r, c);
      }
      if (mirrorH && mirrorV) {
        emitPoint(rows - 1 - r, cols - 1 - c);
      }
    }

    if (brushSize === 'spray') {
      for (let i = 0; i < anchors.length; i++) {
        const { row, col } = anchors[i];
        let sprayedAny = false;
        for (let dr = -SPRAY_RADIUS; dr <= SPRAY_RADIUS; dr++) {
          for (let dc = -SPRAY_RADIUS; dc <= SPRAY_RADIUS; dc++) {
            if (dr * dr + dc * dc <= SPRAY_RADIUS_SQ && rng() < SPRAY_PROBABILITY) {
              emitWithSymmetry(row + dr, col + dc);
              sprayedAny = true;
            }
          }
        }
        if (guaranteeOne && !sprayedAny) {
          emitWithSymmetry(row, col);
        }
      }
      return out;
    }

    const radius = brushSize === '5' || brushSize === 5 ? 2 : brushSize === '3' || brushSize === 3 ? 1 : 0;
    for (let i = 0; i < anchors.length; i++) {
      const { row, col } = anchors[i];
      if (radius === 0) {
        emitWithSymmetry(row, col);
      } else {
        for (let dr = -radius; dr <= radius; dr++) {
          for (let dc = -radius; dc <= radius; dc++) {
            emitWithSymmetry(row + dr, col + dc);
          }
        }
      }
    }

    return out;
  }

  const EngineAPI = Object.freeze({
    MIN_TPS,
    MAX_TPS,
    SymmetryMode,
    createSeededRandom,
    expandBrushCells,
    SimulationEngine,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EngineAPI;
  } else {
    global.GameOfLife = Object.assign(global.GameOfLife || {}, EngineAPI);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
