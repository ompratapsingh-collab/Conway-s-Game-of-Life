/**
 * 2D HTML5 Canvas renderer with HiDPI scaling, viewport frustum culling,
 * age heatmap & trail LUTs, brush/symmetry guides, selection marquee, and stamp previews.
 */
(function (global) {
  'use strict';

  const Automaton =
    typeof module !== 'undefined' && module.exports
      ? require('./automaton.js')
      : global.GameOfLife;

  const { ALIVE, BoundaryMode } = Automaton;

  const THEMES = Object.freeze({
    emerald: Object.freeze({
      name: 'Emerald Lab',
      canvasBg: '#080c12',
      latticeBg: '#0e1420',
      gridLine: '#1b2638',
      cellAlive: '#34d399',
      borderAbsorbing: 'rgba(248, 113, 113, 0.72)',
      borderToroidal: '#38bdf8',
      borderBounded: '#f59e0b',
      hoverFill: 'rgba(148, 163, 184, 0.16)',
      hoverStroke: 'rgba(226, 232, 240, 0.55)',
      previewFill: 'rgba(52, 211, 153, 0.42)',
      previewStroke: 'rgba(110, 231, 183, 0.85)',
      selectionFill: 'rgba(56, 189, 248, 0.16)',
      selectionStroke: 'rgba(56, 189, 248, 0.92)',
    }),
    cyan: Object.freeze({
      name: 'Electric Cyan',
      canvasBg: '#070b14',
      latticeBg: '#0c1324',
      gridLine: '#182542',
      cellAlive: '#38bdf8',
      borderAbsorbing: 'rgba(251, 113, 133, 0.72)',
      borderToroidal: '#818cf8',
      borderBounded: '#fb7185',
      hoverFill: 'rgba(148, 163, 184, 0.16)',
      hoverStroke: 'rgba(226, 232, 240, 0.55)',
      previewFill: 'rgba(56, 189, 248, 0.42)',
      previewStroke: 'rgba(125, 211, 252, 0.85)',
      selectionFill: 'rgba(129, 140, 248, 0.18)',
      selectionStroke: 'rgba(165, 180, 252, 0.95)',
    }),
    amber: Object.freeze({
      name: 'Phosphor CRT',
      canvasBg: '#0d0a07',
      latticeBg: '#16110c',
      gridLine: '#2b2116',
      cellAlive: '#fbbf24',
      borderAbsorbing: 'rgba(248, 113, 113, 0.72)',
      borderToroidal: '#f59e0b',
      borderBounded: '#ef4444',
      hoverFill: 'rgba(251, 191, 36, 0.14)',
      hoverStroke: 'rgba(253, 230, 138, 0.55)',
      previewFill: 'rgba(251, 191, 36, 0.42)',
      previewStroke: 'rgba(253, 230, 138, 0.85)',
      selectionFill: 'rgba(56, 189, 248, 0.16)',
      selectionStroke: 'rgba(125, 211, 252, 0.9)',
    }),
    monochrome: Object.freeze({
      name: 'Classic Mono',
      canvasBg: '#050505',
      latticeBg: '#0d0d0d',
      gridLine: '#222222',
      cellAlive: '#f8fafc',
      borderAbsorbing: 'rgba(248, 113, 113, 0.72)',
      borderToroidal: '#94a3b8',
      borderBounded: '#f87171',
      hoverFill: 'rgba(255, 255, 255, 0.16)',
      hoverStroke: 'rgba(255, 255, 255, 0.65)',
      previewFill: 'rgba(248, 250, 252, 0.42)',
      previewStroke: 'rgba(255, 255, 255, 0.85)',
      selectionFill: 'rgba(56, 189, 248, 0.18)',
      selectionStroke: 'rgba(56, 189, 248, 0.92)',
    }),
  });

  const THEMES_LIGHT = Object.freeze({
    emerald: Object.freeze({
      name: 'Emerald Lab',
      canvasBg: '#eef2f6',
      latticeBg: '#ffffff',
      gridLine: '#e2e8f0',
      cellAlive: '#059669',
      borderAbsorbing: 'rgba(220, 38, 38, 0.72)',
      borderToroidal: '#0284c7',
      borderBounded: '#d97706',
      hoverFill: 'rgba(15, 23, 42, 0.08)',
      hoverStroke: 'rgba(15, 23, 42, 0.45)',
      previewFill: 'rgba(5, 150, 105, 0.36)',
      previewStroke: 'rgba(4, 120, 87, 0.85)',
      selectionFill: 'rgba(2, 132, 199, 0.14)',
      selectionStroke: 'rgba(2, 132, 199, 0.92)',
    }),
    cyan: Object.freeze({
      name: 'Electric Cyan',
      canvasBg: '#eff6ff',
      latticeBg: '#ffffff',
      gridLine: '#dbeafe',
      cellAlive: '#0284c7',
      borderAbsorbing: 'rgba(225, 29, 72, 0.72)',
      borderToroidal: '#4f46e5',
      borderBounded: '#e11d48',
      hoverFill: 'rgba(15, 23, 42, 0.08)',
      hoverStroke: 'rgba(15, 23, 42, 0.45)',
      previewFill: 'rgba(2, 132, 199, 0.35)',
      previewStroke: 'rgba(3, 105, 161, 0.85)',
      selectionFill: 'rgba(79, 70, 229, 0.14)',
      selectionStroke: 'rgba(79, 70, 229, 0.9)',
    }),
    amber: Object.freeze({
      name: 'Phosphor CRT',
      canvasBg: '#faf7ef',
      latticeBg: '#fffdf8',
      gridLine: '#efe5cc',
      cellAlive: '#d97706',
      borderAbsorbing: 'rgba(220, 38, 38, 0.72)',
      borderToroidal: '#b45309',
      borderBounded: '#dc2626',
      hoverFill: 'rgba(120, 53, 15, 0.09)',
      hoverStroke: 'rgba(120, 53, 15, 0.45)',
      previewFill: 'rgba(217, 119, 6, 0.36)',
      previewStroke: 'rgba(180, 83, 9, 0.85)',
      selectionFill: 'rgba(2, 132, 199, 0.14)',
      selectionStroke: 'rgba(2, 132, 199, 0.9)',
    }),
    monochrome: Object.freeze({
      name: 'Classic Mono',
      canvasBg: '#f4f4f5',
      latticeBg: '#ffffff',
      gridLine: '#e4e4e7',
      cellAlive: '#18181b',
      borderAbsorbing: 'rgba(220, 38, 38, 0.72)',
      borderToroidal: '#475569',
      borderBounded: '#dc2626',
      hoverFill: 'rgba(24, 24, 27, 0.1)',
      hoverStroke: 'rgba(24, 24, 27, 0.5)',
      previewFill: 'rgba(24, 24, 27, 0.3)',
      previewStroke: 'rgba(24, 24, 27, 0.85)',
      selectionFill: 'rgba(2, 132, 199, 0.14)',
      selectionStroke: 'rgba(2, 132, 199, 0.92)',
    }),
  });

  const GRID_MIN_CELL_SIZE = 6;

  // Multi-stop age heatmap control points (log-mapped from age 1..120+)
  const HEAT_STOPS_DARK = [
    { t: 0.0, rgb: [254, 240, 138] },  // Age 1: bright gold spark
    { t: 0.16, rgb: [52, 211, 153] },  // Young: vibrant emerald
    { t: 0.38, rgb: [34, 211, 238] },  // Active: electric cyan
    { t: 0.68, rgb: [99, 102, 241] },  // Mature: indigo
    { t: 1.0, rgb: [217, 70, 239] },   // Ancient still life: magenta-violet
  ];

  const HEAT_STOPS_LIGHT = [
    { t: 0.0, rgb: [234, 88, 12] },    // Age 1: vivid tangerine spark
    { t: 0.16, rgb: [5, 150, 105] },   // Young: deep emerald
    { t: 0.38, rgb: [2, 132, 199] },   // Active: ocean cyan
    { t: 0.68, rgb: [79, 70, 229] },   // Mature: deep indigo
    { t: 1.0, rgb: [162, 28, 175] },   // Ancient still life: deep magenta
  ];

  const THEME_RGB_DARK = Object.freeze({
    emerald: [52, 211, 153],
    cyan: [56, 189, 248],
    amber: [251, 191, 36],
    monochrome: [248, 250, 252],
  });

  const THEME_RGB_LIGHT = Object.freeze({
    emerald: [5, 150, 105],
    cyan: [2, 132, 199],
    amber: [217, 119, 6],
    monochrome: [24, 24, 27],
  });

  function sampleGradientRGB(stops, t) {
    const clamped = Math.max(0, Math.min(1, t));
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (clamped >= a.t && clamped <= b.t) {
        const local = b.t === a.t ? 0 : (clamped - a.t) / (b.t - a.t);
        return [
          Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * local),
          Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * local),
          Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * local),
        ];
      }
    }
    return stops[stops.length - 1].rgb.slice();
  }

  // Precomputed 256-entry age -> RGB/CSS tables (zero per-cell allocation during rendering).
  function buildAgeLookup(stops) {
    const css = new Array(256);
    const rgb = new Array(256);
    const logMax = Math.log(120);
    for (let age = 0; age < 256; age++) {
      const t = age <= 1 ? 0 : Math.min(1, Math.log(age) / logMax);
      const c = sampleGradientRGB(stops, t);
      rgb[age] = c;
      css[age] = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }
    return Object.freeze({ css, rgb });
  }

  const AGE_LUT_DARK = buildAgeLookup(HEAT_STOPS_DARK);
  const AGE_LUT_LIGHT = buildAgeLookup(HEAT_STOPS_LIGHT);

  function buildTrailBuckets(rgb, maxAlpha) {
    const buckets = new Array(16);
    buckets[0] = 'transparent';
    for (let i = 1; i < 16; i++) {
      const alpha = ((i / 15) * maxAlpha).toFixed(3);
      buckets[i] = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
    }
    return buckets;
  }

  function getAgeLookup(colorMode) {
    return colorMode === 'light' ? AGE_LUT_LIGHT : AGE_LUT_DARK;
  }

  function getThemeRGB(themeName, colorMode) {
    const bank = colorMode === 'light' ? THEME_RGB_LIGHT : THEME_RGB_DARK;
    return bank[themeName] || bank.emerald;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  class CanvasRenderer {
    constructor(canvas, lattice, options = {}) {
      if (!canvas || typeof canvas.getContext !== 'function') {
        throw new TypeError('CanvasRenderer requires a valid HTMLCanvasElement.');
      }
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.lattice = lattice;

      const {
        theme = 'emerald',
        colorMode = 'dark',
        showGrid = true,
        showTrails = false,
        colorByAge = false,
        minCellSize = 6,
        maxCellSize = 48,
        viewportLocked = true,
        initialCellSize = null,
        onNeedMoreGrid = null,
      } = options;

      this.themeName = THEMES[theme] ? theme : 'emerald';
      this.colorMode = colorMode === 'light' ? 'light' : 'dark';
      this.theme = this._resolveTheme();
      this.showGrid = Boolean(showGrid);
      this.showTrails = Boolean(showTrails);
      this.colorByAge = Boolean(colorByAge);
      this._trailBuckets = this._buildActiveTrailBuckets();
      this.minCellSize = minCellSize;
      this.maxCellSize = maxCellSize;
      this.viewportLocked = Boolean(viewportLocked);
      this.onNeedMoreGrid = typeof onNeedMoreGrid === 'function' ? onNeedMoreGrid : null;

      this.cssWidth = 0;
      this.cssHeight = 0;
      this.dpr = 1;

      this.cellSize = initialCellSize ? clamp(initialCellSize, minCellSize, maxCellSize) : 14;
      this.offsetX = 0;
      this.offsetY = 0;

      this.hoverCell = null;
      this.preview = null;
      this.selection = null;
      this.brushSize = '1';
      this.symmetryMode = 'none';
      this.showBrushOverlay = true;

      // Reusable per-column pixel coordinate buffers (O(C) per frame).
      this._colX = new Int32Array(0);
      this._colW = new Int32Array(0);

      this.resizeCanvas({ preserveCenter: false });
      if (initialCellSize) {
        this.centerGrid();
      } else {
        this.fitToView();
      }
    }

    setLattice(lattice, { refit = false, recenter = false } = {}) {
      this.lattice = lattice;
      if (refit) {
        this.fitToView();
      } else if (recenter) {
        this.centerGrid();
      } else {
        this.clampCamera();
      }
      this.render();
    }

    _resolveTheme() {
      const bank = this.colorMode === 'light' ? THEMES_LIGHT : THEMES;
      return bank[this.themeName] || bank.emerald;
    }

    _buildActiveTrailBuckets() {
      const rgb = this.colorByAge
        ? this.colorMode === 'light'
          ? [2, 132, 199]
          : [34, 211, 238]
        : getThemeRGB(this.themeName, this.colorMode);
      const maxAlpha = this.colorMode === 'light' ? 0.34 : 0.42;
      return buildTrailBuckets(rgb, maxAlpha);
    }

    setTheme(themeName, { render = true } = {}) {
      if (!THEMES[themeName]) {
        throw new Error(`Unknown theme "${themeName}". Available: ${Object.keys(THEMES).join(', ')}`);
      }
      this.themeName = themeName;
      this.theme = this._resolveTheme();
      this._trailBuckets = this._buildActiveTrailBuckets();
      if (render) {
        this.render();
      }
    }

    setColorMode(mode, { render = true } = {}) {
      this.colorMode = mode === 'light' ? 'light' : 'dark';
      this.theme = this._resolveTheme();
      this._trailBuckets = this._buildActiveTrailBuckets();
      if (render) {
        this.render();
      }
    }

    setShowGrid(visible, { render = true } = {}) {
      this.showGrid = Boolean(visible);
      if (render) {
        this.render();
      }
    }

    setShowTrails(visible, { render = true } = {}) {
      this.showTrails = Boolean(visible);
      if (render) {
        this.render();
      }
    }

    setColorByAge(enabled, { render = true } = {}) {
      this.colorByAge = Boolean(enabled);
      this._trailBuckets = this._buildActiveTrailBuckets();
      if (render) {
        this.render();
      }
    }

    setBrushConfig(config = {}, { render = true } = {}) {
      let changed = false;
      if (config.brushSize !== undefined && config.brushSize !== this.brushSize) {
        this.brushSize = String(config.brushSize);
        changed = true;
      }
      if (config.symmetryMode !== undefined && config.symmetryMode !== this.symmetryMode) {
        this.symmetryMode = String(config.symmetryMode);
        changed = true;
      }
      if (config.showBrushOverlay !== undefined) {
        const nextShow = Boolean(config.showBrushOverlay);
        if (nextShow !== this.showBrushOverlay) {
          this.showBrushOverlay = nextShow;
          changed = true;
        }
      }
      if (changed && render) {
        this.render();
      }
    }

    setHoverCell(cell, { render = true } = {}) {
      const prev = this.hoverCell;
      const same =
        (!prev && !cell) ||
        (prev && cell && prev.row === cell.row && prev.col === cell.col);
      if (same) {
        return;
      }
      this.hoverCell = cell ? { row: cell.row, col: cell.col } : null;
      if (render) {
        this.render();
      }
    }

    setPreview(matrix, anchorRow = 0, anchorCol = 0, options = {}) {
      const opts = !matrix && anchorRow && typeof anchorRow === 'object' ? anchorRow : options;
      const shouldRender = opts.render !== false;
      if (!matrix) {
        if (this.preview !== null) {
          this.preview = null;
          if (shouldRender) {
            this.render();
          }
        }
        return;
      }
      this.preview = { matrix, anchorRow, anchorCol };
      if (shouldRender) {
        this.render();
      }
    }

    setSelection(rect, { render = true } = {}) {
      if (!rect) {
        if (this.selection !== null) {
          this.selection = null;
          if (render) {
            this.render();
          }
        }
        return;
      }

      const startRow = Math.max(0, Math.min(rect.startRow, rect.endRow));
      const endRow = Math.min(this.lattice.rows - 1, Math.max(rect.startRow, rect.endRow));
      const startCol = Math.max(0, Math.min(rect.startCol, rect.endCol));
      const endCol = Math.min(this.lattice.cols - 1, Math.max(rect.startCol, rect.endCol));

      if (startRow > endRow || startCol > endCol) {
        if (this.selection !== null) {
          this.selection = null;
          if (render) {
            this.render();
          }
        }
        return;
      }

      const prev = this.selection;
      if (
        prev &&
        prev.startRow === startRow &&
        prev.endRow === endRow &&
        prev.startCol === startCol &&
        prev.endCol === endCol
      ) {
        return;
      }

      this.selection = { startRow, endRow, startCol, endCol };
      if (render) {
        this.render();
      }
    }

    resizeCanvas({ preserveCenter = true } = {}) {
      const rect = this.canvas.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || 640));
      const nextHeight = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || 400));
      const dpr = Math.max(1, global.devicePixelRatio || 1);

      if (preserveCenter && this.cssWidth > 0 && this.cssHeight > 0) {
        this.offsetX += (nextWidth - this.cssWidth) / 2;
        this.offsetY += (nextHeight - this.cssHeight) / 2;
      }

      this.cssWidth = nextWidth;
      this.cssHeight = nextHeight;
      this.dpr = dpr;

      const targetW = Math.round(nextWidth * dpr);
      const targetH = Math.round(nextHeight * dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }

      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // In viewportLocked mode, keep the entire grid cleanly visible with zero clipped borders
      if (this.viewportLocked && this.lattice) {
        const fitSize = this.getMinFitCellSize();
        const neededRows = Math.max(1, Math.floor(nextHeight / this.cellSize));
        const neededCols = Math.max(1, Math.floor(nextWidth / this.cellSize));
        if ((neededRows > this.lattice.rows || neededCols > this.lattice.cols) && this.onNeedMoreGrid) {
          this.onNeedMoreGrid(
            Math.max(this.lattice.rows, neededRows),
            Math.max(this.lattice.cols, neededCols),
            this.cellSize
          );
        } else if (this.cellSize < fitSize) {
          this.cellSize = clamp(fitSize, this.minCellSize, this.maxCellSize);
        }
        this.clampCamera();
      }

      return { width: nextWidth, height: nextHeight, dpr };
    }

    // Largest cellSize at which the entire lattice fits inside the viewport without clipping borders.
    getMinFitCellSize() {
      if (!this.lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return this.minCellSize;
      }
      return Math.min(this.cssWidth / this.lattice.cols, this.cssHeight / this.lattice.rows);
    }

    centerGrid() {
      if (!this.lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return;
      }
      const gridPixelW = this.lattice.cols * this.cellSize;
      const gridPixelH = this.lattice.rows * this.cellSize;
      this.offsetX = Math.floor((this.cssWidth - gridPixelW) / 2);
      this.offsetY = Math.floor((this.cssHeight - gridPixelH) / 2);
      this.clampCamera();
    }

    clampCamera() {
      if (!this.viewportLocked || !this.lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return;
      }
      const gridW = this.lattice.cols * this.cellSize;
      const gridH = this.lattice.rows * this.cellSize;

      if (gridW > this.cssWidth) {
        this.offsetX = clamp(this.offsetX, this.cssWidth - gridW, 0);
      } else {
        this.offsetX = Math.floor((this.cssWidth - gridW) / 2);
      }

      if (gridH > this.cssHeight) {
        this.offsetY = clamp(this.offsetY, this.cssHeight - gridH, 0);
      } else {
        this.offsetY = Math.floor((this.cssHeight - gridH) / 2);
      }
    }

    fitToView(padding = 24) {
      if (!this.lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return;
      }

      if (this.viewportLocked) {
        const rawFit = this.getMinFitCellSize();
        const snapped = rawFit >= 6 ? Math.floor(rawFit * 2) / 2 : rawFit;
        this.cellSize = clamp(snapped, this.minCellSize, this.maxCellSize);
        this.centerGrid();
        return;
      }

      const availW = Math.max(1, this.cssWidth - padding * 2);
      const availH = Math.max(1, this.cssHeight - padding * 2);

      const rawSize = Math.min(availW / this.lattice.cols, availH / this.lattice.rows);
      const snapped = rawSize >= 4 ? Math.floor(rawSize) : rawSize;
      this.cellSize = clamp(snapped, this.minCellSize, this.maxCellSize);

      const gridPixelW = this.lattice.cols * this.cellSize;
      const gridPixelH = this.lattice.rows * this.cellSize;
      this.offsetX = Math.floor((this.cssWidth - gridPixelW) / 2);
      this.offsetY = Math.floor((this.cssHeight - gridPixelH) / 2);
    }

    panBy(dx, dy) {
      this.offsetX += dx;
      this.offsetY += dy;
      this.clampCamera();
      this.render();
    }

    canPan() {
      if (!this.lattice) return false;
      const gridW = this.lattice.cols * this.cellSize;
      const gridH = this.lattice.rows * this.cellSize;
      return gridW > this.cssWidth + 1 || gridH > this.cssHeight + 1;
    }

    // Cursor-anchored zoom; in viewportLocked mode, zooming past fit expands the lattice via onNeedMoreGrid.
    zoomAt(factor, pivotX = this.cssWidth / 2, pivotY = this.cssHeight / 2) {
      const oldSize = this.cellSize;
      let nextSize = clamp(oldSize * factor, this.minCellSize, this.maxCellSize);

      if (this.viewportLocked && this.lattice) {
        const fitSize = this.getMinFitCellSize();

        if (nextSize < fitSize - 0.01) {
          if (this.onNeedMoreGrid) {
            const neededRows = Math.max(1, Math.floor(this.cssHeight / nextSize));
            const neededCols = Math.max(1, Math.floor(this.cssWidth / nextSize));
            this.cellSize = nextSize;
            this.onNeedMoreGrid(
              Math.max(this.lattice.rows, neededRows),
              Math.max(this.lattice.cols, neededCols),
              nextSize
            );
            this.centerGrid();
            this.render();
            return;
          }
          nextSize = clamp(fitSize, this.minCellSize, this.maxCellSize);
        }
      }

      if (nextSize === oldSize) {
        return;
      }

      const scale = nextSize / oldSize;
      this.offsetX = pivotX - (pivotX - this.offsetX) * scale;
      this.offsetY = pivotY - (pivotY - this.offsetY) * scale;
      this.cellSize = nextSize;
      this.clampCamera();
      this.render();
    }

    getCameraState() {
      return {
        cellSize: this.cellSize,
        offsetX: this.offsetX,
        offsetY: this.offsetY,
        minCellSize: this.minCellSize,
        maxCellSize: this.maxCellSize,
      };
    }

    cellToScreen(row, col) {
      return {
        x: this.offsetX + col * this.cellSize,
        y: this.offsetY + row * this.cellSize,
        size: this.cellSize,
      };
    }

    screenToCell(cssX, cssY) {
      const col = Math.floor((cssX - this.offsetX) / this.cellSize);
      const row = Math.floor((cssY - this.offsetY) / this.cellSize);
      const inBounds = this.lattice ? this.lattice.isInBounds(row, col) : false;
      return { row, col, inBounds };
    }

    // Inclusive visible cell bounds for viewport frustum culling.
    getVisibleCellBounds() {
      const rows = this.lattice.rows;
      const cols = this.lattice.cols;
      const startRow = Math.max(0, Math.floor(-this.offsetY / this.cellSize));
      const endRow = Math.min(rows - 1, Math.floor((this.cssHeight - this.offsetY) / this.cellSize));
      const startCol = Math.max(0, Math.floor(-this.offsetX / this.cellSize));
      const endCol = Math.min(cols - 1, Math.floor((this.cssWidth - this.offsetX) / this.cellSize));
      return { startRow, endRow, startCol, endCol };
    }

    render() {
      const ctx = this.ctx;
      const lattice = this.lattice;
      const theme = this.theme;
      if (!ctx || !lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return;
      }

      const cellSize = this.cellSize;
      const offsetX = this.offsetX;
      const offsetY = this.offsetY;
      const gridW = lattice.cols * cellSize;
      const gridH = lattice.rows * cellSize;

      ctx.fillStyle = theme.canvasBg;
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

      const planeX = Math.floor(offsetX);
      const planeY = Math.floor(offsetY);
      const planeW = Math.ceil(offsetX + gridW) - planeX;
      const planeH = Math.ceil(offsetY + gridH) - planeY;

      ctx.fillStyle = theme.latticeBg;
      ctx.fillRect(planeX, planeY, planeW, planeH);

      const { startRow, endRow, startCol, endCol } = this.getVisibleCellBounds();
      const drawGridLines = this.showGrid && cellSize >= GRID_MIN_CELL_SIZE;
      const inset = drawGridLines ? 1 : 0;

      if (startRow <= endRow && startCol <= endCol) {
        const cells = lattice.cells;
        const ages = lattice.ages;
        const trails = lattice.trails;
        const cols = lattice.cols;
        const useAgeHeat = this.colorByAge && ages;
        const useTrails = this.showTrails && trails;
        const ageCss = useAgeHeat ? getAgeLookup(this.colorMode).css : null;
        const trailBuckets = this._trailBuckets;

        if (this._colX.length < cols) {
          this._colX = new Int32Array(cols);
          this._colW = new Int32Array(cols);
        }
        const colX = this._colX;
        const colW = this._colW;
        let prevX = Math.floor(offsetX + startCol * cellSize);
        for (let c = startCol; c <= endCol; c++) {
          const nextX = Math.floor(offsetX + (c + 1) * cellSize);
          colX[c] = prevX + inset;
          colW[c] = Math.max(1, nextX - prevX - inset);
          prevX = nextX;
        }

        let prevY = Math.floor(offsetY + startRow * cellSize);
        if (!useAgeHeat && !useTrails) {
          ctx.fillStyle = theme.cellAlive;
          for (let r = startRow; r <= endRow; r++) {
            const rowOffset = r * cols;
            const nextY = Math.floor(offsetY + (r + 1) * cellSize);
            const cellH = Math.max(1, nextY - prevY - inset);
            const py = prevY + inset;
            prevY = nextY;

            for (let c = startCol; c <= endCol; c++) {
              if (cells[rowOffset + c] === ALIVE) {
                ctx.fillRect(colX[c], py, colW[c], cellH);
              }
            }
          }
        } else {
          let lastFill = '';
          for (let r = startRow; r <= endRow; r++) {
            const rowOffset = r * cols;
            const nextY = Math.floor(offsetY + (r + 1) * cellSize);
            const cellH = Math.max(1, nextY - prevY - inset);
            const py = prevY + inset;
            prevY = nextY;

            for (let c = startCol; c <= endCol; c++) {
              const idx = rowOffset + c;
              if (cells[idx] === ALIVE) {
                const fill = useAgeHeat ? ageCss[ages[idx] || 1] : theme.cellAlive;
                if (fill !== lastFill) {
                  ctx.fillStyle = fill;
                  lastFill = fill;
                }
                ctx.fillRect(colX[c], py, colW[c], cellH);
              } else if (useTrails && trails[idx] > 0) {
                const bucket = ((trails[idx] * 15) / 255) | 0;
                if (bucket > 0) {
                  const fill = trailBuckets[bucket];
                  if (fill !== lastFill) {
                    ctx.fillStyle = fill;
                    lastFill = fill;
                  }
                  ctx.fillRect(colX[c], py, colW[c], cellH);
                }
              }
            }
          }
        }
      }

      if (drawGridLines && startRow <= endRow && startCol <= endCol) {
        ctx.beginPath();
        ctx.strokeStyle = theme.gridLine;
        ctx.lineWidth = 1;

        const minY = Math.max(0, Math.floor(offsetY + startRow * cellSize));
        const maxY = Math.min(this.cssHeight, Math.ceil(offsetY + (endRow + 1) * cellSize));
        const minX = Math.max(0, Math.floor(offsetX + startCol * cellSize));
        const maxX = Math.min(this.cssWidth, Math.ceil(offsetX + (endCol + 1) * cellSize));

        for (let c = startCol; c <= endCol + 1; c++) {
          const x = Math.floor(offsetX + c * cellSize) + 0.5;
          ctx.moveTo(x, minY);
          ctx.lineTo(x, maxY);
        }

        for (let r = startRow; r <= endRow + 1; r++) {
          const y = Math.floor(offsetY + r * cellSize) + 0.5;
          ctx.moveTo(minX, y);
          ctx.lineTo(maxX, y);
        }

        ctx.stroke();
      }

      // Boundary topology border clamped inside canvas frame to avoid edge clipping.
      ctx.save();
      ctx.lineWidth = 1.5;
      if (lattice.boundaryMode === BoundaryMode.TOROIDAL) {
        ctx.strokeStyle = theme.borderToroidal;
        ctx.setLineDash([6, 4]);
      } else if (lattice.boundaryMode === BoundaryMode.ABSORBING) {
        ctx.strokeStyle = theme.borderAbsorbing;
        ctx.setLineDash([2, 4]);
      } else {
        ctx.strokeStyle = theme.borderBounded;
        ctx.setLineDash([]);
      }
      const bx0 = Math.max(1, planeX) + 0.5;
      const by0 = Math.max(1, planeY) + 0.5;
      const bx1 = Math.min(this.cssWidth - 1, planeX + planeW) - 0.5;
      const by1 = Math.min(this.cssHeight - 1, planeY + planeH) - 0.5;
      ctx.strokeRect(bx0, by0, Math.max(1, bx1 - bx0), Math.max(1, by1 - by0));
      ctx.restore();

      if (this.showBrushOverlay && this.symmetryMode !== 'none') {
        this._renderSymmetryGuides(ctx, planeX, planeY, planeW, planeH);
      }
      if (this.selection) {
        this._renderSelection(ctx);
      }
      if (this.preview) {
        this._renderPreview(ctx, inset);
      }
      if (this.hoverCell && lattice.isInBounds(this.hoverCell.row, this.hoverCell.col)) {
        this._renderHoverBrush(ctx);
      }
    }

    _renderSymmetryGuides(ctx, planeX, planeY, planeW, planeH) {
      const mirrorH = this.symmetryMode === 'horizontal' || this.symmetryMode === 'quad';
      const mirrorV = this.symmetryMode === 'vertical' || this.symmetryMode === 'quad';
      const gridW = this.lattice.cols * this.cellSize;
      const gridH = this.lattice.rows * this.cellSize;

      const minX = Math.max(0, planeX);
      const maxX = Math.min(this.cssWidth, planeX + planeW);
      const minY = Math.max(0, planeY);
      const maxY = Math.min(this.cssHeight, planeY + planeH);

      ctx.save();
      ctx.strokeStyle = this.theme.selectionStroke;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();

      if (mirrorH) {
        const cx = Math.floor(this.offsetX + gridW / 2) + 0.5;
        if (cx >= minX && cx <= maxX) {
          ctx.moveTo(cx, minY);
          ctx.lineTo(cx, maxY);
        }
      }
      if (mirrorV) {
        const cy = Math.floor(this.offsetY + gridH / 2) + 0.5;
        if (cy >= minY && cy <= maxY) {
          ctx.moveTo(minX, cy);
          ctx.lineTo(maxX, cy);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    /**
     * Renders the hover cursor reticle — expands to the active brush footprint (1x1, 3x3, 5x5, Spray)
     * and shows live mirrored ghost reticles when Mirror Symmetry is enabled in Draw mode.
     */
    _renderHoverBrush(ctx) {
      const lattice = this.lattice;
      const theme = this.theme;
      const cellSize = this.cellSize;
      const offsetX = this.offsetX;
      const offsetY = this.offsetY;
      const { row, col } = this.hoverCell;

      const useBrush = this.showBrushOverlay;
      const brushSize = useBrush ? this.brushSize : '1';
      const sym = useBrush ? this.symmetryMode : 'none';
      const mirrorH = sym === 'horizontal' || sym === 'quad';
      const mirrorV = sym === 'vertical' || sym === 'quad';

      const centers = [{ row, col, primary: true }];
      const addMirror = (mr, mc) => {
        for (let i = 0; i < centers.length; i++) {
          if (centers[i].row === mr && centers[i].col === mc) return;
        }
        centers.push({ row: mr, col: mc, primary: false });
      };

      if (mirrorH) addMirror(row, lattice.cols - 1 - col);
      if (mirrorV) addMirror(lattice.rows - 1 - row, col);
      if (mirrorH && mirrorV) addMirror(lattice.rows - 1 - row, lattice.cols - 1 - col);

      ctx.save();
      if (brushSize === 'spray') {
        const radiusPx = 3.35 * cellSize;
        for (let i = 0; i < centers.length; i++) {
          const c = centers[i];
          const cx = offsetX + (c.col + 0.5) * cellSize;
          const cy = offsetY + (c.row + 0.5) * cellSize;

          ctx.globalAlpha = c.primary ? 1 : 0.65;
          ctx.fillStyle = theme.hoverFill;
          ctx.beginPath();
          ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = c.primary ? theme.hoverStroke : theme.selectionStroke;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.stroke();

          // Crisp center dot
          ctx.setLineDash([]);
          const x0 = Math.floor(offsetX + c.col * cellSize);
          const y0 = Math.floor(offsetY + c.row * cellSize);
          const w = Math.max(1, Math.floor(offsetX + (c.col + 1) * cellSize) - x0);
          const h = Math.max(1, Math.floor(offsetY + (c.row + 1) * cellSize) - y0);
          ctx.fillStyle = c.primary ? theme.hoverStroke : theme.selectionStroke;
          ctx.globalAlpha = 0.55;
          ctx.fillRect(x0, y0, w, h);
        }
        ctx.restore();
        return;
      }

      const rad = brushSize === '5' ? 2 : brushSize === '3' ? 1 : 0;
      for (let i = 0; i < centers.length; i++) {
        const c = centers[i];
        const r0 = Math.max(0, c.row - rad);
        const r1 = Math.min(lattice.rows - 1, c.row + rad);
        const c0 = Math.max(0, c.col - rad);
        const c1 = Math.min(lattice.cols - 1, c.col + rad);

        const x0 = Math.floor(offsetX + c0 * cellSize);
        const y0 = Math.floor(offsetY + r0 * cellSize);
        const w = Math.max(1, Math.floor(offsetX + (c1 + 1) * cellSize) - x0);
        const h = Math.max(1, Math.floor(offsetY + (r1 + 1) * cellSize) - y0);

        ctx.globalAlpha = c.primary ? 1 : 0.72;
        ctx.fillStyle = theme.hoverFill;
        ctx.fillRect(x0, y0, w, h);

        if (cellSize >= 5 || rad > 0) {
          ctx.strokeStyle = c.primary ? theme.hoverStroke : theme.selectionStroke;
          ctx.lineWidth = 1;
          ctx.setLineDash(c.primary ? [] : [3, 2]);
          ctx.strokeRect(x0 + 0.5, y0 + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));
        }
      }
      ctx.restore();
    }

    _renderSelection(ctx) {
      const lattice = this.lattice;
      const startRow = Math.max(0, Math.min(this.selection.startRow, lattice.rows - 1));
      const endRow = Math.max(0, Math.min(this.selection.endRow, lattice.rows - 1));
      const startCol = Math.max(0, Math.min(this.selection.startCol, lattice.cols - 1));
      const endCol = Math.max(0, Math.min(this.selection.endCol, lattice.cols - 1));

      if (startRow > endRow || startCol > endCol) {
        return;
      }

      const cellSize = this.cellSize;
      const x0 = Math.floor(this.offsetX + startCol * cellSize);
      const y0 = Math.floor(this.offsetY + startRow * cellSize);
      const x1 = Math.floor(this.offsetX + (endCol + 1) * cellSize);
      const y1 = Math.floor(this.offsetY + (endRow + 1) * cellSize);
      const w = Math.max(1, x1 - x0);
      const h = Math.max(1, y1 - y0);

      ctx.save();
      ctx.fillStyle = this.theme.selectionFill;
      ctx.fillRect(x0, y0, w, h);

      ctx.strokeStyle = this.theme.selectionStroke;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 + 0.75, y0 + 0.75, Math.max(1, w - 1.5), Math.max(1, h - 1.5));

      // Subtle Excel-style bottom-right selection handle
      if (w >= 10 && h >= 10) {
        ctx.fillStyle = this.theme.selectionStroke;
        ctx.fillRect(x1 - 4, y1 - 4, 5, 5);
      }
      ctx.restore();
    }

    _renderPreview(ctx, inset) {
      const { matrix, anchorRow, anchorCol } = this.preview;
      const lattice = this.lattice;
      const theme = this.theme;
      const cellSize = this.cellSize;
      const offsetX = this.offsetX;
      const offsetY = this.offsetY;
      const toroidal = lattice.boundaryMode === BoundaryMode.TOROIDAL;

      ctx.fillStyle = theme.previewFill;
      ctx.strokeStyle = theme.previewStroke;
      ctx.lineWidth = 1;

      for (let r = 0; r < matrix.length; r++) {
        const row = matrix[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] !== ALIVE) {
            continue;
          }
          let gr = anchorRow + r;
          let gc = anchorCol + c;
          if (toroidal) {
            gr = ((gr % lattice.rows) + lattice.rows) % lattice.rows;
            gc = ((gc % lattice.cols) + lattice.cols) % lattice.cols;
          } else if (!lattice.isInBounds(gr, gc)) {
            continue;
          }

          const x0 = Math.floor(offsetX + gc * cellSize);
          const y0 = Math.floor(offsetY + gr * cellSize);
          const x1 = Math.floor(offsetX + (gc + 1) * cellSize);
          const y1 = Math.floor(offsetY + (gr + 1) * cellSize);
          const w = Math.max(1, x1 - x0 - inset);
          const h = Math.max(1, y1 - y0 - inset);

          ctx.fillRect(x0 + inset, y0 + inset, w, h);
          if (cellSize >= 8) {
            ctx.strokeRect(x0 + inset + 0.5, y0 + inset + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));
          }
        }
      }
    }
  }

  const RendererAPI = Object.freeze({
    THEMES,
    THEMES_LIGHT,
    GRID_MIN_CELL_SIZE,
    getAgeLookup,
    getThemeRGB,
    CanvasRenderer,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RendererAPI;
  } else {
    global.GameOfLife = Object.assign(global.GameOfLife || {}, RendererAPI);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
