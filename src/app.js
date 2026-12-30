/**
 * Interactive UI controller orchestrating controls, keyboard/pointer gestures,
 * Excel-style selections, brush/mirror strokes, and 2D/3D canvas views.
 */
(function (global) {
  'use strict';

  const {
    ALIVE,
    DEAD,
    BoundaryMode,
    listPatterns,
    getPattern,
    rotateMatrix,
    flipMatrixHorizontal,
    flipMatrixVertical,
    trimMatrix,
    saveCustomPattern,
    deleteCustomPattern,
    SimulationEngine,
    SymmetryMode,
    expandBrushCells,
    CanvasRenderer,
    Graph3DRenderer,
    initOverlays,
  } = global.GameOfLife;

  const BRUSH_SIZES = Object.freeze(['1', '3', '5', 'spray']);
  const BRUSH_LABELS = Object.freeze({
    '1': '1×1',
    '3': '3×3',
    '5': '5×5',
    spray: 'Spray',
  });
  const SYMMETRY_ORDER = Object.freeze([
    SymmetryMode.NONE,
    SymmetryMode.HORIZONTAL,
    SymmetryMode.VERTICAL,
    SymmetryMode.QUAD,
  ]);
  const SYMMETRY_LABELS = Object.freeze({
    [SymmetryMode.NONE]: 'Off',
    [SymmetryMode.HORIZONTAL]: 'Horizontal ↔',
    [SymmetryMode.VERTICAL]: 'Vertical ↕',
    [SymmetryMode.QUAD]: '4-Way',
  });

  const TOOL_HINTS = Object.freeze({
    draw: 'Drag to draw or erase · [ / ] brush size · M mirror · Shift+Drag selects · WASD / Right-drag pans',
    select: 'Drag or Shift+Arrows to select · Ctrl+C/X/V Copy/Cut/Paste · Del clears · Esc dismisses',
    stamp: 'Click to stamp · R rotates · X/Y flips · WASD / Right-drag to pan · Esc exits stamp',
    graph3d: '3D Graph · Left-drag to orbit & tilt · Right-drag or WASD to pan · Scroll to zoom · V returns to 2D',
  });

  // Integer Bresenham line rasterization for gap-free pointer drag strokes.
  function getLineCells(r0, c0, r1, c1) {
    const points = [];
    let r = r0;
    let c = c0;
    const dr = Math.abs(r1 - r0);
    const dc = Math.abs(c1 - c0);
    const sr = r0 < r1 ? 1 : -1;
    const sc = c0 < c1 ? 1 : -1;
    let err = dc - dr;

    while (true) {
      points.push({ row: r, col: c });
      if (r === r1 && c === c1) {
        break;
      }
      const e2 = 2 * err;
      if (e2 > -dr) {
        err -= dr;
        c += sc;
      }
      if (e2 < dc) {
        err += dc;
        r += sr;
      }
    }
    return points;
  }

  function populatePatternSelect(selectEl, selectedId) {
    const prevValue = selectedId || selectEl.value;
    selectEl.innerHTML = '';

    const patterns = listPatterns();
    const byCategory = new Map();
    for (const p of patterns) {
      if (!byCategory.has(p.category)) {
        byCategory.set(p.category, []);
      }
      byCategory.get(p.category).push(p);
    }

    const categoryOrder = ['Custom', 'Gun', 'Spaceship', 'Oscillator', 'Methuselah', 'Still Life'];
    for (const cat of categoryOrder) {
      const items = byCategory.get(cat);
      if (!items || items.length === 0) continue;
      const group = document.createElement('optgroup');
      group.label = cat === 'Custom' ? 'Custom Stamps' : `${cat}s`;
      for (const p of items) {
        const option = document.createElement('option');
        option.value = p.id;
        option.textContent = p.name;
        option.title = p.description;
        group.appendChild(option);
      }
      selectEl.appendChild(group);
    }

    const hasPrev = Array.from(selectEl.options).some((opt) => opt.value === prevValue);
    if (hasPrev) {
      selectEl.value = prevValue;
    } else if (selectEl.options.length > 0) {
      selectEl.selectedIndex = 0;
    }
  }

  function initSimulator() {
    const stageEl = document.getElementById('stage');
    const canvas = document.getElementById('life-canvas');
    const hintEl = document.getElementById('stage-hint');

    const genEl = document.getElementById('stat-gen');
    const totalEl = document.getElementById('stat-total');
    const popEl = document.getElementById('stat-pop');
    const deadEl = document.getElementById('stat-dead');
    const gridEl = document.getElementById('stat-grid');
    const zoomEl = document.getElementById('stat-zoom');

    const selGroupEl = document.getElementById('selection-group');
    const selTagEl = document.getElementById('sel-tag');
    const selTotalEl = document.getElementById('sel-total');
    const selAliveEl = document.getElementById('sel-alive');
    const selDeadEl = document.getElementById('sel-dead');
    const clearSelCellsBtn = document.getElementById('clear-selection-cells');
    const clearSelBtn = document.getElementById('clear-selection');

    const menuTabs = Array.from(document.querySelectorAll('[data-menu]'));
    const menuPanels = Array.from(document.querySelectorAll('[data-menu-panel]'));
    const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
    const boundarySelect = document.getElementById('boundary-select');
    const themeSelect = document.getElementById('theme-select');
    const modeToggleBtn = document.getElementById('mode-toggle');
    const helpBtn = document.getElementById('btn-help');
    const helpPopover = document.getElementById('help-popover');
    const closeHelpBtn = document.getElementById('btn-close-help');

    const playToggleBtn = document.getElementById('play-toggle');
    const stepBackBtn = document.getElementById('btn-step-back');
    const stepBtn = document.getElementById('btn-step');

    const randomGridBtn = document.getElementById('btn-random-grid');
    const densitySlider = document.getElementById('density-slider');
    const densityValueEl = document.getElementById('density-value');
    const randomAreaBtn = document.getElementById('btn-random-area');

    const brushSizeButtons = Array.from(document.querySelectorAll('[data-brush-size]'));
    const symmetryButtons = Array.from(document.querySelectorAll('[data-symmetry]'));

    const view2DBtn = document.getElementById('btn-view-2d');
    const view3DBtn = document.getElementById('btn-view-3d');
    const ageHeatBtn = document.getElementById('btn-age-heat');
    const graph3DControlsEl = document.getElementById('graph-3d-controls');
    const heightModeSelect = document.getElementById('height-mode-select');
    const autoOrbitBtn = document.getElementById('btn-auto-orbit');
    const reset3DBtn = document.getElementById('btn-reset-3d');

    const resetBtn = document.getElementById('btn-reset');
    const clearBtn = document.getElementById('btn-clear');

    const stampControlsEl = document.getElementById('stamp-controls');
    const stampSelect = document.getElementById('stamp-select');
    const deleteCustomBtn = document.getElementById('btn-delete-custom');
    const rotateStampBtn = document.getElementById('btn-rotate-stamp');
    const stampAngleEl = document.getElementById('stamp-angle');
    const stampFlipHBtn = document.getElementById('btn-stamp-flip-h');
    const stampFlipVBtn = document.getElementById('btn-stamp-flip-v');

    const selectionActionsEl = document.getElementById('selection-actions');
    const selCopyBtn = document.getElementById('btn-sel-copy');
    const selCutBtn = document.getElementById('btn-sel-cut');
    const selPasteBtn = document.getElementById('btn-sel-paste');
    const selFlipHBtn = document.getElementById('btn-sel-flip-h');
    const selFlipVBtn = document.getElementById('btn-sel-flip-v');
    const selInvertBtn = document.getElementById('btn-sel-invert');
    const selSaveBtn = document.getElementById('btn-sel-save');

    const toolContextWrap = document.getElementById('tool-context-wrap');
    const quickPasteBtn = document.getElementById('btn-quick-paste');
    const toolContextBadge = document.getElementById('tool-context-badge');

    const savePopover = document.getElementById('save-stamp-popover');
    const saveForm = document.getElementById('save-stamp-form');
    const saveNameInput = document.getElementById('save-stamp-name');
    const cancelSaveBtn = document.getElementById('btn-cancel-save');

    const speedSlider = document.getElementById('speed-slider');
    const speedValueEl = document.getElementById('speed-value');
    const trailToggleBtn = document.getElementById('btn-toggle-trail');
    const trailStateLabel = document.getElementById('trail-state-label');
    const gridToggleBtn = document.getElementById('btn-toggle-grid');
    const gridStateLabel = document.getElementById('grid-state-label');

    const zoomInBtn = document.getElementById('btn-zoom-in');
    const zoomOutBtn = document.getElementById('btn-zoom-out');
    const zoomFitBtn = document.getElementById('btn-zoom-fit');
    const sideZoomEl = document.getElementById('side-zoom-value');
    const panSectionEl = document.getElementById('pan-section');
    const panButtons = Array.from(document.querySelectorAll('[data-pan]'));
    const panKnob = document.getElementById('pan-knob');

    populatePatternSelect(stampSelect, 'glider');

    // Size initial lattice with Math.floor so border cells never clip against the canvas frame.
    const stageRect = canvas.getBoundingClientRect();
    const viewW = Math.max(240, Math.floor(stageRect.width || window.innerWidth - 190));
    const viewH = Math.max(180, Math.floor(stageRect.height || window.innerHeight - 200));
    const initialCellSize = Math.min(14, Math.max(6, Math.floor(Math.min(viewW / 46, viewH / 28))));
    const initialCols = Math.max(10, Math.floor(viewW / initialCellSize));
    const initialRows = Math.max(10, Math.floor(viewH / initialCellSize));

    const engine = new SimulationEngine({
      rows: initialRows,
      cols: initialCols,
      boundaryMode: BoundaryMode.ABSORBING,
      ticksPerSecond: Number(speedSlider.value) || 14,
      maxHistory: 200,
    });

    // --- Interactive UI State ---
    let activeTool = 'draw';        // 'draw' | 'select' | 'stamp'
    let viewMode = '2d';            // '2d' | '3d'
    let activeTheme = themeSelect.value || 'emerald';
    let activeColorMode = 'dark';   // 'dark' | 'light'
    let showTrails = false;
    let colorByAge = false;
    let autoOrbit3D = false;
    let brushSize = '1';            // '1' | '3' | '5' | 'spray'
    let symmetryMode = SymmetryMode.NONE; // 'none' | 'horizontal' | 'vertical' | 'quad'

    let activeSelection = null;     // { startRow, endRow, startCol, endCol } | null
    let selectionAnchor = null;     // Fixed starting corner { row, col } for Excel Shift+Arrow
    let selectionFocus = null;      // Active moving corner { row, col }

    let clipboardMatrix = null;     // Trimmed binary matrix copied via Ctrl+C / Ctrl+X
    let stampSource = 'catalog';    // 'catalog' | 'clipboard'
    let stampPatternId = stampSelect.value;
    let stampRotations = 0;
    let stampFlipH = false;
    let stampFlipV = false;
    let lastHoverCell = null;
    let altPressed = false;
    let isBooting = true;
    let isExpandingGrid = false;

    let toastTimer = null;

    // Cached last-written DOM telemetry values to avoid redundant DOM writes at 60 FPS
    const lastDom = {
      gen: '',
      total: '',
      pop: '',
      dead: '',
      grid: '',
      zoom: '',
      running: null,
      canStepBack: null,
      canPan: null,
      hasSelection: null,
      selShouldShow: null,
      selEmpty: null,
      selTag: '',
      selTotal: '',
      selAlive: '',
      selDead: '',
    };

    // --- Renderers (2D Pixel Grid + Interactive 3D Graph) ---
    const renderer2D = new CanvasRenderer(canvas, engine.lattice, {
      theme: activeTheme,
      colorMode: activeColorMode,
      showGrid: true,
      showTrails,
      colorByAge,
      minCellSize: 6,
      maxCellSize: 48,
      viewportLocked: true,
      initialCellSize,
      onNeedMoreGrid: (rows, cols) => {
        const oldRows = engine.lattice.rows;
        const oldCols = engine.lattice.cols;
        isExpandingGrid = true;
        try {
          engine.resize(rows, cols, { preserveState: true });
          renderer2D.lattice = engine.lattice;
          renderer3D.setLattice(engine.lattice);
          if (activeSelection) {
            const dRow = Math.floor((rows - oldRows) / 2);
            const dCol = Math.floor((cols - oldCols) / 2);
            const maxR = engine.lattice.rows - 1;
            const maxC = engine.lattice.cols - 1;
            if (selectionAnchor) {
              selectionAnchor = {
                row: Math.max(0, Math.min(maxR, selectionAnchor.row + dRow)),
                col: Math.max(0, Math.min(maxC, selectionAnchor.col + dCol)),
              };
            }
            if (selectionFocus) {
              selectionFocus = {
                row: Math.max(0, Math.min(maxR, selectionFocus.row + dRow)),
                col: Math.max(0, Math.min(maxC, selectionFocus.col + dCol)),
              };
            }
            activeSelection = {
              startRow: Math.max(0, Math.min(maxR, activeSelection.startRow + dRow)),
              endRow: Math.max(0, Math.min(maxR, activeSelection.endRow + dRow)),
              startCol: Math.max(0, Math.min(maxC, activeSelection.startCol + dCol)),
              endCol: Math.max(0, Math.min(maxC, activeSelection.endCol + dCol)),
            };
            renderer2D.setSelection(activeSelection, { render: false });
            renderer3D.setSelection(activeSelection);
          }
        } finally {
          isExpandingGrid = false;
        }
      },
    });

    const renderer3D = new Graph3DRenderer(canvas, engine.lattice, {
      theme: activeTheme,
      colorMode: activeColorMode,
      showGrid: true,
      showTrails,
      colorByAge,
      heightMode: heightModeSelect.value || 'age',
    });

    function getActiveRenderer() {
      return viewMode === '3d' ? renderer3D : renderer2D;
    }

    function renderActiveView() {
      if (isBooting) return;
      getActiveRenderer().render();
    }

    function setAutoOrbit3D(enabled) {
      autoOrbit3D = Boolean(enabled);
      autoOrbitBtn.classList.toggle('active', autoOrbit3D);
      autoOrbitBtn.setAttribute('aria-pressed', String(autoOrbit3D));
      renderer3D.setAutoOrbit(viewMode === '3d' && autoOrbit3D);
    }

    // --- Toast & Contextual Hint Helper ---

    function refreshBaseHint() {
      if (toastTimer !== null) return;
      hintEl.classList.remove('toast');
      hintEl.textContent = viewMode === '3d' ? TOOL_HINTS.graph3d : TOOL_HINTS[activeTool] || '';
    }

    function showToast(message, durationMs = 2400) {
      if (toastTimer !== null) {
        clearTimeout(toastTimer);
      }
      hintEl.textContent = message;
      hintEl.classList.add('toast');
      toastTimer = setTimeout(() => {
        toastTimer = null;
        refreshBaseHint();
      }, durationMs);
    }

    // --- Pattern & Stamp Helpers ---

    function getRandomDensity() {
      return (Number(densitySlider.value) || 26) / 100;
    }

    function getOrientedStampMatrix() {
      let base;
      if (stampSource === 'clipboard' && clipboardMatrix) {
        base = clipboardMatrix;
      } else {
        base = getPattern(stampPatternId).matrix;
      }
      let m = stampRotations % 4 === 0 ? base : rotateMatrix(base, stampRotations);
      if (stampFlipH) m = flipMatrixHorizontal(m);
      if (stampFlipV) m = flipMatrixVertical(m);
      return m;
    }

    function computeStampAnchor(centerRow, centerCol, matrix) {
      return {
        anchorRow: centerRow - Math.floor(matrix.length / 2),
        anchorCol: centerCol - Math.floor(matrix[0].length / 2),
      };
    }

    function refreshStampPreview() {
      if (viewMode === '2d' && activeTool === 'stamp' && lastHoverCell && lastHoverCell.inBounds) {
        const matrix = getOrientedStampMatrix();
        const { anchorRow, anchorCol } = computeStampAnchor(lastHoverCell.row, lastHoverCell.col, matrix);
        renderer2D.setPreview(matrix, anchorRow, anchorCol);
      } else {
        renderer2D.setPreview(null);
      }
    }

    function syncStampDropdownDeleteBtn() {
      if (stampSource === 'clipboard') {
        deleteCustomBtn.hidden = true;
        return;
      }
      try {
        const p = getPattern(stampPatternId);
        deleteCustomBtn.hidden = !p.isCustom;
      } catch (_err) {
        deleteCustomBtn.hidden = true;
      }
    }

    function loadPresetScene(patternId) {
      if (patternId === 'gosperGliderGun' && engine.lattice.cols >= 42 && engine.lattice.rows >= 18) {
        engine.loadPattern(patternId, { center: false, row: 3, col: 3 });
      } else {
        engine.loadPattern(patternId, { center: true });
      }
    }

    // --- Menu, View & Tool Switching ---

    function setActiveMenu(menuId) {
      for (const tab of menuTabs) {
        const active = tab.dataset.menu === menuId;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      for (const panel of menuPanels) {
        panel.hidden = panel.dataset.menuPanel !== menuId;
      }
    }

    function updateRightActionSlot() {
      const hasClipboard = Boolean(clipboardMatrix);
      selPasteBtn.disabled = !hasClipboard;
      quickPasteBtn.hidden = !hasClipboard || viewMode === '3d';

      if (viewMode === '3d') {
        stampControlsEl.hidden = true;
        selectionActionsEl.hidden = true;
        toolContextWrap.hidden = false;
        toolContextBadge.textContent = '3D Graph · Drag to orbit & tilt';
        return;
      }

      if (activeTool === 'stamp') {
        stampControlsEl.hidden = false;
        selectionActionsEl.hidden = true;
        toolContextWrap.hidden = true;
        syncStampDropdownDeleteBtn();
        return;
      }

      if (activeSelection) {
        stampControlsEl.hidden = true;
        selectionActionsEl.hidden = false;
        toolContextWrap.hidden = true;
        return;
      }

      stampControlsEl.hidden = true;
      selectionActionsEl.hidden = true;
      toolContextWrap.hidden = false;
      if (activeTool === 'select') {
        toolContextBadge.textContent = 'Drag or Shift+Arrows to select';
      } else if (brushSize !== '1' || symmetryMode !== SymmetryMode.NONE) {
        const parts = [`Brush ${BRUSH_LABELS[brushSize] || brushSize}`];
        if (symmetryMode !== SymmetryMode.NONE) {
          parts.push(`Mirror ${SYMMETRY_LABELS[symmetryMode]}`);
        }
        toolContextBadge.textContent = parts.join(' · ');
      } else {
        toolContextBadge.textContent = 'Smart brush · Shift+Drag selects';
      }
    }

    function setViewMode(mode) {
      const nextMode = mode === '3d' ? '3d' : '2d';
      if (nextMode === viewMode) {
        return;
      }
      viewMode = nextMode;
      canvas.dataset.view = viewMode;

      view2DBtn.classList.toggle('active', viewMode === '2d');
      view2DBtn.setAttribute('aria-pressed', String(viewMode === '2d'));
      view3DBtn.classList.toggle('active', viewMode === '3d');
      view3DBtn.setAttribute('aria-pressed', String(viewMode === '3d'));
      graph3DControlsEl.hidden = viewMode !== '3d';

      if (viewMode === '3d') {
        renderer2D.setPreview(null, { render: false });
        renderer2D.setHoverCell(null, { render: false });
        renderer3D.setLattice(engine.lattice);
        renderer3D.setSelection(activeSelection);
        renderer3D.resizeCanvas();
        renderer3D.fitToView();
        renderer3D.setAutoOrbit(autoOrbit3D);
        renderer3D.render();
      } else {
        renderer3D.setAutoOrbit(false);
        renderer2D.resizeCanvas({ preserveCenter: true });
        renderer2D.render();
        refreshStampPreview();
      }

      updateRightActionSlot();
      refreshBaseHint();
      updateTelemetry(engine.getState());
    }

    function setActiveTool(tool) {
      activeTool = tool;
      for (const btn of toolButtons) {
        const isCurrent = btn.dataset.tool === tool;
        btn.classList.toggle('active', isCurrent);
        btn.setAttribute('aria-pressed', String(isCurrent));
      }
      canvas.dataset.tool = tool;

      // Choosing a 2D editing tool while in 3D Graph smoothly returns to 2D Grid
      if (viewMode === '3d') {
        setViewMode('2d');
      }

      if (tool !== 'stamp') {
        renderer2D.setPreview(null, { render: false });
      }
      renderer2D.setBrushConfig({ showBrushOverlay: tool === 'draw' }, { render: false });
      if (!isBooting) {
        if (tool === 'stamp') {
          refreshStampPreview();
        }
        renderActiveView();
      }

      updateRightActionSlot();
      updateSelectionTelemetry();
      refreshBaseHint();
    }

    function setBrushSize(size, { switchToDraw = true } = {}) {
      const next = BRUSH_SIZES.includes(String(size)) ? String(size) : '1';
      brushSize = next;
      for (const btn of brushSizeButtons) {
        const active = btn.dataset.brushSize === next;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
      renderer2D.setBrushConfig({ brushSize: next }, { render: false });
      if (switchToDraw && !isBooting && (activeTool !== 'draw' || viewMode === '3d')) {
        setActiveTool('draw');
      } else {
        updateRightActionSlot();
        renderActiveView();
      }
    }

    function setSymmetryMode(mode, { switchToDraw = true } = {}) {
      const next = SYMMETRY_ORDER.includes(mode) ? mode : SymmetryMode.NONE;
      symmetryMode = next;
      for (const btn of symmetryButtons) {
        const active = btn.dataset.symmetry === next;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
      renderer2D.setBrushConfig({ symmetryMode: next }, { render: false });
      if (switchToDraw && !isBooting && (activeTool !== 'draw' || viewMode === '3d')) {
        setActiveTool('draw');
      } else {
        updateRightActionSlot();
        renderActiveView();
      }
    }

    function setActiveTheme(themeName) {
      activeTheme = themeName;
      document.documentElement.dataset.theme = themeName;
      themeSelect.value = themeName;
      renderer2D.setTheme(themeName, { render: false });
      renderer3D.setTheme(themeName);
      renderActiveView();
    }

    function setColorMode(mode) {
      activeColorMode = mode === 'light' ? 'light' : 'dark';
      document.documentElement.dataset.mode = activeColorMode;
      modeToggleBtn.setAttribute('aria-checked', String(activeColorMode === 'dark'));
      renderer2D.setColorMode(activeColorMode, { render: false });
      renderer3D.setColorMode(activeColorMode);
      renderActiveView();
    }

    function setGridVisible(visible) {
      renderer2D.setShowGrid(visible, { render: false });
      renderer3D.setShowGrid(visible);
      gridToggleBtn.classList.toggle('active', visible);
      gridToggleBtn.setAttribute('aria-pressed', String(visible));
      gridStateLabel.textContent = visible ? 'On' : 'Off';
      renderActiveView();
    }

    function setTrailsVisible(visible) {
      showTrails = Boolean(visible);
      renderer2D.setShowTrails(showTrails, { render: false });
      renderer3D.setShowTrails(showTrails);
      trailToggleBtn.classList.toggle('active', showTrails);
      trailToggleBtn.setAttribute('aria-pressed', String(showTrails));
      trailStateLabel.textContent = showTrails ? 'On' : 'Off';
      renderActiveView();
    }

    function setColorByAge(enabled) {
      colorByAge = Boolean(enabled);
      renderer2D.setColorByAge(colorByAge, { render: false });
      renderer3D.setColorByAge(colorByAge);
      ageHeatBtn.classList.toggle('active', colorByAge);
      ageHeatBtn.setAttribute('aria-pressed', String(colorByAge));
      renderActiveView();
    }

    // --- Selection Helpers & Excel Superpowers ---

    function clearSelection() {
      activeSelection = null;
      selectionAnchor = null;
      selectionFocus = null;
      renderer2D.setSelection(null, { render: false });
      renderer3D.setSelection(null);
      closeSavePopover();
      updateSelectionTelemetry();
      updateRightActionSlot();
      renderActiveView();
    }

    function applySelectionCorners(anchor, focus) {
      const maxRow = engine.lattice.rows - 1;
      const maxCol = engine.lattice.cols - 1;
      selectionAnchor = {
        row: Math.max(0, Math.min(maxRow, anchor.row)),
        col: Math.max(0, Math.min(maxCol, anchor.col)),
      };
      selectionFocus = {
        row: Math.max(0, Math.min(maxRow, focus.row)),
        col: Math.max(0, Math.min(maxCol, focus.col)),
      };
      activeSelection = {
        startRow: Math.min(selectionAnchor.row, selectionFocus.row),
        endRow: Math.max(selectionAnchor.row, selectionFocus.row),
        startCol: Math.min(selectionAnchor.col, selectionFocus.col),
        endCol: Math.max(selectionAnchor.col, selectionFocus.col),
      };
      renderer2D.setSelection(activeSelection, { render: false });
      renderer3D.setSelection(activeSelection);
      updateSelectionTelemetry();
      updateRightActionSlot();
      renderActiveView();
    }

    function extendSelectionBy(dr, dc) {
      if (viewMode === '3d') {
        setViewMode('2d');
      }
      if (!selectionAnchor || !selectionFocus) {
        const start =
          lastHoverCell && lastHoverCell.inBounds
            ? { row: lastHoverCell.row, col: lastHoverCell.col }
            : screenToClampedCell(renderer2D.cssWidth / 2, renderer2D.cssHeight / 2);
        applySelectionCorners(start, { row: start.row + dr, col: start.col + dc });
        return;
      }
      applySelectionCorners(selectionAnchor, {
        row: selectionFocus.row + dr,
        col: selectionFocus.col + dc,
      });
    }

    function copySelection({ cut = false } = {}) {
      if (!activeSelection) {
        showToast('Select an area first to copy.');
        return false;
      }
      const raw = engine.lattice.extractRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol
      );
      const trimmed = raw ? trimMatrix(raw) : null;
      if (!trimmed) {
        showToast('Selection has no live pixels to copy.');
        return false;
      }
      let liveCount = 0;
      for (const row of trimmed) {
        for (const v of row) liveCount += v ? 1 : 0;
      }
      clipboardMatrix = trimmed;

      if (cut) {
        engine.clearRegion(
          activeSelection.startRow,
          activeSelection.startCol,
          activeSelection.endRow,
          activeSelection.endCol
        );
        showToast(`Cut ${liveCount} live cell${liveCount === 1 ? '' : 's'} — press Ctrl+V to stamp`);
      } else {
        showToast(`Copied ${liveCount} live cell${liveCount === 1 ? '' : 's'} — press Ctrl+V to stamp`);
      }
      updateRightActionSlot();
      return true;
    }

    function pasteClipboardAsStamp() {
      if (!clipboardMatrix) {
        showToast('Clipboard is empty — select a block and press Ctrl+C first.');
        return;
      }
      stampSource = 'clipboard';
      stampRotations = 0;
      stampFlipH = false;
      stampFlipV = false;
      stampAngleEl.textContent = '0°';
      setActiveTool('stamp');
      showToast('Clipboard ready — click to stamp, R to rotate, X/Y to flip');
    }

    function openSavePopover() {
      if (!activeSelection) return;
      const raw = engine.lattice.extractRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol
      );
      if (!raw || !trimMatrix(raw)) {
        showToast('Selection has no live pixels to save.');
        return;
      }
      toggleHelp(false);
      savePopover.hidden = false;
      const customCount = listPatterns().filter((p) => p.isCustom).length + 1;
      saveNameInput.value = `Custom Pattern ${customCount}`;
      saveNameInput.focus();
      saveNameInput.select();
    }

    function closeSavePopover() {
      savePopover.hidden = true;
    }

    function updateSelectionTelemetry() {
      const hasSelection = Boolean(activeSelection);
      if (lastDom.hasSelection !== hasSelection) {
        lastDom.hasSelection = hasSelection;
        randomAreaBtn.disabled = !hasSelection;
      }

      const shouldShow = activeTool === 'select' || hasSelection;
      if (lastDom.selShouldShow !== shouldShow) {
        lastDom.selShouldShow = shouldShow;
        selGroupEl.hidden = !shouldShow;
      }

      if (!hasSelection) {
        if (lastDom.selEmpty !== true) {
          lastDom.selEmpty = true;
          selGroupEl.classList.add('empty');
        }
        if (lastDom.selTag !== 'Selection') {
          lastDom.selTag = 'Selection';
          selTagEl.textContent = 'Selection';
        }
        if (lastDom.selTotal !== '—') {
          lastDom.selTotal = '—';
          selTotalEl.textContent = '—';
        }
        if (lastDom.selAlive !== '—') {
          lastDom.selAlive = '—';
          selAliveEl.textContent = '—';
        }
        if (lastDom.selDead !== '—') {
          lastDom.selDead = '—';
          selDeadEl.textContent = '—';
        }
        return;
      }

      const stats = engine.lattice.countRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol
      );

      if (!stats) {
        clearSelection();
        return;
      }

      if (lastDom.selEmpty !== false) {
        lastDom.selEmpty = false;
        selGroupEl.classList.remove('empty');
      }
      const tagStr = `Area ${stats.cols}×${stats.rows}`;
      const totalStr = String(stats.total);
      const aliveStr = String(stats.alive);
      const deadStr = String(stats.dead);
      if (lastDom.selTag !== tagStr) {
        lastDom.selTag = tagStr;
        selTagEl.textContent = tagStr;
      }
      if (lastDom.selTotal !== totalStr) {
        lastDom.selTotal = totalStr;
        selTotalEl.textContent = totalStr;
      }
      if (lastDom.selAlive !== aliveStr) {
        lastDom.selAlive = aliveStr;
        selAliveEl.textContent = aliveStr;
      }
      if (lastDom.selDead !== deadStr) {
        lastDom.selDead = deadStr;
        selDeadEl.textContent = deadStr;
      }
    }

    function updatePlaybackControls(state) {
      if (lastDom.running !== state.running) {
        lastDom.running = state.running;
        playToggleBtn.setAttribute('aria-checked', String(state.running));
        stepBtn.hidden = state.running;
        stepBackBtn.hidden = state.running;
      }
      if (lastDom.canStepBack !== state.canStepBack) {
        lastDom.canStepBack = state.canStepBack;
        stepBackBtn.disabled = !state.canStepBack;
      }
    }

    function updatePanAvailability() {
      const panAvailable = getActiveRenderer().canPan();
      if (lastDom.canPan !== panAvailable) {
        lastDom.canPan = panAvailable;
        panSectionEl.classList.toggle('inactive', !panAvailable);
      }
    }

    function updateTelemetry(state, { skipSelectionCount = false } = {}) {
      const cam = getActiveRenderer().getCameraState();
      const genStr = String(state.generation);
      const totalStr = String(state.totalCells);
      const popStr = String(state.population);
      const deadStr = String(state.totalCells - state.population);
      const gridStr = `${state.cols}×${state.rows}`;
      const zoomStr = `${cam.cellSize.toFixed(1)}px`;

      if (lastDom.gen !== genStr) {
        lastDom.gen = genStr;
        genEl.textContent = genStr;
      }
      if (lastDom.total !== totalStr) {
        lastDom.total = totalStr;
        totalEl.textContent = totalStr;
      }
      if (lastDom.pop !== popStr) {
        lastDom.pop = popStr;
        popEl.textContent = popStr;
      }
      if (lastDom.dead !== deadStr) {
        lastDom.dead = deadStr;
        deadEl.textContent = deadStr;
      }
      if (lastDom.grid !== gridStr) {
        lastDom.grid = gridStr;
        gridEl.textContent = gridStr;
      }
      if (lastDom.zoom !== zoomStr) {
        lastDom.zoom = zoomStr;
        zoomEl.textContent = zoomStr;
        sideZoomEl.textContent = zoomStr;
      }

      updatePlaybackControls(state);
      if (!skipSelectionCount) {
        updateSelectionTelemetry();
      }
      updatePanAvailability();
    }

    function screenToClampedCell(cssX, cssY) {
      const hit = renderer2D.screenToCell(cssX, cssY);
      return {
        row: Math.max(0, Math.min(engine.lattice.rows - 1, hit.row)),
        col: Math.max(0, Math.min(engine.lattice.cols - 1, hit.col)),
      };
    }

    // --- Engine Event Subscription ---
    engine.subscribe((event, state) => {
      if (event === 'resize') {
        renderer2D.lattice = engine.lattice;
        renderer3D.setLattice(engine.lattice);
      }
      if (isBooting || isExpandingGrid) {
        return;
      }

      // Skip canvas repaint & selection rescan on static frames (empty board or still-life with no trails/age tinting)
      const isVisuallyStatic =
        event === 'step' &&
        state.changed === 0 &&
        !state.hasActiveTrails &&
        (state.population === 0 || (viewMode === '2d' && !colorByAge));

      if (isVisuallyStatic) {
        const genStr = String(state.generation);
        if (lastDom.gen !== genStr) {
          lastDom.gen = genStr;
          genEl.textContent = genStr;
        }
        updatePlaybackControls(state);
        return;
      }

      renderActiveView();
      updateTelemetry(state, { skipSelectionCount: event === 'step' && state.changed === 0 });
    });

    // --- Responsive Stage & Display DPR Sync ---
    function syncViewportSize() {
      if (isBooting) return;
      if (viewMode === '3d') {
        renderer3D.resizeCanvas();
        renderer3D.render();
      } else {
        const wasAtFit = !renderer2D.canPan();
        renderer2D.resizeCanvas({ preserveCenter: true });
        if (wasAtFit) {
          renderer2D.fitToView();
        }
        renderer2D.render();
      }
      updateTelemetry(engine.getState());
    }

    let dprMediaQuery = null;
    function onDprChange() {
      syncViewportSize();
      watchDevicePixelRatio();
    }
    function watchDevicePixelRatio() {
      if (typeof global.matchMedia !== 'function') {
        return;
      }
      if (dprMediaQuery && typeof dprMediaQuery.removeEventListener === 'function') {
        dprMediaQuery.removeEventListener('change', onDprChange);
      }
      const dpr = global.devicePixelRatio || 1;
      dprMediaQuery = global.matchMedia(`(resolution: ${dpr}dppx)`);
      if (dprMediaQuery && typeof dprMediaQuery.addEventListener === 'function') {
        dprMediaQuery.addEventListener('change', onDprChange, { once: true });
      }
    }

    if (typeof global.ResizeObserver === 'function') {
      const ro = new global.ResizeObserver(() => syncViewportSize());
      ro.observe(stageEl);
    }
    window.addEventListener('resize', syncViewportSize);
    watchDevicePixelRatio();

    // --- Menu Bar Controls ---
    for (const tab of menuTabs) {
      tab.addEventListener('click', () => {
        setActiveMenu(tab.dataset.menu);
      });
    }

    for (const btn of toolButtons) {
      btn.addEventListener('click', () => {
        if (btn.dataset.tool === 'stamp' && stampSource === 'clipboard' && !clipboardMatrix) {
          stampSource = 'catalog';
        }
        setActiveTool(btn.dataset.tool);
      });
    }

    boundarySelect.addEventListener('change', () => {
      engine.setBoundaryMode(boundarySelect.value);
      boundarySelect.blur();
    });

    themeSelect.addEventListener('change', () => {
      setActiveTheme(themeSelect.value);
      themeSelect.blur();
    });

    modeToggleBtn.addEventListener('click', () => {
      setColorMode(activeColorMode === 'dark' ? 'light' : 'dark');
    });

    function toggleHelp(forceState) {
      const shouldShow = typeof forceState === 'boolean' ? forceState : helpPopover.hidden;
      if (shouldShow) {
        closeSavePopover();
      }
      helpPopover.hidden = !shouldShow;
      helpBtn.classList.toggle('active', shouldShow);
      helpBtn.setAttribute('aria-expanded', String(shouldShow));
    }

    helpBtn.addEventListener('click', () => toggleHelp());
    closeHelpBtn.addEventListener('click', () => toggleHelp(false));

    // --- Action Bar: Run Panel ---
    playToggleBtn.addEventListener('click', () => {
      engine.togglePlay();
    });

    stepBackBtn.addEventListener('click', () => {
      engine.pause();
      engine.stepBack();
    });

    stepBtn.addEventListener('click', () => {
      engine.pause();
      engine.step();
    });

    // --- Action Bar: Random Panel ---
    densitySlider.addEventListener('input', () => {
      densityValueEl.textContent = `${densitySlider.value}%`;
    });
    densitySlider.addEventListener('change', () => densitySlider.blur());

    randomGridBtn.addEventListener('click', () => {
      engine.randomize(getRandomDensity());
    });

    randomAreaBtn.addEventListener('click', () => {
      if (!activeSelection) return;
      engine.randomizeRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol,
        getRandomDensity()
      );
    });

    // --- Action Bar: Brush Panel (Brush Size & Mirror Symmetry) ---
    for (const btn of brushSizeButtons) {
      btn.addEventListener('click', () => {
        setBrushSize(btn.dataset.brushSize);
      });
    }

    for (const btn of symmetryButtons) {
      btn.addEventListener('click', () => {
        setSymmetryMode(btn.dataset.symmetry);
      });
    }

    // --- Action Bar: Visual Panel (2D/3D Graph & Age Heatmap) ---
    view2DBtn.addEventListener('click', () => setViewMode('2d'));
    view3DBtn.addEventListener('click', () => setViewMode('3d'));

    ageHeatBtn.addEventListener('click', () => {
      setColorByAge(!colorByAge);
    });

    heightModeSelect.addEventListener('change', () => {
      renderer3D.setHeightMode(heightModeSelect.value);
      if (viewMode === '3d') {
        renderer3D.render();
      }
      heightModeSelect.blur();
    });

    autoOrbitBtn.addEventListener('click', () => {
      setAutoOrbit3D(!autoOrbit3D);
    });

    reset3DBtn.addEventListener('click', () => {
      renderer3D.resetCamera();
      updateTelemetry(engine.getState());
    });

    // --- Action Bar: Center Reset & Clear ---
    resetBtn.addEventListener('click', () => engine.reset());
    clearBtn.addEventListener('click', () => engine.clear());

    // --- Action Bar: Stamp Controls ---
    stampSelect.addEventListener('change', () => {
      stampSource = 'catalog';
      stampPatternId = stampSelect.value;
      stampRotations = 0;
      stampFlipH = false;
      stampFlipV = false;
      stampAngleEl.textContent = '0°';
      syncStampDropdownDeleteBtn();
      refreshStampPreview();
      stampSelect.blur();
    });

    deleteCustomBtn.addEventListener('click', () => {
      if (stampSource !== 'catalog') return;
      const p = getPattern(stampPatternId);
      if (!p || !p.isCustom) return;
      deleteCustomPattern(p.id);
      populatePatternSelect(stampSelect, 'glider');
      stampPatternId = stampSelect.value;
      syncStampDropdownDeleteBtn();
      refreshStampPreview();
      showToast(`Deleted custom pattern "${p.name}"`);
    });

    function rotateStamp() {
      stampRotations = (stampRotations + 1) % 4;
      stampAngleEl.textContent = `${stampRotations * 90}°`;
      if (activeTool !== 'stamp') {
        setActiveTool('stamp');
      } else {
        refreshStampPreview();
      }
    }

    function flipActiveStampOrSelection(axis) {
      if (viewMode === '2d' && activeTool === 'stamp') {
        if (axis === 'h') {
          stampFlipH = !stampFlipH;
        } else {
          stampFlipV = !stampFlipV;
        }
        refreshStampPreview();
        return;
      }
      if (activeSelection) {
        engine.transformRegion(
          activeSelection.startRow,
          activeSelection.startCol,
          activeSelection.endRow,
          activeSelection.endCol,
          axis === 'h' ? flipMatrixHorizontal : flipMatrixVertical
        );
      }
    }

    rotateStampBtn.addEventListener('click', rotateStamp);
    stampFlipHBtn.addEventListener('click', () => flipActiveStampOrSelection('h'));
    stampFlipVBtn.addEventListener('click', () => flipActiveStampOrSelection('v'));

    // --- Action Bar: Selection Superpowers ---
    selCopyBtn.addEventListener('click', () => copySelection({ cut: false }));
    selCutBtn.addEventListener('click', () => copySelection({ cut: true }));
    selPasteBtn.addEventListener('click', pasteClipboardAsStamp);
    quickPasteBtn.addEventListener('click', pasteClipboardAsStamp);
    selFlipHBtn.addEventListener('click', () => flipActiveStampOrSelection('h'));
    selFlipVBtn.addEventListener('click', () => flipActiveStampOrSelection('v'));
    selInvertBtn.addEventListener('click', () => {
      if (!activeSelection) return;
      engine.invertRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol
      );
    });
    selSaveBtn.addEventListener('click', openSavePopover);

    // Save Custom Stamp Popover form
    cancelSaveBtn.addEventListener('click', closeSavePopover);
    saveForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeSelection) {
        closeSavePopover();
        return;
      }
      const raw = engine.lattice.extractRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol
      );
      try {
        const saved = saveCustomPattern(saveNameInput.value, raw);
        populatePatternSelect(stampSelect, saved.id);
        stampSource = 'catalog';
        stampPatternId = saved.id;
        stampRotations = 0;
        stampFlipH = false;
        stampFlipV = false;
        stampAngleEl.textContent = '0°';
        closeSavePopover();
        syncStampDropdownDeleteBtn();
        showToast(`Saved "${saved.name}" (${saved.cells} cells) to Custom Stamps`);
      } catch (err) {
        showToast(err.message || 'Could not save pattern');
      }
    });

    // --- Banner Selection Actions ---
    clearSelBtn.addEventListener('click', clearSelection);
    clearSelCellsBtn.addEventListener('click', () => {
      if (!activeSelection) return;
      engine.clearRegion(
        activeSelection.startRow,
        activeSelection.startCol,
        activeSelection.endRow,
        activeSelection.endCol
      );
    });

    // --- Left Sidebar: Speed, Trail (above Grid) & Grid Toggle ---
    speedSlider.addEventListener('input', () => {
      const tps = engine.setSpeed(Number(speedSlider.value));
      speedValueEl.textContent = `${tps}/s`;
    });
    speedSlider.addEventListener('change', () => speedSlider.blur());

    trailToggleBtn.addEventListener('click', () => setTrailsVisible(!showTrails));
    gridToggleBtn.addEventListener('click', () => setGridVisible(!renderer2D.showGrid));

    // --- Right Sidebar: Zoom, Fit & Non-Interfering Pan Pad ---
    zoomInBtn.addEventListener('click', () => {
      getActiveRenderer().zoomAt(1.2);
      updateTelemetry(engine.getState());
    });

    zoomOutBtn.addEventListener('click', () => {
      getActiveRenderer().zoomAt(1 / 1.2);
      updateTelemetry(engine.getState());
    });

    zoomFitBtn.addEventListener('click', () => {
      const active = getActiveRenderer();
      active.fitToView();
      active.render();
      updateTelemetry(engine.getState());
    });

    let panHoldInterval = null;
    function stopPanHold() {
      if (panHoldInterval !== null) {
        clearInterval(panHoldInterval);
        panHoldInterval = null;
      }
    }

    for (const btn of panButtons) {
      const [dxUnit, dyUnit] = btn.dataset.pan.split(',').map(Number);
      const stepPx = 36;

      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        getActiveRenderer().panBy(dxUnit * stepPx, dyUnit * stepPx);
        stopPanHold();
        panHoldInterval = setInterval(() => {
          getActiveRenderer().panBy(dxUnit * 22, dyUnit * 22);
        }, 45);
      });
      btn.addEventListener('pointerup', stopPanHold);
      btn.addEventListener('pointerleave', stopPanHold);
      btn.addEventListener('pointercancel', stopPanHold);
    }

    let knobDragging = false;
    let knobMoved = false;
    let knobLastX = 0;
    let knobLastY = 0;

    panKnob.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      knobDragging = true;
      knobMoved = false;
      knobLastX = event.clientX;
      knobLastY = event.clientY;
      panKnob.classList.add('dragging');
      panKnob.setPointerCapture(event.pointerId);
    });

    panKnob.addEventListener('pointermove', (event) => {
      if (!knobDragging) return;
      const dx = event.clientX - knobLastX;
      const dy = event.clientY - knobLastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        knobMoved = true;
        getActiveRenderer().panBy(dx * 2.2, dy * 2.2);
        knobLastX = event.clientX;
        knobLastY = event.clientY;
      }
    });

    function endKnobDrag(event) {
      if (!knobDragging) return;
      knobDragging = false;
      panKnob.classList.remove('dragging');
      if (panKnob.hasPointerCapture(event.pointerId)) {
        panKnob.releasePointerCapture(event.pointerId);
      }
      if (!knobMoved) {
        const active = getActiveRenderer();
        active.centerGrid();
        active.render();
      }
    }

    panKnob.addEventListener('pointerup', endKnobDrag);
    panKnob.addEventListener('pointercancel', endKnobDrag);

    // --- Smooth 60 FPS Keyboard Panning (WASD) ---
    const heldPanKeys = new Set();
    let keyPanRafId = null;
    let keyPanLastTs = null;

    function runKeyPanFrame(ts) {
      if (heldPanKeys.size === 0) {
        keyPanRafId = null;
        keyPanLastTs = null;
        return;
      }

      if (keyPanLastTs !== null) {
        const dtSec = Math.min(0.05, (ts - keyPanLastTs) / 1000);
        const speedPxPerSec = 520;
        let dx = 0;
        let dy = 0;

        if (heldPanKeys.has('left')) dx += 1;
        if (heldPanKeys.has('right')) dx -= 1;
        if (heldPanKeys.has('up')) dy += 1;
        if (heldPanKeys.has('down')) dy -= 1;

        if (dx !== 0 || dy !== 0) {
          const norm = dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1;
          getActiveRenderer().panBy(dx * norm * speedPxPerSec * dtSec, dy * norm * speedPxPerSec * dtSec);
        }
      }

      keyPanLastTs = ts;
      keyPanRafId = global.requestAnimationFrame(runKeyPanFrame);
    }

    function startKeyPan(dir) {
      const wasHeld = heldPanKeys.has(dir);
      heldPanKeys.add(dir);
      if (!wasHeld) {
        const active = getActiveRenderer();
        const nudge = Math.max(18, Math.round(active.getCameraState().cellSize * 1.5));
        const dx = dir === 'left' ? nudge : dir === 'right' ? -nudge : 0;
        const dy = dir === 'up' ? nudge : dir === 'down' ? -nudge : 0;
        active.panBy(dx, dy);
      }
      if (keyPanRafId === null && typeof global.requestAnimationFrame === 'function') {
        keyPanLastTs = null;
        keyPanRafId = global.requestAnimationFrame(runKeyPanFrame);
      }
    }

    function stopKeyPan(dir) {
      if (dir) {
        heldPanKeys.delete(dir);
      } else {
        heldPanKeys.clear();
      }
      if (heldPanKeys.size === 0 && keyPanRafId !== null) {
        global.cancelAnimationFrame(keyPanRafId);
        keyPanRafId = null;
        keyPanLastTs = null;
      }
    }

    function mapPanDirection(code) {
      if (code === 'KeyW') return 'up';
      if (code === 'KeyS') return 'down';
      if (code === 'KeyA') return 'left';
      if (code === 'KeyD') return 'right';
      return null;
    }

    // --- Canvas Pointer & Wheel Interactions ---
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const pivotX = event.clientX - rect.left;
        const pivotY = event.clientY - rect.top;
        const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
        getActiveRenderer().zoomAt(factor, pivotX, pivotY);
        updateTelemetry(engine.getState());
        refreshStampPreview();
      },
      { passive: false }
    );

    let pointerAction = null; // 'draw' | 'select' | 'pan' | 'orbit' | null
    let drawTargetState = ALIVE;
    let lastDrawCell = null;
    let selectAnchor = null;
    let lastPanX = 0;
    let lastPanY = 0;

    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      const cssX = event.clientX - rect.left;
      const cssY = event.clientY - rect.top;

      // Always-available non-interfering pan: Right-drag, Middle-drag, or Alt+Left-drag
      const isPanGesture =
        event.button === 1 ||
        event.button === 2 ||
        (event.button === 0 && (event.altKey || altPressed));

      if (isPanGesture) {
        pointerAction = 'pan';
        lastPanX = event.clientX;
        lastPanY = event.clientY;
        canvas.classList.add('panning');
        canvas.setPointerCapture(event.pointerId);
        return;
      }

      if (event.button !== 0) {
        return;
      }

      // In 3D Graph view, Left-drag orbits & tilts the 3D camera smoothly
      if (viewMode === '3d') {
        pointerAction = 'orbit';
        lastPanX = event.clientX;
        lastPanY = event.clientY;
        canvas.classList.add('panning');
        canvas.setPointerCapture(event.pointerId);
        return;
      }

      // Shift+Left-drag selects an area directly even while in Draw mode
      const isSelectGesture = activeTool === 'select' || (activeTool === 'draw' && event.shiftKey);
      if (isSelectGesture) {
        pointerAction = 'select';
        const cell = screenToClampedCell(cssX, cssY);
        selectAnchor = cell;
        applySelectionCorners(cell, cell);
        canvas.setPointerCapture(event.pointerId);
        return;
      }

      if (activeTool === 'stamp') {
        const hit = renderer2D.screenToCell(cssX, cssY);
        if (hit.inBounds) {
          const matrix = getOrientedStampMatrix();
          const { anchorRow, anchorCol } = computeStampAnchor(hit.row, hit.col, matrix);
          engine.stampMatrix(matrix, anchorRow, anchorCol, { rotations: 0, onlyAlive: true });
        }
        return;
      }

      if (activeTool === 'draw') {
        const hit = renderer2D.screenToCell(cssX, cssY);
        if (!hit.inBounds) {
          return;
        }
        pointerAction = 'draw';
        const current = engine.lattice.getCell(hit.row, hit.col);
        drawTargetState = current === ALIVE ? DEAD : ALIVE;
        lastDrawCell = { row: hit.row, col: hit.col };
        renderer2D.hoverCell = lastDrawCell;
        const points = expandBrushCells(
          [lastDrawCell],
          engine.lattice.rows,
          engine.lattice.cols,
          {
            brushSize,
            symmetryMode,
            boundaryMode: engine.lattice.boundaryMode,
            guaranteeOne: true,
          }
        );
        engine.setCells(points, drawTargetState);
        canvas.setPointerCapture(event.pointerId);
      }
    });

    canvas.addEventListener('pointermove', (event) => {
      const rect = canvas.getBoundingClientRect();
      const cssX = event.clientX - rect.left;
      const cssY = event.clientY - rect.top;

      if (pointerAction === 'pan') {
        getActiveRenderer().panBy(event.clientX - lastPanX, event.clientY - lastPanY);
        lastPanX = event.clientX;
        lastPanY = event.clientY;
        return;
      }

      if (pointerAction === 'orbit') {
        const dx = event.clientX - lastPanX;
        const dy = event.clientY - lastPanY;
        renderer3D.orbitBy(dx * 0.0085, dy * 0.0075);
        lastPanX = event.clientX;
        lastPanY = event.clientY;
        return;
      }

      if (viewMode === '3d') {
        return;
      }

      if (pointerAction === 'select' && selectAnchor) {
        const curr = screenToClampedCell(cssX, cssY);
        applySelectionCorners(selectAnchor, curr);
        return;
      }

      if (pointerAction === 'draw' && lastDrawCell) {
        const curr = screenToClampedCell(cssX, cssY);
        if (curr.row !== lastDrawCell.row || curr.col !== lastDrawCell.col) {
          const line = getLineCells(lastDrawCell.row, lastDrawCell.col, curr.row, curr.col);
          const strokeAnchors = brushSize === 'spray' && line.length > 1 ? line.slice(1) : line;
          renderer2D.hoverCell = curr;
          const points = expandBrushCells(
            strokeAnchors,
            engine.lattice.rows,
            engine.lattice.cols,
            {
              brushSize,
              symmetryMode,
              boundaryMode: engine.lattice.boundaryMode,
            }
          );
          if (points.length > 0) {
            engine.setCells(points, drawTargetState);
          }
          lastDrawCell = curr;
        }
        return;
      }

      const hit = renderer2D.screenToCell(cssX, cssY);
      lastHoverCell = hit;
      renderer2D.setHoverCell(hit.inBounds ? hit : null);
      if (activeTool === 'stamp') {
        refreshStampPreview();
      }
    });

    function endPointer(event) {
      if (!pointerAction) {
        return;
      }
      pointerAction = null;
      lastDrawCell = null;
      selectAnchor = null;
      canvas.classList.remove('panning');
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    }

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('pointerleave', () => {
      lastHoverCell = null;
      renderer2D.setHoverCell(null);
      if (activeTool === 'stamp') {
        renderer2D.setPreview(null);
      }
    });

    // --- Brand Info Modal, About Popup, Exit Screen & Full-Screen 70%/30% Album ---
    const overlays =
      typeof initOverlays === 'function'
        ? initOverlays({
            pauseMainSim: () => {
              engine.pause();
              setAutoOrbit3D(false);
            },
            getAppearance: () => ({
              theme: activeTheme,
              colorMode: activeColorMode,
            }),
            loadIntoMainSim: (patternId) => {
              if (viewMode === '3d') {
                setViewMode('2d');
              }
              loadPresetScene(patternId);
              populatePatternSelect(stampSelect, stampSelect.value);
            },
          })
        : { isAnyOverlayOpen: () => false };

    // --- Keyboard Shortcuts ---
    window.addEventListener('keydown', (event) => {
      if (overlays.isAnyOverlayOpen()) {
        return;
      }

      if (event.key === 'Alt') {
        altPressed = true;
        canvas.classList.add('pan-ready');
        return;
      }

      const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
      const isFormControl = tag === 'input' || tag === 'select' || tag === 'textarea';

      if (event.key === 'Escape') {
        if (!savePopover.hidden) {
          closeSavePopover();
          return;
        }
        if (!helpPopover.hidden) {
          toggleHelp(false);
          return;
        }
        if (activeTool === 'stamp') {
          setActiveTool('draw');
          return;
        }
        clearSelection();
        return;
      }

      if (isFormControl) {
        return;
      }

      // Excel Clipboard Shortcuts: Ctrl/Cmd + C, X, V
      if (event.ctrlKey || event.metaKey) {
        if (event.code === 'KeyC' && activeSelection) {
          event.preventDefault();
          copySelection({ cut: false });
          return;
        }
        if (event.code === 'KeyX' && activeSelection) {
          event.preventDefault();
          copySelection({ cut: true });
          return;
        }
        if (event.code === 'KeyV' && clipboardMatrix) {
          event.preventDefault();
          pasteClipboardAsStamp();
          return;
        }
        return;
      }

      if (event.altKey) {
        return;
      }

      // Excel-style rectangular selection expand/shrink via Shift + Arrow Keys
      if (event.shiftKey) {
        if (event.code === 'ArrowUp') {
          event.preventDefault();
          extendSelectionBy(-1, 0);
          return;
        }
        if (event.code === 'ArrowDown') {
          event.preventDefault();
          extendSelectionBy(1, 0);
          return;
        }
        if (event.code === 'ArrowLeft') {
          event.preventDefault();
          extendSelectionBy(0, -1);
          return;
        }
        if (event.code === 'ArrowRight') {
          event.preventDefault();
          extendSelectionBy(0, 1);
          return;
        }
      }

      // Smooth 60 FPS keyboard panning via WASD
      const panDir = mapPanDirection(event.code);
      if (panDir) {
        event.preventDefault();
        startKeyPan(panDir);
        return;
      }

      switch (event.code) {
        case 'Space':
          event.preventDefault();
          engine.togglePlay();
          break;
        case 'ArrowRight':
        case 'Period':
          event.preventDefault();
          engine.pause();
          engine.step();
          break;
        case 'ArrowLeft':
        case 'Comma':
          event.preventDefault();
          engine.pause();
          engine.stepBack();
          break;
        case 'Digit1':
          setActiveTool('draw');
          break;
        case 'Digit2':
          setActiveTool('select');
          break;
        case 'Digit3':
          setActiveTool('stamp');
          break;
        case 'KeyR':
          rotateStamp();
          break;
        case 'KeyX':
          flipActiveStampOrSelection('h');
          break;
        case 'KeyY':
          flipActiveStampOrSelection('v');
          break;
        case 'KeyI':
          if (activeSelection) {
            engine.invertRegion(
              activeSelection.startRow,
              activeSelection.startCol,
              activeSelection.endRow,
              activeSelection.endCol
            );
          }
          break;
        case 'KeyV':
          setViewMode(viewMode === '2d' ? '3d' : '2d');
          break;
        case 'KeyH':
          setColorByAge(!colorByAge);
          break;
        case 'KeyT':
          setTrailsVisible(!showTrails);
          break;
        case 'KeyC':
          engine.clear();
          break;
        case 'KeyN':
          engine.randomize(getRandomDensity());
          break;
        case 'BracketLeft': {
          const idx = BRUSH_SIZES.indexOf(brushSize);
          const nextSize = BRUSH_SIZES[(idx - 1 + BRUSH_SIZES.length) % BRUSH_SIZES.length];
          setBrushSize(nextSize);
          showToast(`Brush: ${BRUSH_LABELS[nextSize]}`);
          break;
        }
        case 'BracketRight': {
          const idx = BRUSH_SIZES.indexOf(brushSize);
          const nextSize = BRUSH_SIZES[(idx + 1) % BRUSH_SIZES.length];
          setBrushSize(nextSize);
          showToast(`Brush: ${BRUSH_LABELS[nextSize]}`);
          break;
        }
        case 'KeyM': {
          const idx = SYMMETRY_ORDER.indexOf(symmetryMode);
          const nextSym = SYMMETRY_ORDER[(idx + 1) % SYMMETRY_ORDER.length];
          setSymmetryMode(nextSym);
          showToast(`Mirror: ${SYMMETRY_LABELS[nextSym]}`);
          break;
        }
        case 'KeyG':
          setGridVisible(!renderer2D.showGrid);
          break;
        case 'Delete':
        case 'Backspace':
          if (activeSelection) {
            event.preventDefault();
            engine.clearRegion(
              activeSelection.startRow,
              activeSelection.startCol,
              activeSelection.endRow,
              activeSelection.endCol
            );
          }
          break;
        case 'Equal':
        case 'NumpadAdd':
          getActiveRenderer().zoomAt(1.2);
          updateTelemetry(engine.getState());
          break;
        case 'Minus':
        case 'NumpadSubtract':
          getActiveRenderer().zoomAt(1 / 1.2);
          updateTelemetry(engine.getState());
          break;
        case 'Digit0': {
          const active = getActiveRenderer();
          active.fitToView();
          active.render();
          updateTelemetry(engine.getState());
          break;
        }
        case 'Slash':
          if (event.shiftKey) {
            toggleHelp();
          }
          break;
        default:
          break;
      }
    });

    window.addEventListener('keyup', (event) => {
      if (event.key === 'Alt') {
        altPressed = false;
        canvas.classList.remove('pan-ready');
        return;
      }
      const dir = mapPanDirection(event.code);
      if (dir) {
        stopKeyPan(dir);
      }
    });

    window.addEventListener('blur', () => {
      altPressed = false;
      canvas.classList.remove('pan-ready');
      stopPanHold();
      stopKeyPan();
    });

    // --- Initial Boot State (batched into one single render) ---
    canvas.dataset.view = viewMode;
    setActiveTheme(activeTheme);
    setColorMode(activeColorMode);
    setTrailsVisible(false);
    setGridVisible(true);
    setColorByAge(false);
    setActiveMenu('run');
    setBrushSize('1', { switchToDraw: false });
    setSymmetryMode(SymmetryMode.NONE, { switchToDraw: false });
    setActiveTool('draw');
    speedValueEl.textContent = `${engine.ticksPerSecond}/s`;
    densityValueEl.textContent = `${densitySlider.value}%`;
    boundarySelect.value = engine.lattice.boundaryMode;
    loadPresetScene('gosperGliderGun');
    isBooting = false;
    renderActiveView();
    updateTelemetry(engine.getState());
    engine.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSimulator);
  } else {
    initSimulator();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
