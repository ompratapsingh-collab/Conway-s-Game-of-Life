/**
 * Conway's Game of Life (B3/S23) cellular automaton engine.
 *
 * Double-buffered 2D lattice supporting Absorbing, Bounded, and Toroidal topologies,
 * cell-age tracking, decaying fade trails, and zero-allocation perimeter absorption.
 */
(function (global) {
  'use strict';

  const DEAD = 0;
  const ALIVE = 1;

  /**
   * Boundary topologies:
   *  - ABSORBING: Outer border acts as a sink; exiting clusters vanish cleanly.
   *  - BOUNDED:   Fixed dead wall outside [0, R-1] x [0, C-1].
   *  - TOROIDAL:  Periodic wrap-around across opposite edges (Z_R x Z_C).
   */
  const BoundaryMode = Object.freeze({
    ABSORBING: 'absorbing',
    BOUNDED: 'bounded',
    TOROIDAL: 'toroidal',
  });

  // Max 8-connected cluster size absorbed whole on perimeter contact (evaporates gliders/ships without wiping large interior structures).
  const ABSORB_MAX_CLUSTER_SIZE = 24;

  const MOORE_OFFSETS = Object.freeze([
    Object.freeze([-1, -1]),
    Object.freeze([-1, 0]),
    Object.freeze([-1, 1]),
    Object.freeze([0, -1]),
    Object.freeze([0, 1]),
    Object.freeze([1, -1]),
    Object.freeze([1, 0]),
    Object.freeze([1, 1]),
  ]);

  // Euclidean modulo into [0, size - 1] (JS `%` keeps negative sign on toroidal wrap).
  function wrapIndex(index, size) {
    return ((index % size) + size) % size;
  }

  // B3/S23 local rule: birth on 3 neighbors, survival on 2 or 3.
  function nextCellState(currentState, liveNeighbors) {
    if (currentState === ALIVE) {
      return liveNeighbors === 2 || liveNeighbors === 3 ? ALIVE : DEAD;
    }
    return liveNeighbors === 3 ? ALIVE : DEAD;
  }

  function assertValidBoundaryMode(mode) {
    if (
      mode !== BoundaryMode.ABSORBING &&
      mode !== BoundaryMode.BOUNDED &&
      mode !== BoundaryMode.TOROIDAL
    ) {
      throw new Error(
        `Invalid boundary mode "${mode}". Expected "${BoundaryMode.ABSORBING}", "${BoundaryMode.BOUNDED}", or "${BoundaryMode.TOROIDAL}".`
      );
    }
  }

  /**
   * Double-buffered row-major 2D lattice (index = r * cols + c).
   * step() reads from `cells`, writes into `_nextCells`, and swaps references in O(1).
   */
  class Lattice {
    constructor(rows, cols, boundaryMode = BoundaryMode.TOROIDAL) {
      if (!Number.isInteger(rows) || rows < 1) {
        throw new RangeError(`Lattice rows must be a positive integer, got ${rows}.`);
      }
      if (!Number.isInteger(cols) || cols < 1) {
        throw new RangeError(`Lattice cols must be a positive integer, got ${cols}.`);
      }
      assertValidBoundaryMode(boundaryMode);

      this.rows = rows;
      this.cols = cols;
      this.boundaryMode = boundaryMode;
      this.generation = 0;

      this.cells = new Uint8Array(rows * cols);
      this._nextCells = new Uint8Array(rows * cols);

      // ages[i]: consecutive generations alive (0..255); trails[i]: post-death fade intensity (0..255).
      this.ages = new Uint8Array(rows * cols);
      this.trails = new Uint8Array(rows * cols);

      // Pre-allocated scratch buffers for zero-allocation perimeter absorption BFS.
      this._bfsQueue = new Int32Array(ABSORB_MAX_CLUSTER_SIZE + 2);
      this._bfsMarks = new Uint32Array(rows * cols);
      this._bfsStamp = 0;
    }

    static fromMatrix(matrix, boundaryMode = BoundaryMode.TOROIDAL) {
      if (!Array.isArray(matrix) || matrix.length === 0 || !Array.isArray(matrix[0]) || matrix[0].length === 0) {
        throw new Error('Matrix must be a non-empty 2D array.');
      }
      const rows = matrix.length;
      const cols = matrix[0].length;
      const lattice = new Lattice(rows, cols, boundaryMode);
      lattice.loadMatrix(matrix, 0, 0);
      return lattice;
    }

    index(row, col) {
      return row * this.cols + col;
    }

    isInBounds(row, col) {
      return row >= 0 && row < this.rows && col >= 0 && col < this.cols;
    }

    setBoundaryMode(mode) {
      assertValidBoundaryMode(mode);
      this.boundaryMode = mode;
    }

    getCell(row, col) {
      if (this.boundaryMode === BoundaryMode.TOROIDAL) {
        const r = wrapIndex(row, this.rows);
        const c = wrapIndex(col, this.cols);
        return this.cells[r * this.cols + c];
      }
      if (!this.isInBounds(row, col)) {
        return DEAD;
      }
      return this.cells[row * this.cols + col];
    }

    setCell(row, col, state) {
      const value = state ? ALIVE : DEAD;
      if (this.boundaryMode === BoundaryMode.TOROIDAL) {
        const r = wrapIndex(row, this.rows);
        const c = wrapIndex(col, this.cols);
        const idx = r * this.cols + c;
        this.cells[idx] = value;
        this.ages[idx] = value === ALIVE ? 1 : 0;
        if (value === ALIVE) {
          this.trails[idx] = 0;
        }
        return true;
      }
      if (!this.isInBounds(row, col)) {
        return false;
      }
      const idx = row * this.cols + col;
      this.cells[idx] = value;
      this.ages[idx] = value === ALIVE ? 1 : 0;
      if (value === ALIVE) {
        this.trails[idx] = 0;
      }
      return true;
    }

    toggleCell(row, col) {
      if (this.boundaryMode === BoundaryMode.TOROIDAL) {
        const r = wrapIndex(row, this.rows);
        const c = wrapIndex(col, this.cols);
        const idx = r * this.cols + c;
        const next = this.cells[idx] === ALIVE ? DEAD : ALIVE;
        this.cells[idx] = next;
        this.ages[idx] = next === ALIVE ? 1 : 0;
        if (next === ALIVE) {
          this.trails[idx] = 0;
        }
        return next;
      }
      if (!this.isInBounds(row, col)) {
        return null;
      }
      const idx = row * this.cols + col;
      const next = this.cells[idx] === ALIVE ? DEAD : ALIVE;
      this.cells[idx] = next;
      this.ages[idx] = next === ALIVE ? 1 : 0;
      if (next === ALIVE) {
        this.trails[idx] = 0;
      }
      return next;
    }

    // On degenerate tori (rows < 3 or cols < 3), distinct Moore offsets may wrap onto the same cell.
    countLiveNeighbors(row, col) {
      const rows = this.rows;
      const cols = this.cols;
      const cells = this.cells;
      let count = 0;

      if (this.boundaryMode === BoundaryMode.TOROIDAL) {
        const baseRow = row < 0 || row >= rows ? wrapIndex(row, rows) : row;
        const baseCol = col < 0 || col >= cols ? wrapIndex(col, cols) : col;

        for (let i = 0; i < MOORE_OFFSETS.length; i++) {
          const nr = baseRow + MOORE_OFFSETS[i][0];
          const nc = baseCol + MOORE_OFFSETS[i][1];
          const wr = nr < 0 ? rows - 1 : nr >= rows ? 0 : nr;
          const wc = nc < 0 ? cols - 1 : nc >= cols ? 0 : nc;
          count += cells[wr * cols + wc];
        }
        return count;
      }

      for (let i = 0; i < MOORE_OFFSETS.length; i++) {
        const nr = row + MOORE_OFFSETS[i][0];
        const nc = col + MOORE_OFFSETS[i][1];
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          count += cells[nr * cols + nc];
        }
      }
      return count;
    }

    step() {
      const rows = this.rows;
      const cols = this.cols;
      const current = this.cells;
      const next = this._nextCells;
      const ages = this.ages;
      const trails = this.trails;

      let population = 0;
      let births = 0;
      let deaths = 0;
      let hasActiveTrails = false;

      for (let r = 0; r < rows; r++) {
        const rowOffset = r * cols;
        const isInteriorRow = r > 0 && r < rows - 1;

        for (let c = 0; c < cols; c++) {
          const idx = rowOffset + c;
          const oldState = current[idx];
          let neighbors;

          if (isInteriorRow && c > 0 && c < cols - 1) {
            neighbors =
              current[idx - cols - 1] + current[idx - cols] + current[idx - cols + 1] +
              current[idx - 1]                              + current[idx + 1] +
              current[idx + cols - 1] + current[idx + cols] + current[idx + cols + 1];
          } else {
            neighbors = this.countLiveNeighbors(r, c);
          }

          const newState = neighbors === 3 || (oldState === ALIVE && neighbors === 2) ? ALIVE : DEAD;
          next[idx] = newState;

          if (newState === ALIVE) {
            population++;
            trails[idx] = 0;
            if (oldState === DEAD) {
              births++;
              ages[idx] = 1;
            } else {
              ages[idx] = ages[idx] < 255 ? ages[idx] + 1 : 255;
            }
          } else {
            ages[idx] = 0;
            if (oldState === ALIVE) {
              deaths++;
              trails[idx] = 255;
              hasActiveTrails = true;
            } else {
              const t = trails[idx];
              if (t > 0) {
                const decayed = t > 28 ? t - 28 : 0;
                trails[idx] = decayed;
                if (decayed > 0) {
                  hasActiveTrails = true;
                }
              }
            }
          }
        }
      }

      if (this.boundaryMode === BoundaryMode.ABSORBING) {
        const delta = this._absorbPerimeter(current, next);
        population += delta.population;
        births += delta.births;
        deaths += delta.deaths;
      }

      this.cells = next;
      this._nextCells = current;
      this.generation++;

      return {
        generation: this.generation,
        population,
        births,
        deaths,
        changed: births + deaths,
        hasActiveTrails,
      };
    }

    /**
     * Zero-allocation perimeter absorption sink for ABSORBING mode.
     * Uses a pre-allocated Int32Array queue and stamp-versioned Uint32Array visited buffer
     * so no Set/Array/closures are allocated per step and large border-touching clusters
     * are never re-traversed across adjacent perimeter cells.
     */
    _absorbPerimeter(current, next) {
      const rows = this.rows;
      const cols = this.cols;
      const ages = this.ages;
      const trails = this.trails;
      const queue = this._bfsQueue;
      const marks = this._bfsMarks;

      let dPop = 0;
      let dBirths = 0;
      let dDeaths = 0;

      // Guard against 32-bit stamp wraparound (268M+ headroom per pass)
      if (this._bfsStamp >= 0xf0000000) {
        marks.fill(0);
        this._bfsStamp = 0;
      }
      const largeStamp = ++this._bfsStamp;

      const maxScan = ABSORB_MAX_CLUSTER_SIZE;

      // Scan perimeter: top row, bottom row, left col, right col
      for (let edge = 0; edge < 4; edge++) {
        let len;
        if (edge === 0) {
          len = cols;
        } else if (edge === 1) {
          len = rows > 1 ? cols : 0;
        } else if (edge === 2) {
          len = rows > 2 ? rows - 2 : 0;
        } else {
          len = rows > 2 && cols > 1 ? rows - 2 : 0;
        }

        for (let k = 0; k < len; k++) {
          let startRow;
          let startCol;
          if (edge === 0) {
            startRow = 0;
            startCol = k;
          } else if (edge === 1) {
            startRow = rows - 1;
            startCol = k;
          } else if (edge === 2) {
            startRow = k + 1;
            startCol = 0;
          } else {
            startRow = k + 1;
            startCol = cols - 1;
          }

          const startIdx = startRow * cols + startCol;
          if (next[startIdx] === DEAD) {
            continue;
          }

          // Fast path: already proven to belong to a large (>24) cluster in this pass
          if (marks[startIdx] === largeStamp) {
            next[startIdx] = DEAD;
            ages[startIdx] = 0;
            trails[startIdx] = 0;
            dPop--;
            if (current[startIdx] === DEAD) dBirths--;
            else dDeaths++;
            continue;
          }

          const visitStamp = ++this._bfsStamp;
          let head = 0;
          let tail = 0;
          let isLarge = false;

          queue[tail++] = startIdx;
          marks[startIdx] = visitStamp;

          while (head < tail && !isLarge) {
            const idx = queue[head++];
            const r = (idx / cols) | 0;
            const c = idx - r * cols;

            for (let i = 0; i < 8; i++) {
              const nr = r + MOORE_OFFSETS[i][0];
              const nc = c + MOORE_OFFSETS[i][1];
              if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) {
                continue;
              }
              const nIdx = nr * cols + nc;
              if (next[nIdx] !== ALIVE) {
                continue;
              }
              const m = marks[nIdx];
              if (m === largeStamp) {
                isLarge = true;
                break;
              }
              if (m !== visitStamp) {
                if (tail > maxScan) {
                  isLarge = true;
                  break;
                }
                marks[nIdx] = visitStamp;
                queue[tail++] = nIdx;
              }
            }
          }

          if (!isLarge && tail <= maxScan) {
            for (let q = 0; q < tail; q++) {
              const idx = queue[q];
              if (next[idx] === DEAD) continue;
              next[idx] = DEAD;
              ages[idx] = 0;
              trails[idx] = 0;
              dPop--;
              if (current[idx] === DEAD) dBirths--;
              else dDeaths++;
            }
          } else {
            // Mark discovered nodes as large-cluster members so sibling border pixels skip BFS
            for (let q = 0; q < tail; q++) {
              marks[queue[q]] = largeStamp;
            }
            next[startIdx] = DEAD;
            ages[startIdx] = 0;
            trails[startIdx] = 0;
            dPop--;
            if (current[startIdx] === DEAD) dBirths--;
            else dDeaths++;
          }
        }
      }

      return { population: dPop, births: dBirths, deaths: dDeaths };
    }

    clear() {
      this.cells.fill(DEAD);
      this._nextCells.fill(DEAD);
      this.ages.fill(0);
      this.trails.fill(0);
      this.generation = 0;
    }

    clearTrails() {
      this.trails.fill(0);
    }

    countPopulation() {
      let total = 0;
      const cells = this.cells;
      for (let i = 0; i < cells.length; i++) {
        total += cells[i];
      }
      return total;
    }

    countRegion(r1, c1, r2, c2) {
      const startRow = Math.max(0, Math.min(r1, r2));
      const endRow = Math.min(this.rows - 1, Math.max(r1, r2));
      const startCol = Math.max(0, Math.min(c1, c2));
      const endCol = Math.min(this.cols - 1, Math.max(c1, c2));

      if (startRow > endRow || startCol > endCol) {
        return null;
      }

      let alive = 0;
      const cells = this.cells;
      const cols = this.cols;

      for (let r = startRow; r <= endRow; r++) {
        const rowOffset = r * cols;
        for (let c = startCol; c <= endCol; c++) {
          alive += cells[rowOffset + c];
        }
      }

      const height = endRow - startRow + 1;
      const width = endCol - startCol + 1;
      const total = height * width;
      const dead = total - alive;

      return {
        startRow,
        endRow,
        startCol,
        endCol,
        rows: height,
        cols: width,
        total,
        alive,
        dead,
        density: total > 0 ? alive / total : 0,
      };
    }

    /**
     * Stamps a 2D matrix of 0/1 values onto the lattice at (offsetRow, offsetCol)
     * without clearing existing cells outside the matrix footprint.
     *
     * @param {number[][]} matrix
     * @param {number} [offsetRow=0]
     * @param {number} [offsetCol=0]
     */
    loadMatrix(matrix, offsetRow = 0, offsetCol = 0) {
      for (let r = 0; r < matrix.length; r++) {
        const row = matrix[r];
        for (let c = 0; c < row.length; c++) {
          this.setCell(offsetRow + r, offsetCol + c, row[c]);
        }
      }
    }

    /**
     * Exports the current lattice configuration G_t as a plain 2D array of 0s and 1s.
     *
     * @returns {number[][]}
     */
    toMatrix() {
      const matrix = new Array(this.rows);
      for (let r = 0; r < this.rows; r++) {
        const row = new Array(this.cols);
        const rowOffset = r * this.cols;
        for (let c = 0; c < this.cols; c++) {
          row[c] = this.cells[rowOffset + c];
        }
        matrix[r] = row;
      }
      return matrix;
    }

    extractRegion(r1, c1, r2, c2) {
      const startRow = Math.max(0, Math.min(r1, r2));
      const endRow = Math.min(this.rows - 1, Math.max(r1, r2));
      const startCol = Math.max(0, Math.min(c1, c2));
      const endCol = Math.min(this.cols - 1, Math.max(c1, c2));

      if (startRow > endRow || startCol > endCol) {
        return null;
      }

      const height = endRow - startRow + 1;
      const width = endCol - startCol + 1;
      const matrix = new Array(height);

      for (let r = 0; r < height; r++) {
        const row = new Array(width);
        const rowOffset = (startRow + r) * this.cols + startCol;
        for (let c = 0; c < width; c++) {
          row[c] = this.cells[rowOffset + c];
        }
        matrix[r] = row;
      }

      return matrix;
    }

    clone() {
      const copy = new Lattice(this.rows, this.cols, this.boundaryMode);
      copy.cells.set(this.cells);
      copy.ages.set(this.ages);
      copy.trails.set(this.trails);
      copy.generation = this.generation;
      return copy;
    }

    // Cell-by-cell state equality (ignores generation counter).
    equals(other) {
      if (!(other instanceof Lattice) || this.rows !== other.rows || this.cols !== other.cols) {
        return false;
      }
      for (let i = 0; i < this.cells.length; i++) {
        if (this.cells[i] !== other.cells[i]) {
          return false;
        }
      }
      return true;
    }
  }

  const AutomatonAPI = Object.freeze({
    DEAD,
    ALIVE,
    BoundaryMode,
    ABSORB_MAX_CLUSTER_SIZE,
    MOORE_OFFSETS,
    wrapIndex,
    nextCellState,
    Lattice,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AutomatonAPI;
  } else {
    global.GameOfLife = Object.assign(global.GameOfLife || {}, AutomatonAPI);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
