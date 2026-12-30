/**
 * Brand info modal (live 5-pattern showcase), About popup, Exit fallback screen,
 * and 70/30 Pattern & verified B3/S23 Logic Gate Album.
 */
(function (global) {
  'use strict';

  const G =
    typeof module !== 'undefined' && module.exports
      ? Object.assign(
          {},
          require('./automaton.js'),
          require('./patterns.js'),
          require('./renderer.js')
        )
      : global.GameOfLife;
  const {
    ALIVE,
    BoundaryMode,
    Lattice,
    parsePattern,
    flipMatrixHorizontal,
    listPatterns,
    getPattern,
    THEMES,
    THEMES_LIGHT,
  } = G;

  // --- Verified B3/S23 Gate Primitives ---
  const EATER1_SE = parsePattern([
    'OO..',
    'O.O.',
    '..O.',
    '..OO',
  ]);
  const EATER1_SW = flipMatrixHorizontal(EATER1_SE);

  // Cache of pre-warmed logic gate steady-state lattices (each call returns an independent clone)
  const gateCache = new Map();

  /**
   * Builds a verified B3/S23 glider-stream logic gate lattice for given boolean inputs.
   * All coordinates are verified for zero-debris 90-degree glider annihilation and exact period-30 steady state.
   * Pre-warmed steady states are cached so toggling inputs or replaying is instantaneous.
   */
  function buildLogicGateLattice(gateId, inputA, inputB) {
    const aBit = inputA ? 1 : 0;
    const bBit = inputB ? 1 : 0;
    const cacheKey =
      gateId === 'eater1'
        ? 'eater1'
        : gateId === 'gateNot'
        ? `gateNot_${aBit}`
        : `${gateId}_${aBit}_${bBit}`;

    const cached = gateCache.get(cacheKey);
    if (cached) {
      return cached.clone();
    }

    const gunSE = getPattern('gosperGliderGun').matrix;
    const gunSW = flipMatrixHorizontal(gunSE);
    let lattice = null;

    if (gateId === 'gateNot') {
      lattice = new Lattice(68, 98, BoundaryMode.ABSORBING);
      lattice.loadMatrix(gunSW, 4, 45); // Clock / Output SW stream
      if (inputA) {
        lattice.loadMatrix(gunSE, 3, 4); // Input A annihilates Clock at (27, 44)
      }
      for (let t = 0; t < 180; t++) lattice.step();
    } else if (gateId === 'gateAnd') {
      lattice = new Lattice(88, 126, BoundaryMode.ABSORBING);
      lattice.loadMatrix(gunSW, 4, 82);      // Clock SW stream
      lattice.loadMatrix(EATER1_SW, 52, 52); // Eats unused Clock gliders past Stage 2
      if (inputB) {
        lattice.loadMatrix(gunSE, 3, 41);    // Stage 1: B kills Clock
      }
      if (inputA) {
        lattice.loadMatrix(gunSE, 18, 26);   // Stage 2: survives iff Clock was killed by B
      }
      for (let t = 0; t < 300; t++) lattice.step();
    } else if (gateId === 'gateNor') {
      lattice = new Lattice(88, 126, BoundaryMode.ABSORBING);
      lattice.loadMatrix(gunSW, 4, 82);      // Clock / Output SW stream
      lattice.loadMatrix(EATER1_SE, 52, 74); // Eats Input B if A already killed Clock
      if (inputA) {
        lattice.loadMatrix(gunSE, 3, 41);    // Stage 1: A kills Clock
      }
      if (inputB) {
        lattice.loadMatrix(gunSE, 18, 26);   // Stage 2: B kills Clock
      }
      for (let t = 0; t < 240; t++) lattice.step();
    } else if (gateId === 'gateOr') {
      lattice = new Lattice(98, 126, BoundaryMode.ABSORBING);
      lattice.loadMatrix(gunSW, 4, 82);      // Clock 1 (internal NOR beam)
      lattice.loadMatrix(EATER1_SE, 52, 74); // Eats Input B if A already killed Clock 1
      lattice.loadMatrix(EATER1_SW, 67, 37); // Eats internal NOR beam past Stage 3
      if (inputA) {
        lattice.loadMatrix(gunSE, 3, 41);    // Stage 1: A kills Clock 1
      }
      if (inputB) {
        lattice.loadMatrix(gunSE, 18, 26);   // Stage 2: B kills Clock 1
      }
      lattice.loadMatrix(gunSE, 33, 11);     // Clock 2 (Output SE stream, inverted by NOR at Stage 3)
      for (let t = 0; t < 360; t++) lattice.step();
    } else if (gateId === 'eater1') {
      lattice = new Lattice(52, 74, BoundaryMode.ABSORBING);
      lattice.loadMatrix(gunSE, 3, 3);
      lattice.loadMatrix(EATER1_SE, 27, 41);
      for (let t = 0; t < 120; t++) lattice.step();
    }

    if (!lattice) {
      return null;
    }

    gateCache.set(cacheKey, lattice);
    return lattice.clone();
  }

  // --- Rich Educational Metadata for All Built-In Album Entries ---
  const ALBUM_DOCS = Object.freeze({
    gateOr: {
      id: 'gateOr',
      name: 'OR Gate (A OR B)',
      category: 'Logic Gate',
      isGate: true,
      inputs: ['A', 'B'],
      defaultA: true,
      defaultB: false,
      computeOut: (a, b) => a || b,
      stats: { Period: '30 gen', Guns: '4 Gosper', Signal: 'Glider stream', Basis: 'De Morgan' },
      summary:
        'A real digital OR logic gate built purely from Conway\'s B3/S23 rules using four synchronized Gosper Glider Guns and two Eaters.',
      howItWorks:
        'In Conway\'s Game of Life, a stream of gliders represents binary 1 and an empty lane represents binary 0. Inputs A and B fire perpendicular to Clock 1, producing an internal NOR beam via 90° glider-glider annihilation. That NOR beam then intersects Clock 2 (the Output beam): only when both A = 0 and B = 0 does NOR survive to annihilate Output.',
      significance:
        'Combining OR, AND, and NOT gates proves that Conway\'s Game of Life is Turing-complete — capable of simulating any computer processor.',
      annotations: (a, b) => [
        { row: 1, col: 58, text: `Input A = ${a ? 1 : 0}`, color: a ? 'accent' : 'muted' },
        { row: 16, col: 42, text: `Input B = ${b ? 1 : 0}`, color: b ? 'accent' : 'muted' },
        { row: 2, col: 102, text: 'Clock 1', color: 'muted' },
        { row: 31, col: 25, text: 'Clock 2', color: 'muted' },
        { row: 76, col: 74, text: `OUT = ${a || b ? 1 : 0} ↘`, color: a || b ? 'accent' : 'muted' },
      ],
      tps: 20,
    },

    gateAnd: {
      id: 'gateAnd',
      name: 'AND Gate (A AND B)',
      category: 'Logic Gate',
      isGate: true,
      inputs: ['A', 'B'],
      defaultA: true,
      defaultB: true,
      computeOut: (a, b) => a && b,
      stats: { Period: '30 gen', Guns: '3 Gosper', Signal: 'Glider stream', Basis: 'Double NOT' },
      summary:
        'Outputs a continuous glider stream (1) if and only if both Input A and Input B are active (1).',
      howItWorks:
        'Input B intercepts the Clock gun at Stage 1. When B = 1, the Clock beam is annihilated, clearing the intersection so Input A glides straight through to Output. When B = 0, the Clock survives to Stage 2 and annihilates Input A at 90°, forcing Output = 0.',
      significance:
        'Uses the exact phase identity that shifting a gun by (+15, −15) delays arrival by 60 generations — two full periods of the Gosper Glider Gun.',
      annotations: (a, b) => [
        { row: 1, col: 58, text: `Input B = ${b ? 1 : 0}`, color: b ? 'accent' : 'muted' },
        { row: 16, col: 42, text: `Input A = ${a ? 1 : 0}`, color: a ? 'accent' : 'muted' },
        { row: 2, col: 102, text: 'Clock (1)', color: 'muted' },
        { row: 64, col: 86, text: `OUT = ${a && b ? 1 : 0} ↘`, color: a && b ? 'accent' : 'muted' },
      ],
      tps: 20,
    },

    gateNot: {
      id: 'gateNot',
      name: 'NOT Gate (Inverter)',
      category: 'Logic Gate',
      isGate: true,
      inputs: ['A'],
      defaultA: true,
      defaultB: false,
      computeOut: (a) => !a,
      stats: { Period: '30 gen', Guns: '2 Gosper', Signal: 'Glider stream', Basis: '90° Crash' },
      summary:
        'The fundamental building block of Life computers: inverts an incoming glider stream from 1 → 0 or 0 → 1.',
      howItWorks:
        'A Clock Gosper Glider Gun continuously emits a binary 1 stream toward the bottom-left Output. When Input A = 1, its perpendicular gliders collide with the Clock gliders at an exact asymmetric offset (Δr = 1, Δc = 41), cleanly annihilating both gliders with zero debris.',
      significance:
        'Almost every complex circuit in Conway\'s Life — memory latches, adders, and digital clocks — relies on clean 90° glider annihilation.',
      annotations: (a) => [
        { row: 1, col: 20, text: `Input A = ${a ? 1 : 0}`, color: a ? 'accent' : 'muted' },
        { row: 2, col: 64, text: 'Clock (1)', color: 'muted' },
        { row: 50, col: 22, text: `↙ OUT = ${!a ? 1 : 0}`, color: !a ? 'accent' : 'muted' },
      ],
      tps: 18,
    },

    gateNor: {
      id: 'gateNor',
      name: 'NOR Gate (Universal)',
      category: 'Logic Gate',
      isGate: true,
      inputs: ['A', 'B'],
      defaultA: false,
      defaultB: false,
      computeOut: (a, b) => !(a || b),
      stats: { Period: '30 gen', Guns: '3 Gosper', Signal: 'Glider stream', Basis: 'Universal' },
      summary:
        'Outputs 1 only when BOTH Input A and Input B are 0. Because NOR is functionally complete, any digital circuit can be built from NOR gates alone.',
      howItWorks:
        'Clock emits a continuous 1 stream toward Output. Either Input A (at Stage 1) or Input B (at Stage 2) can intercept and cleanly annihilate the Clock beam. An Eater 1 catches Input B cleanly whenever Input A has already destroyed the Clock.',
      significance:
        'Just like the Apollo Guidance Computer was built exclusively from electronic NOR gates, this 3-gun pattern is sufficient for universal computation in Life.',
      annotations: (a, b) => [
        { row: 1, col: 58, text: `Input A = ${a ? 1 : 0}`, color: a ? 'accent' : 'muted' },
        { row: 16, col: 42, text: `Input B = ${b ? 1 : 0}`, color: b ? 'accent' : 'muted' },
        { row: 2, col: 102, text: 'Clock', color: 'muted' },
        { row: 64, col: 42, text: `↙ OUT = ${!(a || b) ? 1 : 0}`, color: !(a || b) ? 'accent' : 'muted' },
      ],
      tps: 20,
    },

    eater1: {
      id: 'eater1',
      name: 'Eater 1 (Glider Trap)',
      category: 'Logic Gate',
      isGate: true,
      inputs: [],
      stats: { Cells: '7 (Eater)', Recovery: '4 gen', Type: 'Catalyst', Discoverer: 'Bill Gosper' },
      summary:
        'A tiny 7-cell fishhook still life that absorbs an incoming glider and immediately regenerates itself completely intact.',
      howItWorks:
        'When a glider collides with the hook tip of Eater 1, a brief 4-generation reaction dissolves all 5 cells of the glider while leaving the eater\'s anchor block untouched, which immediately rebuilds the hook before the next glider arrives.',
      significance:
        'Essential in Life engineering for safely terminating unused glider beams (like the waste beams inside our AND, NOR, and OR gates).',
      annotations: () => [
        { row: 1, col: 20, text: 'Gosper Gun', color: 'muted' },
        { row: 24, col: 43, text: 'Eater 1', color: 'accent' },
      ],
      tps: 16,
    },

    gosperGliderGun: {
      id: 'gosperGliderGun',
      name: 'Gosper Glider Gun',
      category: 'Gun',
      stats: { Period: '30 gen', Cells: '36', Growth: 'Linear (+5/30g)', Discoverer: 'Bill Gosper (1970)' },
      summary:
        'The first known finite pattern in Conway\'s Game of Life with unbounded population growth — firing a new Glider every 30 generations.',
      howItWorks:
        'Two unstable "queen bee" shuttles bounce rhythmically between two stabilizing 2×2 Blocks. Each time the two shuttles collide in the center, their reaction pinches off a crisp 5-cell Glider heading southeast.',
      significance:
        'Won John Conway\'s $50 prize in November 1970 by disproving his conjecture that no finite pattern could grow infinitely, and serves as the clock/signal source for Life logic gates.',
      gridRows: 48,
      gridCols: 68,
      loadOffset: [4, 4],
      boundaryMode: BoundaryMode.ABSORBING,
      tps: 16,
    },

    glider: {
      id: 'glider',
      name: 'Glider',
      category: 'Spaceship',
      stats: { Period: '4 gen', Cells: '5', Speed: 'c / 4 diagonal', Discoverer: 'Richard Guy (1970)' },
      summary:
        'The smallest, most iconic spaceship in Conway\'s Game of Life — traveling diagonally across the lattice forever.',
      howItWorks:
        'Every 2 generations the Glider reflects into a glide-symmetric mirror image; after 4 generations it returns to its exact original shape shifted by (+1, +1) cells while keeping exactly 5 live cells on every step.',
      significance:
        'Acts as the fundamental information carrier (a flying "bit") in Game of Life circuits, computers, and universal constructors.',
      gridRows: 22,
      gridCols: 30,
      boundaryMode: BoundaryMode.TOROIDAL,
      tps: 8,
    },

    lwss: {
      id: 'lwss',
      name: 'Lightweight Spaceship',
      category: 'Spaceship',
      stats: { Period: '4 gen', Cells: '9', Speed: 'c / 2 orthogonal', Discoverer: 'John Conway (1970)' },
      summary:
        'The smallest orthogonal spaceship in Conway\'s Game of Life, cruising horizontally at half the speed of light (c/2).',
      howItWorks:
        'Alternates between a compact 9-cell dart and a flared 12-cell spark phase, advancing 2 full columns horizontally every 4 generations.',
      significance:
        'Travels at the theoretical maximum orthogonal spaceship speed (c/2) in B3/S23 — twice as fast orthogonally as a Glider moves diagonally.',
      gridRows: 20,
      gridCols: 36,
      boundaryMode: BoundaryMode.TOROIDAL,
      tps: 10,
    },

    pulsar: {
      id: 'pulsar',
      name: 'Pulsar',
      category: 'Oscillator',
      stats: { Period: '3 gen', Cells: '48', Symmetry: '8-fold (D4)', Discoverer: 'John Conway (1970)' },
      summary:
        'The most famous large oscillator in Conway\'s Game of Life — pulsing rhythmically with exact period 3.',
      howItWorks:
        'Composed of four symmetrically arranged quadrants of bars that expand outward on generation 1, contract into diamond arcs on generation 2, and snap cleanly back into place on generation 3.',
      significance:
        'Despite its 48-cell size, the Pulsar emerges surprisingly often from random soups and symmetrical collisions.',
      gridRows: 23,
      gridCols: 27,
      boundaryMode: BoundaryMode.BOUNDED,
      tps: 5,
    },

    beacon: {
      id: 'beacon',
      name: 'Beacon',
      category: 'Oscillator',
      stats: { Period: '2 gen', Cells: '6 ↔ 8', Symmetry: 'Diagonal', Discoverer: 'John Conway (1970)' },
      summary:
        'Two diagonally touching 2×2 Blocks whose shared inner corner cells flash on and off every generation.',
      howItWorks:
        'When both blocks are complete (8 cells), the two touching inner corners each have 4 neighbors and die of overpopulation. On the next generation, those two empty spots each see 3 neighbors and immediately rebirth.',
      significance:
        'A crystal-clear demonstration of overpopulation (>3) and reproduction (=3) working in alternating harmony.',
      gridRows: 12,
      gridCols: 16,
      boundaryMode: BoundaryMode.BOUNDED,
      tps: 4,
    },

    blinker: {
      id: 'blinker',
      name: 'Blinker',
      category: 'Oscillator',
      stats: { Period: '2 gen', Cells: '3', Symmetry: '4-fold', Discoverer: 'John Conway (1970)' },
      summary:
        'The smallest and most common oscillator in Conway\'s Game of Life — flipping between a horizontal and vertical bar of 3 cells.',
      howItWorks:
        'The two end cells each have only 1 neighbor and die of underpopulation, the center cell has 2 neighbors and survives, and the two cells directly perpendicular to the center each have 3 neighbors and are born.',
      significance:
        'Classic proof of why cellular automata require synchronous double-buffering: updating cells in place would destroy the Blinker\'s symmetry.',
      gridRows: 11,
      gridCols: 15,
      boundaryMode: BoundaryMode.BOUNDED,
      tps: 4,
    },

    toad: {
      id: 'toad',
      name: 'Toad',
      category: 'Oscillator',
      stats: { Period: '2 gen', Cells: '6', Symmetry: '2-fold', Discoverer: 'Simon Norton (1970)' },
      summary:
        'A compact 6-cell period-2 oscillator that rocks back and forth between two offset 3-bars and an open diamond ring.',
      howItWorks:
        'Four crowded inner cells die by overpopulation while four outer dead cells simultaneously experience 3-neighbor births, preserving exact population 6 on every tick.',
      significance:
        'One of the earliest discovered period-2 oscillators and a frequent naturally occurring artifact in random Life soups.',
      gridRows: 12,
      gridCols: 16,
      boundaryMode: BoundaryMode.BOUNDED,
      tps: 4,
    },

    rPentomino: {
      id: 'rPentomino',
      name: 'R-pentomino',
      category: 'Methuselah',
      stats: { Cells: '5', Lifespan: '1,103 gen', Emits: '6 Gliders', Discoverer: 'John Conway (1970)' },
      summary:
        'One of the most famous "Methuselahs": just 5 initial cells that erupt into 1,103 generations of rich chaotic activity.',
      howItWorks:
        'Unlike almost all other 5-cell pentominoes (which die or stabilize in under 10 steps), the asymmetric R-pentomino triggers an expanding chain reaction that eventually settles into 116 cells of still lifes, blinkers, and 6 escaping gliders.',
      significance:
        'Convinced Conway\'s research group that simple local rules could produce astonishingly unpredictable, long-lived emergent complexity.',
      gridRows: 64,
      gridCols: 88,
      boundaryMode: BoundaryMode.ABSORBING,
      tps: 16,
    },

    acorn: {
      id: 'acorn',
      name: 'Acorn',
      category: 'Methuselah',
      stats: { Cells: '7', Lifespan: '5,206 gen', 'Final Pop': '633 cells', Discoverer: 'Charles Corderman (1971)' },
      summary:
        'A tiny 7-cell seed that grows into a sprawling metropolis over 5,206 generations before finally settling down.',
      howItWorks:
        'Starting from just two tiny clumps separated by a gap, Acorn sparks cascading collisions across hundreds of cells, emitting 13 gliders and leaving dozens of blocks, blinkers, beehives, and ships.',
      significance:
        'Illustrates extreme sensitivity to initial conditions: shifting even a single cell of Acorn collapses its evolution completely.',
      gridRows: 74,
      gridCols: 102,
      boundaryMode: BoundaryMode.ABSORBING,
      tps: 20,
    },

    block: {
      id: 'block',
      name: 'Block',
      category: 'Still Life',
      stats: { Period: '1 (Static)', Cells: '4', Symmetry: '8-fold', Discoverer: 'John Conway (1970)' },
      summary:
        'The smallest and most common still life — a 2×2 fixed point where every generation is identical to the last.',
      howItWorks:
        'Every live cell inside the 2×2 square touches exactly 3 live neighbors (Survival), while every adjacent dead cell touches at most 2 live neighbors (no Births).',
      significance:
        'Frequently acts as a reflector or stabilizing anchor inside larger Life machines like the Gosper Glider Gun.',
      gridRows: 10,
      gridCols: 14,
      boundaryMode: BoundaryMode.BOUNDED,
      tps: 4,
    },

    beehive: {
      id: 'beehive',
      name: 'Beehive',
      category: 'Still Life',
      stats: { Period: '1 (Static)', Cells: '6', Symmetry: '4-fold', Discoverer: 'John Conway (1970)' },
      summary:
        'A symmetric 6-cell hexagonal still life and the second most common fixed point found in random Life evolutions.',
      howItWorks:
        'Every live cell has exactly 2 live neighbors (Survival), the two interior empty cells each have 5 neighbors (no Birth), and exterior cells touch at most 2 live cells.',
      significance:
        'Often appears in groups of four ("honey farms") as the clean ash left behind by colliding patterns.',
      gridRows: 11,
      gridCols: 15,
      boundaryMode: BoundaryMode.BOUNDED,
      tps: 4,
    },
  });

  // 5 common components cycled in the compact Brand Info Modal
  const SHOWCASE_IDS = ['glider', 'pulsar', 'lwss', 'gosperGliderGun', 'beacon'];

  /**
   * Synchronizes a preview canvas's backing store with its current CSS box once
   * (called on open, layout toggle, or window resize — never inside rAF ticks).
   */
  function syncPreviewCanvasSize(canvas, metrics, fallbackW = 320, fallbackH = 160) {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || canvas.clientWidth || fallbackW));
    const cssH = Math.max(1, Math.round(rect.height || canvas.clientHeight || fallbackH));
    const dpr = Math.max(1, global.devicePixelRatio || 1);

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    metrics.cssW = cssW;
    metrics.cssH = cssH;
    metrics.dpr = dpr;
    if (!metrics.ctx) {
      metrics.ctx = canvas.getContext('2d', { alpha: false });
    }
    return metrics;
  }

  /**
   * Renders a Lattice cleanly centered inside a preview canvas with crisp HiDPI pixels
   * and optional text annotations (for Logic Gates). Uses cached layout metrics to avoid
   * forced synchronous reflow during rAF animations.
   */
  function drawFittedLattice(canvas, lattice, themeName, colorMode, annotations, metrics) {
    const state =
      metrics && metrics.cssW > 0 && metrics.cssH > 0
        ? metrics
        : syncPreviewCanvasSize(canvas, metrics || {});

    const cssW = state.cssW;
    const cssH = state.cssH;
    const dpr = state.dpr;
    const ctx = state.ctx || canvas.getContext('2d', { alpha: false });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bank = colorMode === 'light' ? THEMES_LIGHT : THEMES;
    const theme = bank[themeName] || bank.emerald;

    ctx.fillStyle = theme.canvasBg;
    ctx.fillRect(0, 0, cssW, cssH);

    const pad = 16;
    const availW = Math.max(1, cssW - pad * 2);
    const availH = Math.max(1, cssH - pad * 2);
    const rawSize = Math.min(availW / lattice.cols, availH / lattice.rows);
    const cellSize = rawSize >= 4 ? Math.floor(rawSize) : rawSize;

    const gridW = lattice.cols * cellSize;
    const gridH = lattice.rows * cellSize;
    const offsetX = Math.floor((cssW - gridW) / 2);
    const offsetY = Math.floor((cssH - gridH) / 2);

    ctx.fillStyle = theme.latticeBg;
    ctx.fillRect(offsetX, offsetY, Math.ceil(gridW), Math.ceil(gridH));

    const drawGrid = cellSize >= 6;
    const inset = drawGrid ? 1 : 0;
    const cells = lattice.cells;
    const cols = lattice.cols;

    if (!state._colX || state._colX.length < cols) {
      state._colX = new Int32Array(cols);
      state._colW = new Int32Array(cols);
    }
    const colX = state._colX;
    const colW = state._colW;
    let prevX = offsetX;
    for (let c = 0; c < cols; c++) {
      const nextX = Math.floor(offsetX + (c + 1) * cellSize);
      colX[c] = prevX + inset;
      colW[c] = Math.max(1, nextX - prevX - inset);
      prevX = nextX;
    }

    ctx.fillStyle = theme.cellAlive;
    let prevY = offsetY;
    for (let r = 0; r < lattice.rows; r++) {
      const rowOffset = r * cols;
      const nextY = Math.floor(offsetY + (r + 1) * cellSize);
      const h = Math.max(1, nextY - prevY - inset);
      const py = prevY + inset;
      prevY = nextY;
      for (let c = 0; c < cols; c++) {
        if (cells[rowOffset + c] === ALIVE) {
          ctx.fillRect(colX[c], py, colW[c], h);
        }
      }
    }

    if (drawGrid) {
      ctx.beginPath();
      ctx.strokeStyle = theme.gridLine;
      ctx.lineWidth = 1;
      for (let c = 0; c <= cols; c++) {
        const x = Math.floor(offsetX + c * cellSize) + 0.5;
        ctx.moveTo(x, offsetY);
        ctx.lineTo(x, offsetY + gridH);
      }
      for (let r = 0; r <= lattice.rows; r++) {
        const y = Math.floor(offsetY + r * cellSize) + 0.5;
        ctx.moveTo(offsetX, y);
        ctx.lineTo(offsetX + gridW, y);
      }
      ctx.stroke();
    }

    // Subtle crisp frame around lattice
    ctx.strokeStyle = colorMode === 'light' ? '#cbd5e1' : '#1e293b';
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX + 0.5, offsetY + 0.5, Math.max(1, Math.ceil(gridW) - 1), Math.max(1, Math.ceil(gridH) - 1));

    // Optional gate signal labels
    if (Array.isArray(annotations) && annotations.length > 0) {
      ctx.save();
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      for (const note of annotations) {
        const px = offsetX + note.col * cellSize;
        const py = offsetY + note.row * cellSize;
        const textW = ctx.measureText(note.text).width;
        const pillW = textW + 12;
        const pillH = 20;
        ctx.fillStyle = colorMode === 'light' ? 'rgba(255, 255, 255, 0.9)' : 'rgba(11, 17, 28, 0.88)';
        ctx.strokeStyle =
          note.color === 'accent'
            ? theme.cellAlive
            : colorMode === 'light'
            ? '#cbd5e1'
            : '#334155';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect
          ? ctx.roundRect(px - pillW / 2, py - pillH / 2, pillW, pillH, 5)
          : ctx.rect(px - pillW / 2, py - pillH / 2, pillW, pillH);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle =
          note.color === 'accent'
            ? theme.cellAlive
            : colorMode === 'light'
            ? '#475569'
            : '#94a3b8';
        ctx.fillText(note.text, px, py + 0.5);
      }
      ctx.restore();
    }
  }

  /**
   * Builds a clean Album item descriptor list (Logic Gates + Classic Patterns + Custom Stamps).
   */
  function getAllAlbumItems() {
    const orderedIds = [
      'gateOr',
      'gateAnd',
      'gateNot',
      'gateNor',
      'eater1',
      'gosperGliderGun',
      'glider',
      'lwss',
      'pulsar',
      'beacon',
      'blinker',
      'toad',
      'rPentomino',
      'acorn',
      'block',
      'beehive',
    ];

    const items = orderedIds.map((id) => ALBUM_DOCS[id]);

    // Append any user-saved Custom Stamps dynamically
    const customPatterns = listPatterns().filter((p) => p.isCustom);
    for (const cp of customPatterns) {
      items.push({
        id: cp.id,
        name: cp.name,
        category: 'Custom',
        isCustom: true,
        stats: { Cells: String(cp.cells), Size: `${cp.cols}×${cp.rows}`, Source: 'Custom Stamp', Rule: 'B3/S23' },
        summary: 'A custom pattern saved from your rectangular selection in the main simulator.',
        howItWorks:
          'Evolves under Conway\'s standard B3/S23 cellular automaton rules inside the Album preview viewport.',
        significance:
          'Stored locally in your browser so you can inspect, test, or reload it anytime.',
        gridRows: Math.max(24, cp.rows + 16),
        gridCols: Math.max(32, cp.cols + 20),
        boundaryMode: BoundaryMode.ABSORBING,
        tps: 8,
      });
    }

    return items;
  }

  function initOverlays(hooks) {
    const { pauseMainSim, getAppearance, loadIntoMainSim } = hooks;

    const brandTrigger = document.getElementById('brand-trigger');
    const brandBackdrop = document.getElementById('brand-modal-backdrop');
    const showcaseCanvas = document.getElementById('showcase-canvas');
    const showcaseTabs = Array.from(document.querySelectorAll('[data-showcase]'));
    const btnOpenAlbum = document.getElementById('btn-open-album');
    const btnOpenAbout = document.getElementById('btn-open-about');
    const btnExitSim = document.getElementById('btn-exit-sim');

    const aboutBackdrop = document.getElementById('about-modal-backdrop');

    const exitOverlay = document.getElementById('exit-overlay');
    const btnReopenSim = document.getElementById('btn-reopen-sim');

    const albumScreen = document.getElementById('album-screen');
    const albumSelect = document.getElementById('album-select');
    const albumPrevBtn = document.getElementById('btn-album-prev');
    const albumNextBtn = document.getElementById('btn-album-next');
    const albumPlayPauseBtn = document.getElementById('btn-album-play-pause');
    const albumReplayBtn = document.getElementById('btn-album-replay');
    const albumSpeedBtn = document.getElementById('btn-album-speed');
    const albumLoadMainBtn = document.getElementById('btn-album-load-main');
    const albumExitBtn = document.getElementById('btn-album-exit');
    const albumCanvas = document.getElementById('album-canvas');
    const albumGateBar = document.getElementById('album-gate-bar');
    const gateToggleA = document.getElementById('gate-toggle-a');
    const gateToggleB = document.getElementById('gate-toggle-b');
    const gateOutBadge = document.getElementById('gate-out-badge');
    const albumInfoEl = document.getElementById('album-info');

    // Brand modal & live 5-pattern showcase
    let showcaseIdx = 0;
    let showcaseLattice = null;
    let showcaseRaf = null;
    let showcaseLastTs = null;
    let showcaseAccum = 0;
    let showcaseCycleMs = 0;
    const showcaseMetrics = { cssW: 0, cssH: 0, dpr: 1, ctx: null };

    function buildShowcaseLattice(patternId) {
      if (patternId === 'gosperGliderGun') {
        const g = new Lattice(34, 52, BoundaryMode.ABSORBING);
        g.loadMatrix(getPattern('gosperGliderGun').matrix, 2, 4);
        for (let i = 0; i < 45; i++) g.step();
        return g;
      }
      if (patternId === 'pulsar') {
        const g = new Lattice(19, 31, BoundaryMode.BOUNDED);
        const m = getPattern('pulsar').matrix;
        g.loadMatrix(m, Math.floor((19 - m.length) / 2), Math.floor((31 - m[0].length) / 2));
        return g;
      }
      if (patternId === 'lwss') {
        const g = new Lattice(14, 30, BoundaryMode.TOROIDAL);
        const m = getPattern('lwss').matrix;
        g.loadMatrix(m, 5, 4);
        return g;
      }
      if (patternId === 'beacon') {
        const g = new Lattice(12, 24, BoundaryMode.BOUNDED);
        const m = getPattern('beacon').matrix;
        g.loadMatrix(m, 4, 10);
        return g;
      }
      // Default: glider
      const g = new Lattice(14, 28, BoundaryMode.TOROIDAL);
      g.loadMatrix(getPattern('glider').matrix, 3, 8);
      return g;
    }

    function selectShowcase(index) {
      showcaseIdx = ((index % SHOWCASE_IDS.length) + SHOWCASE_IDS.length) % SHOWCASE_IDS.length;
      const id = SHOWCASE_IDS[showcaseIdx];
      showcaseLattice = buildShowcaseLattice(id);
      showcaseAccum = 0;
      showcaseCycleMs = 0;
      for (const tab of showcaseTabs) {
        const active = tab.dataset.showcase === id;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-pressed', String(active));
      }
      const { theme, colorMode } = getAppearance();
      drawFittedLattice(showcaseCanvas, showcaseLattice, theme, colorMode, null, showcaseMetrics);
    }

    function onShowcaseFrame(ts) {
      if (brandBackdrop.hidden) {
        showcaseRaf = null;
        return;
      }
      if (showcaseLastTs !== null) {
        const dt = Math.min(120, ts - showcaseLastTs);
        const id = SHOWCASE_IDS[showcaseIdx];
        const tps = id === 'gosperGliderGun' ? 9 : id === 'lwss' ? 6 : id === 'glider' ? 5 : 3;
        const interval = 1000 / tps;
        showcaseAccum += dt;
        showcaseCycleMs += dt;

        let stepped = false;
        while (showcaseAccum >= interval) {
          showcaseAccum -= interval;
          showcaseLattice.step();
          stepped = true;
        }
        if (stepped) {
          const { theme, colorMode } = getAppearance();
          drawFittedLattice(showcaseCanvas, showcaseLattice, theme, colorMode, null, showcaseMetrics);
        }
        // Gently cycle through the 5 classic components every 5.5 seconds
        if (showcaseCycleMs >= 5500) {
          selectShowcase(showcaseIdx + 1);
        }
      }
      showcaseLastTs = ts;
      showcaseRaf = global.requestAnimationFrame(onShowcaseFrame);
    }

    function stopShowcaseLoop() {
      if (showcaseRaf !== null) {
        global.cancelAnimationFrame(showcaseRaf);
        showcaseRaf = null;
      }
      showcaseLastTs = null;
    }

    function openBrandModal() {
      pauseMainSim();
      aboutBackdrop.hidden = true;
      brandBackdrop.hidden = false;
      syncPreviewCanvasSize(showcaseCanvas, showcaseMetrics, 320, 160);
      selectShowcase(0);
      stopShowcaseLoop();
      showcaseRaf = global.requestAnimationFrame(onShowcaseFrame);
    }

    function closeBrandModal() {
      brandBackdrop.hidden = true;
      stopShowcaseLoop();
    }

    brandTrigger.addEventListener('click', openBrandModal);

    for (let i = 0; i < showcaseTabs.length; i++) {
      showcaseTabs[i].addEventListener('click', () => selectShowcase(i));
    }

    brandBackdrop.addEventListener('click', (event) => {
      if (event.target === brandBackdrop) {
        closeBrandModal();
      }
    });

    function openAboutPopup() {
      closeBrandModal();
      aboutBackdrop.hidden = false;
    }

    function closeAboutPopup() {
      aboutBackdrop.hidden = true;
    }

    btnOpenAbout.addEventListener('click', openAboutPopup);

    aboutBackdrop.addEventListener('click', (event) => {
      if (event.target === aboutBackdrop) {
        closeAboutPopup();
      }
    });

    btnExitSim.addEventListener('click', () => {
      closeBrandModal();
      closeAboutPopup();
      closeAlbum();
      pauseMainSim();

      try {
        global.close();
      } catch (_err) {
        // Browsers block window.close() on user-opened tabs; fall back to halted overlay below.
      }

      exitOverlay.hidden = false;
    });

    btnReopenSim.addEventListener('click', () => {
      exitOverlay.hidden = true;
    });

    // Pattern & Logic Gate Album
    let albumItems = [];
    let currentAlbumItem = null;
    let albumLattice = null;
    let albumRunning = true;
    let albumSpeedMult = 1;
    let albumGateA = true;
    let albumGateB = false;
    let albumRaf = null;
    let albumLastTs = null;
    let albumAccum = 0;
    const albumMetrics = { cssW: 0, cssH: 0, dpr: 1, ctx: null };

    function populateAlbumPicker(selectedId) {
      albumItems = getAllAlbumItems();
      albumSelect.innerHTML = '';

      const byCat = new Map();
      for (const item of albumItems) {
        if (!byCat.has(item.category)) {
          byCat.set(item.category, []);
        }
        byCat.get(item.category).push(item);
      }

      const catOrder = ['Logic Gate', 'Gun', 'Spaceship', 'Oscillator', 'Methuselah', 'Still Life', 'Custom'];
      for (const cat of catOrder) {
        const list = byCat.get(cat);
        if (!list || list.length === 0) continue;
        const group = document.createElement('optgroup');
        group.label = cat === 'Custom' ? 'Custom Stamps' : `${cat}s`;
        for (const item of list) {
          const opt = document.createElement('option');
          opt.value = item.id;
          opt.textContent = item.name;
          group.appendChild(opt);
        }
        albumSelect.appendChild(group);
      }

      const exists = albumItems.some((i) => i.id === selectedId);
      albumSelect.value = exists ? selectedId : albumItems[0].id;
    }

    function updateAlbumPlayButton() {
      albumPlayPauseBtn.textContent = albumRunning ? '⏸ Pause' : '▶ Play';
      albumPlayPauseBtn.classList.toggle('primary-active', !albumRunning);
    }

    function renderAlbumCanvas() {
      if (!albumLattice || !currentAlbumItem) return;
      const { theme, colorMode } = getAppearance();
      const notes =
        typeof currentAlbumItem.annotations === 'function'
          ? currentAlbumItem.annotations(albumGateA, albumGateB)
          : null;
      drawFittedLattice(albumCanvas, albumLattice, theme, colorMode, notes, albumMetrics);
    }

    function updateGateControlsUI() {
      if (!currentAlbumItem || !currentAlbumItem.isGate || !currentAlbumItem.inputs || currentAlbumItem.inputs.length === 0) {
        albumGateBar.hidden = true;
        return;
      }
      albumGateBar.hidden = false;

      const hasA = currentAlbumItem.inputs.includes('A');
      const hasB = currentAlbumItem.inputs.includes('B');

      gateToggleA.hidden = !hasA;
      gateToggleB.hidden = !hasB;

      gateToggleA.textContent = `Input A: ${albumGateA ? '1' : '0'}`;
      gateToggleA.classList.toggle('active', albumGateA);
      gateToggleA.setAttribute('aria-pressed', String(albumGateA));

      gateToggleB.textContent = `Input B: ${albumGateB ? '1' : '0'}`;
      gateToggleB.classList.toggle('active', albumGateB);
      gateToggleB.setAttribute('aria-pressed', String(albumGateB));

      const outVal = currentAlbumItem.computeOut(albumGateA, albumGateB);
      gateOutBadge.textContent = `Output: ${outVal ? '1' : '0'}`;
      gateOutBadge.classList.toggle('out-on', outVal);
    }

    function renderAlbumInfoPanel() {
      if (!currentAlbumItem) return;
      const item = currentAlbumItem;

      albumInfoEl.innerHTML = '';

      const catPill = document.createElement('span');
      catPill.className = 'album-cat-pill';
      catPill.textContent = item.category;
      albumInfoEl.appendChild(catPill);

      const title = document.createElement('h2');
      title.className = 'album-item-title';
      title.textContent = item.name;
      albumInfoEl.appendChild(title);

      const summary = document.createElement('p');
      summary.className = 'album-paragraph';
      summary.textContent = item.summary;
      albumInfoEl.appendChild(summary);

      // Key Specs Grid
      if (item.stats) {
        const specsGrid = document.createElement('div');
        specsGrid.className = 'album-specs';
        for (const [k, v] of Object.entries(item.stats)) {
          const box = document.createElement('div');
          box.className = 'album-spec-box';
          const lbl = document.createElement('span');
          lbl.className = 'album-spec-label';
          lbl.textContent = k;
          const val = document.createElement('span');
          val.className = 'album-spec-val';
          val.textContent = v;
          box.append(lbl, val);
          specsGrid.appendChild(box);
        }
        albumInfoEl.appendChild(specsGrid);
      }

      // Live Truth Table for Logic Gates
      if (item.isGate && item.inputs && item.inputs.length > 0) {
        const ttHeading = document.createElement('h3');
        ttHeading.className = 'album-subheading';
        ttHeading.textContent = 'Live Truth Table';
        albumInfoEl.appendChild(ttHeading);

        const table = document.createElement('table');
        table.className = 'truth-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        for (const inp of item.inputs) {
          const th = document.createElement('th');
          th.textContent = `Input ${inp}`;
          headRow.appendChild(th);
        }
        const thOut = document.createElement('th');
        thOut.textContent = 'Output';
        headRow.appendChild(thOut);
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        const combos =
          item.inputs.length === 1
            ? [[false], [true]]
            : [
                [false, false],
                [false, true],
                [true, false],
                [true, true],
              ];

        for (const combo of combos) {
          const tr = document.createElement('tr');
          const isCurrent =
            item.inputs.length === 1
              ? combo[0] === albumGateA
              : combo[0] === albumGateA && combo[1] === albumGateB;
          if (isCurrent) {
            tr.classList.add('current-row');
          }
          for (const v of combo) {
            const td = document.createElement('td');
            td.textContent = v ? '1' : '0';
            tr.appendChild(td);
          }
          const outTd = document.createElement('td');
          const outVal = item.computeOut(combo[0], combo[1]);
          outTd.textContent = outVal ? '1' : '0';
          outTd.className = outVal ? 'out-one' : 'out-zero';
          tr.appendChild(outTd);
          tbody.appendChild(tr);
        }

        table.appendChild(tbody);
        albumInfoEl.appendChild(table);
      }

      const hHow = document.createElement('h3');
      hHow.className = 'album-subheading';
      hHow.textContent = 'How It Works';
      albumInfoEl.appendChild(hHow);

      const pHow = document.createElement('p');
      pHow.className = 'album-paragraph';
      pHow.textContent = item.howItWorks;
      albumInfoEl.appendChild(pHow);

      const hSig = document.createElement('h3');
      hSig.className = 'album-subheading';
      hSig.textContent = 'Why It Matters';
      albumInfoEl.appendChild(hSig);

      const pSig = document.createElement('p');
      pSig.className = 'album-paragraph';
      pSig.textContent = item.significance;
      albumInfoEl.appendChild(pSig);
    }

    function buildAlbumItemLattice(item) {
      if (item.isGate) {
        return buildLogicGateLattice(item.id, albumGateA, albumGateB);
      }
      const pattern = getPattern(item.id);
      const rows = item.gridRows || Math.max(20, pattern.rows + 12);
      const cols = item.gridCols || Math.max(28, pattern.cols + 16);
      const lattice = new Lattice(rows, cols, item.boundaryMode || BoundaryMode.ABSORBING);
      if (item.loadOffset) {
        lattice.loadMatrix(pattern.matrix, item.loadOffset[0], item.loadOffset[1]);
      } else {
        const r0 = Math.floor((rows - pattern.rows) / 2);
        const c0 = Math.floor((cols - pattern.cols) / 2);
        lattice.loadMatrix(pattern.matrix, r0, c0);
      }
      return lattice;
    }

    function loadAlbumItem(itemId, { preserveGateInputs = false } = {}) {
      const found = albumItems.find((i) => i.id === itemId) || albumItems[0];
      if (!found) return;
      currentAlbumItem = found;
      albumSelect.value = found.id;

      if (found.isGate && !preserveGateInputs) {
        albumGateA = Boolean(found.defaultA);
        albumGateB = Boolean(found.defaultB);
      }

      albumLattice = buildAlbumItemLattice(found);
      albumAccum = 0;

      // "Load in Sim" is available for regular & custom patterns (gates are multi-gun assemblies)
      albumLoadMainBtn.hidden = Boolean(found.isGate);

      updateGateControlsUI();
      syncPreviewCanvasSize(albumCanvas, albumMetrics, 640, 420);
      renderAlbumInfoPanel();
      renderAlbumCanvas();
    }

    function onAlbumFrame(ts) {
      if (albumScreen.hidden) {
        albumRaf = null;
        return;
      }
      if (albumRunning && albumLattice && currentAlbumItem) {
        if (albumLastTs !== null) {
          const dt = Math.min(120, ts - albumLastTs);
          const targetTps = (currentAlbumItem.tps || 10) * albumSpeedMult;
          const interval = 1000 / targetTps;
          albumAccum += dt;
          let steps = 0;
          while (albumAccum >= interval && steps < 6) {
            albumAccum -= interval;
            albumLattice.step();
            steps++;
          }
          if (steps > 0) {
            renderAlbumCanvas();
          }
        }
      }
      albumLastTs = ts;
      albumRaf = global.requestAnimationFrame(onAlbumFrame);
    }

    function stopAlbumLoop() {
      if (albumRaf !== null) {
        global.cancelAnimationFrame(albumRaf);
        albumRaf = null;
      }
      albumLastTs = null;
    }

    function openAlbum() {
      closeBrandModal();
      pauseMainSim();
      albumScreen.hidden = false;
      albumRunning = true;
      albumSpeedMult = 1;
      albumSpeedBtn.textContent = '1×';
      updateAlbumPlayButton();
      populateAlbumPicker('gateOr');
      loadAlbumItem('gateOr');
      stopAlbumLoop();
      albumRaf = global.requestAnimationFrame(onAlbumFrame);
    }

    function closeAlbum() {
      albumScreen.hidden = true;
      stopAlbumLoop();
    }

    btnOpenAlbum.addEventListener('click', openAlbum);
    albumExitBtn.addEventListener('click', closeAlbum);

    albumSelect.addEventListener('change', () => {
      loadAlbumItem(albumSelect.value);
      albumSelect.blur();
    });

    albumPrevBtn.addEventListener('click', () => {
      const idx = albumItems.findIndex((i) => i.id === currentAlbumItem.id);
      const prev = albumItems[(idx - 1 + albumItems.length) % albumItems.length];
      loadAlbumItem(prev.id);
    });

    albumNextBtn.addEventListener('click', () => {
      const idx = albumItems.findIndex((i) => i.id === currentAlbumItem.id);
      const next = albumItems[(idx + 1) % albumItems.length];
      loadAlbumItem(next.id);
    });

    albumPlayPauseBtn.addEventListener('click', () => {
      albumRunning = !albumRunning;
      albumLastTs = null;
      updateAlbumPlayButton();
    });

    albumReplayBtn.addEventListener('click', () => {
      if (currentAlbumItem) {
        loadAlbumItem(currentAlbumItem.id, { preserveGateInputs: true });
      }
    });

    const speedSteps = [0.5, 1, 2];
    albumSpeedBtn.addEventListener('click', () => {
      const idx = speedSteps.indexOf(albumSpeedMult);
      albumSpeedMult = speedSteps[(idx + 1) % speedSteps.length];
      albumSpeedBtn.textContent = `${albumSpeedMult}×`;
    });

    albumLoadMainBtn.addEventListener('click', () => {
      if (currentAlbumItem && !currentAlbumItem.isGate) {
        const id = currentAlbumItem.id;
        closeAlbum();
        loadIntoMainSim(id);
      }
    });

    gateToggleA.addEventListener('click', () => {
      albumGateA = !albumGateA;
      loadAlbumItem(currentAlbumItem.id, { preserveGateInputs: true });
    });

    gateToggleB.addEventListener('click', () => {
      albumGateB = !albumGateB;
      loadAlbumItem(currentAlbumItem.id, { preserveGateInputs: true });
    });

    window.addEventListener('resize', () => {
      if (!brandBackdrop.hidden && showcaseLattice) {
        syncPreviewCanvasSize(showcaseCanvas, showcaseMetrics, 320, 160);
        const { theme, colorMode } = getAppearance();
        drawFittedLattice(showcaseCanvas, showcaseLattice, theme, colorMode, null, showcaseMetrics);
      }
      if (!albumScreen.hidden && albumLattice) {
        syncPreviewCanvasSize(albumCanvas, albumMetrics, 640, 420);
        renderAlbumCanvas();
      }
    });

    // Escape closes active overlay; Space toggles Pause/Play when inside the Album
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!aboutBackdrop.hidden) {
          event.stopImmediatePropagation();
          closeAboutPopup();
        } else if (!brandBackdrop.hidden) {
          event.stopImmediatePropagation();
          closeBrandModal();
        } else if (!albumScreen.hidden) {
          event.stopImmediatePropagation();
          closeAlbum();
        }
        return;
      }

      if (event.code === 'Space' && !albumScreen.hidden) {
        const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
        if (tag !== 'select' && tag !== 'input') {
          event.preventDefault();
          event.stopImmediatePropagation();
          albumRunning = !albumRunning;
          albumLastTs = null;
          updateAlbumPlayButton();
        }
      }
    }, true);

    return {
      isAnyOverlayOpen: () =>
        !brandBackdrop.hidden || !aboutBackdrop.hidden || !albumScreen.hidden || !exitOverlay.hidden,
    };
  }

  const AlbumAPI = Object.freeze({
    buildLogicGateLattice,
    initOverlays,
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AlbumAPI;
  } else {
    global.GameOfLife = Object.assign(global.GameOfLife || {}, AlbumAPI);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
