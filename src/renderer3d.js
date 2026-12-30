/**
 * Orthographic 3D graph renderer for Conway's Game of Life (X = Cols, Z = Rows, Y = Age/Wave).
 * Uses O(R * C) back-to-front painter's traversal and precomputed height/shade lookup tables.
 */
(function (global) {
  'use strict';

  const G =
    typeof module !== 'undefined' && module.exports
      ? Object.assign({}, require('./automaton.js'), require('./renderer.js'))
      : global.GameOfLife;
  const { ALIVE, BoundaryMode, THEMES, THEMES_LIGHT, getAgeLookup, getThemeRGB } = G;

  const DEFAULT_YAW = 0.66;
  const DEFAULT_PITCH = 0.62;
  const MIN_PITCH = 0.24;
  const MAX_PITCH = 1.32;
  const MIN_SCALE = 3;
  const MAX_SCALE = 44;
  const TRAIL_HEIGHT_SCALE = 0.85 / 255;

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function shadeRGB(rgb, factor, alpha = 1) {
    const r = Math.min(255, Math.max(0, Math.round(rgb[0] * factor)));
    const g = Math.min(255, Math.max(0, Math.round(rgb[1] * factor)));
    const b = Math.min(255, Math.max(0, Math.round(rgb[2] * factor)));
    return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})` : `rgb(${r}, ${g}, ${b})`;
  }

  // Precomputed 256-entry height lookup tables (zero Math.log or divisions in the render loop)
  const AGE_HEIGHT_LUT = new Float32Array(256);
  const WAVE_HEIGHT_LUT = new Float32Array(256);
  for (let age = 0; age < 256; age++) {
    AGE_HEIGHT_LUT[age] = 0.65 + 1.55 * Math.log(1 + Math.max(1, age));
    WAVE_HEIGHT_LUT[age] = 1.1 + 4.6 / (1 + 0.34 * Math.max(0, age - 1));
  }

  // Precomputed 256-entry 3D shaded CSS string tables for Age Heatmap (zero string allocations/frame)
  function buildAge3DShades(colorMode) {
    const isLight = colorMode === 'light';
    const rgbLut = getAgeLookup(colorMode).rgb;
    const top = new Array(256);
    const sideX = new Array(256);
    const sideZ = new Array(256);
    const fTop = isLight ? 1.1 : 1.08;
    const fX = isLight ? 0.84 : 0.78;
    const fZ = isLight ? 0.64 : 0.56;
    for (let age = 0; age < 256; age++) {
      const rgb = rgbLut[age];
      top[age] = shadeRGB(rgb, fTop);
      sideX[age] = shadeRGB(rgb, fX);
      sideZ[age] = shadeRGB(rgb, fZ);
    }
    return Object.freeze({ top, sideX, sideZ });
  }

  function buildTrail3DShades(rgb, maxAlpha) {
    const top = new Array(16);
    const sideX = new Array(16);
    const sideZ = new Array(16);
    top[0] = 'transparent';
    sideX[0] = 'transparent';
    sideZ[0] = 'transparent';
    for (let i = 1; i < 16; i++) {
      const alpha = (i / 15) * maxAlpha;
      top[i] = shadeRGB(rgb, 1.05, alpha);
      sideX[i] = shadeRGB(rgb, 0.75, alpha);
      sideZ[i] = shadeRGB(rgb, 0.55, alpha);
    }
    return { top, sideX, sideZ };
  }

  const AGE_3D_DARK = buildAge3DShades('dark');
  const AGE_3D_LIGHT = buildAge3DShades('light');

  // Hoisted geometry helpers (zero per-frame closure allocations)
  function drawPlinthEdge(ctx, pA, pB, slabDrop, fill) {
    ctx.beginPath();
    ctx.moveTo(pA[0], pA[1]);
    ctx.lineTo(pB[0], pB[1]);
    ctx.lineTo(pB[0], pB[1] + slabDrop);
    ctx.lineTo(pA[0], pA[1] + slabDrop);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function drawVoxelPillar(
    ctx,
    bx,
    by,
    dy,
    hxX,
    hxY,
    hzX,
    hzY,
    showPosX,
    showPosZ,
    topFill,
    sideXFill,
    sideZFill
  ) {
    const b00x = bx - hxX - hzX;
    const b00y = by - hxY - hzY;
    const b10x = bx + hxX - hzX;
    const b10y = by + hxY - hzY;
    const b11x = bx + hxX + hzX;
    const b11y = by + hxY + hzY;
    const b01x = bx - hxX + hzX;
    const b01y = by - hxY + hzY;

    // X-normal visible side wall
    ctx.beginPath();
    if (showPosX) {
      ctx.moveTo(b10x, b10y);
      ctx.lineTo(b11x, b11y);
      ctx.lineTo(b11x, b11y + dy);
      ctx.lineTo(b10x, b10y + dy);
    } else {
      ctx.moveTo(b00x, b00y);
      ctx.lineTo(b01x, b01y);
      ctx.lineTo(b01x, b01y + dy);
      ctx.lineTo(b00x, b00y + dy);
    }
    ctx.closePath();
    ctx.fillStyle = sideXFill;
    ctx.fill();

    // Z-normal visible side wall
    ctx.beginPath();
    if (showPosZ) {
      ctx.moveTo(b01x, b01y);
      ctx.lineTo(b11x, b11y);
      ctx.lineTo(b11x, b11y + dy);
      ctx.lineTo(b01x, b01y + dy);
    } else {
      ctx.moveTo(b00x, b00y);
      ctx.lineTo(b10x, b10y);
      ctx.lineTo(b10x, b10y + dy);
      ctx.lineTo(b00x, b00y + dy);
    }
    ctx.closePath();
    ctx.fillStyle = sideZFill;
    ctx.fill();

    // Top face
    ctx.beginPath();
    ctx.moveTo(b00x, b00y + dy);
    ctx.lineTo(b10x, b10y + dy);
    ctx.lineTo(b11x, b11y + dy);
    ctx.lineTo(b01x, b01y + dy);
    ctx.closePath();
    ctx.fillStyle = topFill;
    ctx.fill();
  }

  class Graph3DRenderer {
    constructor(canvas, lattice, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.lattice = lattice;

      const {
        theme = 'emerald',
        colorMode = 'dark',
        showGrid = true,
        showTrails = false,
        colorByAge = true,
        heightMode = 'age',
      } = options;

      this.themeName = THEMES[theme] ? theme : 'emerald';
      this.colorMode = colorMode === 'light' ? 'light' : 'dark';
      this.showGrid = Boolean(showGrid);
      this.showTrails = Boolean(showTrails);
      this.colorByAge = Boolean(colorByAge);
      this.heightMode = heightMode === 'wave' ? 'wave' : 'age';

      this.cssWidth = 0;
      this.cssHeight = 0;
      this.dpr = 1;

      this.yaw = DEFAULT_YAW;
      this.pitch = DEFAULT_PITCH;
      this.scale = 10;
      this.panX = 0;
      this.panY = 0;

      this.selection = null;
      this._autoOrbit = false;
      this._orbitRaf = null;
      this._orbitLastTs = null;
      this._onOrbitFrame = this._onOrbitFrame.bind(this);

      // Cached static & trail 3D CSS shade strings (rebuilt only on appearance changes)
      this._staticShades = null;
      this._trail3D = null;
      this._rebuildShadeCaches();
    }

    _resolveTheme() {
      const bank = this.colorMode === 'light' ? THEMES_LIGHT : THEMES;
      return bank[this.themeName] || bank.emerald;
    }

    _rebuildShadeCaches() {
      const isLight = this.colorMode === 'light';
      const baseRgb = getThemeRGB(this.themeName, this.colorMode);
      this._staticShades = {
        top: shadeRGB(baseRgb, isLight ? 1.12 : 1.08),
        sideX: shadeRGB(baseRgb, isLight ? 0.84 : 0.78),
        sideZ: shadeRGB(baseRgb, isLight ? 0.64 : 0.56),
      };
      const trailRgb = this.colorByAge
        ? isLight
          ? [2, 132, 199]
          : [34, 211, 238]
        : baseRgb;
      this._trail3D = buildTrail3DShades(trailRgb, isLight ? 0.42 : 0.52);
    }

    setLattice(lattice) {
      this.lattice = lattice;
    }

    setTheme(themeName) {
      if (THEMES[themeName]) {
        this.themeName = themeName;
        this._rebuildShadeCaches();
      }
    }

    setColorMode(mode) {
      this.colorMode = mode === 'light' ? 'light' : 'dark';
      this._rebuildShadeCaches();
    }

    setShowGrid(visible) {
      this.showGrid = Boolean(visible);
    }

    setShowTrails(visible) {
      this.showTrails = Boolean(visible);
    }

    setColorByAge(enabled) {
      this.colorByAge = Boolean(enabled);
      this._rebuildShadeCaches();
    }

    setHeightMode(mode) {
      this.heightMode = mode === 'wave' ? 'wave' : 'age';
    }

    setSelection(rect) {
      this.selection = rect ? { ...rect } : null;
    }

    resizeCanvas() {
      const rect = this.canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || 640));
      const nextH = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || 400));
      const dpr = Math.max(1, global.devicePixelRatio || 1);

      this.cssWidth = nextW;
      this.cssHeight = nextH;
      this.dpr = dpr;

      const targetW = Math.round(nextW * dpr);
      const targetH = Math.round(nextH * dpr);
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    fitToView() {
      if (!this.lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return;
      }
      const cols = this.lattice.cols;
      const rows = this.lattice.rows;
      const cosY = Math.abs(Math.cos(this.yaw));
      const sinY = Math.abs(Math.sin(this.yaw));
      const sinP = Math.sin(this.pitch);
      const cosP = Math.cos(this.pitch);

      // Projected unit-scale bounds including vertical pillar headroom.
      const projW = cols * cosY + rows * sinY + 4;
      const projH = (cols * sinY + rows * cosY) * sinP + 9 * cosP + 4;

      const fitScale = Math.min((this.cssWidth * 0.86) / projW, (this.cssHeight * 0.84) / projH);
      this.scale = clamp(fitScale, MIN_SCALE, MAX_SCALE);
      this.panX = 0;
      this.panY = Math.round(this.scale * 2.2 * cosP);
    }

    resetCamera() {
      this.yaw = DEFAULT_YAW;
      this.pitch = DEFAULT_PITCH;
      this.fitToView();
      this.render();
    }

    orbitBy(dYaw, dPitch) {
      this.yaw = (this.yaw + dYaw) % (Math.PI * 2);
      this.pitch = clamp(this.pitch + dPitch, MIN_PITCH, MAX_PITCH);
      this.render();
    }

    panBy(dx, dy) {
      this.panX += dx;
      this.panY += dy;
      this.render();
    }

    centerGrid() {
      this.panX = 0;
      this.panY = Math.round(this.scale * 2.2 * Math.cos(this.pitch));
    }

    zoomAt(factor) {
      const next = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
      if (next === this.scale) return;
      const ratio = next / this.scale;
      this.panX *= ratio;
      this.panY *= ratio;
      this.scale = next;
      this.render();
    }

    canPan() {
      return true;
    }

    getCameraState() {
      return {
        cellSize: this.scale,
        yawDeg: Math.round((((this.yaw * 180) / Math.PI) % 360 + 360) % 360),
        pitchDeg: Math.round((this.pitch * 180) / Math.PI),
      };
    }

    setAutoOrbit(enabled) {
      this._autoOrbit = Boolean(enabled);
      if (this._autoOrbit) {
        if (this._orbitRaf === null && typeof global.requestAnimationFrame === 'function') {
          this._orbitLastTs = null;
          this._orbitRaf = global.requestAnimationFrame(this._onOrbitFrame);
        }
      } else if (this._orbitRaf !== null && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(this._orbitRaf);
        this._orbitRaf = null;
        this._orbitLastTs = null;
      }
    }

    _onOrbitFrame(ts) {
      if (!this._autoOrbit) {
        this._orbitRaf = null;
        return;
      }
      if (this._orbitLastTs !== null) {
        const dt = Math.min(0.05, (ts - this._orbitLastTs) / 1000);
        this.yaw = (this.yaw + dt * 0.28) % (Math.PI * 2);
        this.render();
      }
      this._orbitLastTs = ts;
      this._orbitRaf = global.requestAnimationFrame(this._onOrbitFrame);
    }

    _pillarHeight(age) {
      const idx = age < 0 ? 0 : age > 255 ? 255 : age | 0;
      return this.heightMode === 'wave' ? WAVE_HEIGHT_LUT[idx] : AGE_HEIGHT_LUT[idx];
    }

    render() {
      const ctx = this.ctx;
      const lattice = this.lattice;
      if (!ctx || !lattice || this.cssWidth <= 0 || this.cssHeight <= 0) {
        return;
      }

      const theme = this._resolveTheme();
      const isLight = this.colorMode === 'light';
      const rows = lattice.rows;
      const cols = lattice.cols;
      const halfC = cols / 2;
      const halfR = rows / 2;

      const cosY = Math.cos(this.yaw);
      const sinY = Math.sin(this.yaw);
      const cosP = Math.cos(this.pitch);
      const sinP = Math.sin(this.pitch);
      const scale = this.scale;

      const cx = this.cssWidth / 2 + this.panX;
      const cy = this.cssHeight / 2 + this.panY;

      // Linear 2D projection basis vectors (avoids trig inside cell loops).
      const uxX = cosY * scale;
      const uxY = sinY * sinP * scale;
      const uzX = -sinY * scale;
      const uzY = cosY * sinP * scale;
      const uyY = -cosP * scale;

      const project = (wx, wy, wz) => [
        cx + wx * uxX + wz * uzX,
        cy + wx * uxY + wz * uzY + wy * uyY,
      ];

      ctx.fillStyle = theme.canvasBg;
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

      const c00 = project(-halfC, 0, -halfR);
      const c10 = project(halfC, 0, -halfR);
      const c11 = project(halfC, 0, halfR);
      const c01 = project(-halfC, 0, halfR);

      const slabDrop = Math.max(4, Math.min(12, scale * 0.55));
      const plinthDark = isLight ? '#cbd5e1' : '#0a101b';
      const plinthMid = isLight ? '#dbe3ee' : '#0d1524';

      if (sinY >= 0) {
        drawPlinthEdge(ctx, c10, c11, slabDrop, plinthMid);
      } else {
        drawPlinthEdge(ctx, c00, c01, slabDrop, plinthMid);
      }
      if (cosY >= 0) {
        drawPlinthEdge(ctx, c01, c11, slabDrop, plinthDark);
      } else {
        drawPlinthEdge(ctx, c00, c10, slabDrop, plinthDark);
      }

      ctx.beginPath();
      ctx.moveTo(c00[0], c00[1]);
      ctx.lineTo(c10[0], c10[1]);
      ctx.lineTo(c11[0], c11[1]);
      ctx.lineTo(c01[0], c01[1]);
      ctx.closePath();
      ctx.fillStyle = theme.latticeBg;
      ctx.fill();

      if (this.showGrid) {
        const gridStep = scale < 5 ? 5 : scale < 8 ? 2 : 1;
        ctx.beginPath();
        ctx.strokeStyle = theme.gridLine;
        ctx.lineWidth = 1;

        const rNegUzX = -halfR * uzX;
        const rNegUzY = -halfR * uzY;
        const rPosUzX = halfR * uzX;
        const rPosUzY = halfR * uzY;
        for (let c = 0; c <= cols; c += gridStep) {
          const wx = c - halfC;
          const xBaseX = cx + wx * uxX;
          const xBaseY = cy + wx * uxY;
          ctx.moveTo(xBaseX + rNegUzX, xBaseY + rNegUzY);
          ctx.lineTo(xBaseX + rPosUzX, xBaseY + rPosUzY);
        }

        const cNegUxX = -halfC * uxX;
        const cNegUxY = -halfC * uxY;
        const cPosUxX = halfC * uxX;
        const cPosUxY = halfC * uxY;
        for (let r = 0; r <= rows; r += gridStep) {
          const wz = r - halfR;
          const zBaseX = cx + wz * uzX;
          const zBaseY = cy + wz * uzY;
          ctx.moveTo(zBaseX + cNegUxX, zBaseY + cNegUxY);
          ctx.lineTo(zBaseX + cPosUxX, zBaseY + cPosUxY);
        }
        ctx.stroke();
      }

      // Boundary topology outline on the 3D base rim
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
      ctx.beginPath();
      ctx.moveTo(c00[0], c00[1]);
      ctx.lineTo(c10[0], c10[1]);
      ctx.lineTo(c11[0], c11[1]);
      ctx.lineTo(c01[0], c01[1]);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Anchor Y-axis at the farthest back corner so it never occludes pillars.
      const backX = sinY >= 0 ? -halfC : halfC;
      const backZ = cosY >= 0 ? -halfR : halfR;
      const frontX = -backX;
      const frontZ = -backZ;
      const maxAxisH = this.heightMode === 'wave' ? 6.5 : 8.5;

      const originPt = project(backX, 0, backZ);
      const yTopPt = project(backX, maxAxisH, backZ);

      const axisColor = isLight ? 'rgba(71, 85, 105, 0.7)' : 'rgba(148, 163, 184, 0.55)';
      const tickColor = isLight ? 'rgba(100, 116, 139, 0.28)' : 'rgba(148, 163, 184, 0.16)';
      const labelColor = isLight ? '#334155' : '#94a3b8';

      // Subtle back-wall elevation reference guides
      const tickMarks =
        this.heightMode === 'wave'
          ? [
              { h: 2, label: 'Calm' },
              { h: 5.7, label: 'Birth' },
            ]
          : [
              { h: this._pillarHeight(1), label: '1g' },
              { h: this._pillarHeight(10), label: '10g' },
              { h: this._pillarHeight(60), label: '60g' },
            ];

      ctx.save();
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.lineWidth = 1;

      for (const tick of tickMarks) {
        const tOrigin = project(backX, tick.h, backZ);
        const tX = project(frontX, tick.h, backZ);
        const tZ = project(backX, tick.h, frontZ);

        ctx.beginPath();
        ctx.strokeStyle = tickColor;
        ctx.setLineDash([3, 4]);
        ctx.moveTo(tX[0], tX[1]);
        ctx.lineTo(tOrigin[0], tOrigin[1]);
        ctx.lineTo(tZ[0], tZ[1]);
        ctx.stroke();

        ctx.fillStyle = labelColor;
        const labelOnLeft = tOrigin[0] <= cx;
        ctx.textAlign = labelOnLeft ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tick.label, tOrigin[0] + (labelOnLeft ? -6 : 6), tOrigin[1]);
      }

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = 1.4;
      ctx.moveTo(originPt[0], originPt[1]);
      ctx.lineTo(yTopPt[0], yTopPt[1]);
      ctx.stroke();

      ctx.fillStyle = labelColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(this.heightMode === 'wave' ? 'Y · Wave' : 'Y · Age', yTopPt[0], yTopPt[1] - 5);

      ctx.textBaseline = 'top';
      const xMid = project(0, 0, frontZ);
      const zMid = project(frontX, 0, 0);
      ctx.fillText(`X · Cols (${cols})`, xMid[0], xMid[1] + slabDrop + 6);
      ctx.fillText(`Z · Rows (${rows})`, zMid[0], zMid[1] + slabDrop + 6);
      ctx.restore();

      if (this.selection) {
        const sr = Math.max(0, Math.min(this.selection.startRow, rows - 1));
        const er = Math.max(0, Math.min(this.selection.endRow, rows - 1));
        const sc = Math.max(0, Math.min(this.selection.startCol, cols - 1));
        const ec = Math.max(0, Math.min(this.selection.endCol, cols - 1));

        if (sr <= er && sc <= ec) {
          const s00 = project(sc - halfC, 0.04, sr - halfR);
          const s10 = project(ec + 1 - halfC, 0.04, sr - halfR);
          const s11 = project(ec + 1 - halfC, 0.04, er + 1 - halfR);
          const s01 = project(sc - halfC, 0.04, er + 1 - halfR);

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(s00[0], s00[1]);
          ctx.lineTo(s10[0], s10[1]);
          ctx.lineTo(s11[0], s11[1]);
          ctx.lineTo(s01[0], s01[1]);
          ctx.closePath();
          ctx.fillStyle = theme.selectionFill;
          ctx.fill();
          ctx.strokeStyle = theme.selectionStroke;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }
      }

      // 6. Back-to-Front Shaded 3D Pillars & Fade Trails (zero string or LUT math allocations/frame)
      const cells = lattice.cells;
      const ages = lattice.ages;
      const trails = lattice.trails;
      const useAgeHeat = this.colorByAge && ages;
      const useTrails = this.showTrails && trails;
      const heightLut = this.heightMode === 'wave' ? WAVE_HEIGHT_LUT : AGE_HEIGHT_LUT;
      const ageShades = useAgeHeat ? (isLight ? AGE_3D_LIGHT : AGE_3D_DARK) : null;
      const staticShades = this._staticShades;
      const trailShades = this._trail3D;

      // Exact back-to-front painter's traversal from yaw quadrant
      const rStart = cosY >= 0 ? 0 : rows - 1;
      const rEnd = cosY >= 0 ? rows : -1;
      const rStep = cosY >= 0 ? 1 : -1;
      const cStart = sinY >= 0 ? 0 : cols - 1;
      const cEnd = sinY >= 0 ? cols : -1;
      const cStep = sinY >= 0 ? 1 : -1;

      const d = 0.44;
      const hxX = d * uxX;
      const hxY = d * uxY;
      const hzX = d * uzX;
      const hzY = d * uzY;

      const showPosX = sinY >= 0;
      const showPosZ = cosY >= 0;

      for (let r = rStart; r !== rEnd; r += rStep) {
        const wz = r + 0.5 - halfR;
        const rowBaseX = cx + wz * uzX;
        const rowBaseY = cy + wz * uzY;
        const rowOffset = r * cols;

        for (let c = cStart; c !== cEnd; c += cStep) {
          const idx = rowOffset + c;
          if (cells[idx] === ALIVE) {
            const wx = c + 0.5 - halfC;
            const bx = rowBaseX + wx * uxX;
            const by = rowBaseY + wx * uxY;
            const age = ages ? ages[idx] || 1 : 1;
            const dy = heightLut[age] * uyY;

            if (useAgeHeat) {
              drawVoxelPillar(
                ctx,
                bx,
                by,
                dy,
                hxX,
                hxY,
                hzX,
                hzY,
                showPosX,
                showPosZ,
                ageShades.top[age],
                ageShades.sideX[age],
                ageShades.sideZ[age]
              );
            } else {
              drawVoxelPillar(
                ctx,
                bx,
                by,
                dy,
                hxX,
                hxY,
                hzX,
                hzY,
                showPosX,
                showPosZ,
                staticShades.top,
                staticShades.sideX,
                staticShades.sideZ
              );
            }
          } else if (useTrails && trails[idx] > 18) {
            const bucket = ((trails[idx] * 15) / 255) | 0;
            if (bucket > 0) {
              const wx = c + 0.5 - halfC;
              const bx = rowBaseX + wx * uxX;
              const by = rowBaseY + wx * uxY;
              const dy = trails[idx] * TRAIL_HEIGHT_SCALE * uyY;

              drawVoxelPillar(
                ctx,
                bx,
                by,
                dy,
                hxX,
                hxY,
                hzX,
                hzY,
                showPosX,
                showPosZ,
                trailShades.top[bucket],
                trailShades.sideX[bucket],
                trailShades.sideZ[bucket]
              );
            }
          }
        }
      }
    }
  }

  const Renderer3DAPI = Object.freeze({
    Graph3DRenderer,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Renderer3DAPI;
  } else {
    global.GameOfLife = Object.assign(global.GameOfLife || {}, Renderer3DAPI);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
