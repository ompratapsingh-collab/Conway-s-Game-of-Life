/**
 * Unit tests for patterns, SimulationEngine, brush/symmetry geometry,
 * verified B3/S23 Album logic gates, and 2D/3D renderers.
 */
(function (global) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports;
  const Automaton = isNode ? require('../src/automaton.js') : global.GameOfLife;
  const Patterns = isNode ? require('../src/patterns.js') : global.GameOfLife;
  const EngineMod = isNode ? require('../src/engine.js') : global.GameOfLife;
  const RendererMod = isNode ? require('../src/renderer.js') : global.GameOfLife;
  const Renderer3DMod = isNode ? require('../src/renderer3d.js') : global.GameOfLife;
  const AlbumMod = isNode ? require('../src/album.js') : global.GameOfLife;

  const { ALIVE, DEAD, BoundaryMode, Lattice } = Automaton;
  const {
    parsePattern,
    rotateMatrix,
    flipMatrixHorizontal,
    flipMatrixVertical,
    trimMatrix,
    listPatterns,
    getPattern,
    saveCustomPattern,
    deleteCustomPattern,
  } = Patterns;
  const { MIN_TPS, MAX_TPS, SymmetryMode, createSeededRandom, expandBrushCells, SimulationEngine } = EngineMod;
  const { CanvasRenderer } = RendererMod;
  const { Graph3DRenderer } = Renderer3DMod;

  function assert(condition, message) {
    if (!condition) {
      throw new Error(message || 'Assertion failed');
    }
  }

  function assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error(
        `${message ? message + ': ' : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  }

  function assertMatrixEqual(actual, expected, message) {
    const aStr = JSON.stringify(actual);
    const eStr = JSON.stringify(expected);
    if (aStr !== eStr) {
      throw new Error(
        `${message ? message + ': ' : ''}matrix mismatch.\nExpected: ${eStr}\nActual:   ${aStr}`
      );
    }
  }

  function runEngineTests() {
    const suites = [];
    let passed = 0;
    let failed = 0;

    function suite(name, fn) {
      const currentSuite = { name, tests: [], passed: 0, failed: 0 };
      suites.push(currentSuite);

      function test(title, testFn) {
        const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
        try {
          testFn();
          const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
          currentSuite.tests.push({ title, passed: true, durationMs });
          currentSuite.passed++;
          passed++;
        } catch (err) {
          const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
          currentSuite.tests.push({
            title,
            passed: false,
            error: err && err.message ? err.message : String(err),
            durationMs,
          });
          currentSuite.failed++;
          failed++;
        }
      }

      fn(test);
    }

    suite('7. Pattern Library & Rotations', (test) => {
      test('parsePattern converts ASCII art to normalized rectangular binary matrices', () => {
        const m = parsePattern(['.O', 'OOO']);
        assertMatrixEqual(m, [
          [0, 1, 0],
          [1, 1, 1],
        ]);
      });

      test('rotateMatrix rotates 90 degrees clockwise and returns to identity after 4 turns', () => {
        const glider = getPattern('glider').matrix;
        const rot1 = rotateMatrix(glider, 1);
        assertMatrixEqual(
          rot1,
          [
            [1, 0, 0],
            [1, 0, 1],
            [1, 1, 0],
          ],
          '90-degree clockwise glider'
        );
        assertMatrixEqual(rotateMatrix(glider, 4), glider, '4 turns = identity');
        assertMatrixEqual(rotateMatrix(glider, -1), rotateMatrix(glider, 3), '-1 turn = 3 turns');
      });

      test('Catalog exposes expected presets with accurate live-cell counts', () => {
        const all = listPatterns();
        assert(all.length >= 10, 'Catalog has at least 10 patterns');
        assertEqual(getPattern('glider').cells, 5, 'Glider cell count');
        assertEqual(getPattern('lwss').cells, 9, 'LWSS cell count');
        assertEqual(getPattern('pulsar').cells, 48, 'Pulsar cell count');
        assertEqual(getPattern('rPentomino').cells, 5, 'R-pentomino cell count');
        assertEqual(getPattern('acorn').cells, 7, 'Acorn cell count');
        assertEqual(getPattern('gosperGliderGun').cells, 36, 'Gosper Glider Gun cell count');
      });

      test('flipMatrixHorizontal, flipMatrixVertical, and trimMatrix transform matrices accurately', () => {
        const glider = getPattern('glider').matrix;
        assertMatrixEqual(flipMatrixHorizontal(glider), [
          [0, 1, 0],
          [1, 0, 0],
          [1, 1, 1],
        ]);
        assertMatrixEqual(flipMatrixVertical(glider), [
          [1, 1, 1],
          [0, 0, 1],
          [0, 1, 0],
        ]);
        assertMatrixEqual(
          trimMatrix([
            [0, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1, 0],
            [0, 0, 0, 0],
          ]),
          [
            [1, 0],
            [0, 1],
          ]
        );
        assertEqual(trimMatrix([[0, 0], [0, 0]]), null, 'all-zero matrix trims to null');
      });

      test('saveCustomPattern() and deleteCustomPattern() manage custom stamp lifecycle cleanly', () => {
        const saved = saveCustomPattern('__UnitTestStamp__', [
          [0, 0, 0],
          [0, 1, 0],
          [0, 1, 1],
        ]);
        try {
          assert(saved && saved.isCustom === true, 'saved pattern flagged as custom');
          assertEqual(saved.cells, 3, 'trimmed custom pattern has 3 live cells');
          assertEqual(saved.rows, 2, 'trimmed rows = 2');
          assertEqual(saved.cols, 2, 'trimmed cols = 2');
          assertEqual(getPattern(saved.id).name, '__UnitTestStamp__', 'retrievable via getPattern()');
          assert(listPatterns().some((p) => p.id === saved.id), 'present in listPatterns()');
        } finally {
          const removed = deleteCustomPattern(saved.id);
          assertEqual(removed, true, 'deleteCustomPattern returns true');
        }
        assert(!listPatterns().some((p) => p.id === saved.id), 'removed from listPatterns() after delete');
      });
    });

    suite('8. Canonical Pattern Dynamics (Pulsar, LWSS, Gosper Gun)', (test) => {
      test('Pulsar oscillates with exact period 3 and 48 cells', () => {
        const engine = new SimulationEngine({
          rows: 19,
          cols: 19,
          boundaryMode: BoundaryMode.BOUNDED,
        });
        engine.loadPattern('pulsar');
        const initial = engine.lattice.clone();
        assertEqual(engine.getState().population, 48, 'initial pulsar population');

        engine.step();
        assert(!engine.lattice.equals(initial), 'pulsar differs at t=1');
        engine.step();
        assert(!engine.lattice.equals(initial), 'pulsar differs at t=2');
        engine.step();
        assert(engine.lattice.equals(initial), 'pulsar returns to exact initial state at t=3');
        assertEqual(engine.getState().population, 48, 'pulsar population restored at t=3');
      });

      test('Lightweight Spaceship (LWSS) glides right by (0, +2) every 4 generations', () => {
        const engine = new SimulationEngine({
          rows: 12,
          cols: 20,
          boundaryMode: BoundaryMode.BOUNDED,
        });
        engine.loadPattern('lwss', { center: false, row: 4, col: 4 });

        const expected = new Lattice(12, 20, BoundaryMode.BOUNDED);
        expected.loadMatrix(getPattern('lwss').matrix, 4, 6);

        for (let t = 0; t < 4; t++) {
          engine.step();
        }
        assert(engine.lattice.equals(expected), 'LWSS shifted right by 2 columns at t=4');
      });

      test('Gosper Glider Gun emits a new 5-cell Glider every 30 generations', () => {
        const engine = new SimulationEngine({
          rows: 50,
          cols: 60,
          boundaryMode: BoundaryMode.BOUNDED,
        });
        engine.loadPattern('gosperGliderGun', { center: false, row: 2, col: 2 });
        assertEqual(engine.getState().population, 36, 't=0 gun population');

        for (let t = 0; t < 30; t++) engine.step();
        assertEqual(engine.getState().population, 41, 't=30 population = 36 gun + 1 glider (5)');

        for (let t = 0; t < 30; t++) engine.step();
        assertEqual(engine.getState().population, 46, 't=60 population = 36 gun + 2 gliders (10)');

        for (let t = 0; t < 30; t++) engine.step();
        assertEqual(engine.getState().population, 51, 't=90 population = 36 gun + 3 gliders (15)');
      });

      test('Gosper Glider Gun in ABSORBING mode reaches exact period-30 steady state with bounded population', () => {
        const engine = new SimulationEngine({
          rows: 40,
          cols: 55,
          boundaryMode: BoundaryMode.ABSORBING,
        });
        engine.loadPattern('gosperGliderGun', { center: false, row: 4, col: 4 });

        for (let t = 0; t < 300; t++) engine.step();
        const popAt300 = engine.getState().population;
        const snapshotAt300 = engine.lattice.clone();
        assert(popAt300 >= 41 && popAt300 <= 65, `steady-state population bounded (got ${popAt300})`);

        for (let t = 0; t < 30; t++) engine.step();
        assertEqual(engine.getState().population, popAt300, 'population unchanged one full period later');
        assert(
          engine.lattice.equals(snapshotAt300),
          'universe enters exact period-30 steady state with zero edge pileup'
        );
      });
    });

    suite('9. SimulationEngine Controller & Timing', (test) => {
      test('Fixed-timestep accumulator advances exact generations independent of frame size', () => {
        const engine = new SimulationEngine({ rows: 10, cols: 10, ticksPerSecond: 10 });
        // At 10 TPS, 1 generation = 100 ms
        assertEqual(engine.advanceByTime(40), 0, '40ms < 100ms -> 0 steps');
        assertEqual(engine.advanceByTime(40), 0, '80ms < 100ms -> 0 steps');
        assertEqual(engine.advanceByTime(25), 1, '105ms -> 1 step (5ms remainder)');
        assertEqual(engine.advanceByTime(95), 1, '100ms total -> 1 more step');
        assertEqual(engine.getState().generation, 2, 'total generations = 2');
      });

      test('Accumulator clamps large tab-switch deltas and respects maxStepsPerFrame', () => {
        const engine = new SimulationEngine({
          rows: 10,
          cols: 10,
          ticksPerSecond: 100, // 10ms per step
          maxDeltaMs: 250,
          maxStepsPerFrame: 5,
        });
        // Simulated 5-second browser tab pause should cap at maxStepsPerFrame (5)
        const steps = engine.advanceByTime(5000);
        assertEqual(steps, 5, 'capped to maxStepsPerFrame');
        assertEqual(engine.getState().generation, 5);
      });

      test('setSpeed clamps ticksPerSecond within [MIN_TPS, MAX_TPS]', () => {
        const engine = new SimulationEngine({ rows: 10, cols: 10 });
        assertEqual(engine.setSpeed(0), MIN_TPS, 'clamps below MIN_TPS');
        assertEqual(engine.setSpeed(999), MAX_TPS, 'clamps above MAX_TPS');
        assertEqual(engine.setSpeed(30), 30, 'accepts valid speed');
      });

      test('Seeded randomize() is reproducible and reset() restores exact t=0 snapshot', () => {
        const a = new SimulationEngine({ rows: 15, cols: 15 });
        const b = new SimulationEngine({ rows: 15, cols: 15 });

        a.randomize(0.35, 1337);
        b.randomize(0.35, 1337);
        assert(a.lattice.equals(b.lattice), 'identical seeds produce identical starting soups');
        assert(a.getState().population > 0, 'random soup has live cells');

        const startSnapshot = a.lattice.clone();
        for (let i = 0; i < 10; i++) a.step();
        assertEqual(a.getState().generation, 10);

        a.reset();
        assertEqual(a.getState().generation, 0, 'reset rewinds generation to 0');
        assertEqual(a.getState().running, false, 'reset pauses simulation');
        assert(a.lattice.equals(startSnapshot), 'reset restores exact t=0 cells');
      });

      test('stampMatrix with onlyAlive=true preserves nearby existing live cells', () => {
        const engine = new SimulationEngine({
          rows: 8,
          cols: 8,
          boundaryMode: BoundaryMode.BOUNDED,
        });
        engine.setCell(1, 1, ALIVE); // Top-left corner of glider's 3x3 box is DEAD (0)
        engine.stampMatrix(getPattern('glider').matrix, 1, 1, { onlyAlive: true });

        assertEqual(engine.lattice.getCell(1, 1), ALIVE, 'existing live cell preserved');
        assertEqual(engine.getState().population, 6, '5 glider cells + 1 preserved cell');
      });

      test('resize() preserves centered state and keeps reset snapshot synchronized', () => {
        const engine = new SimulationEngine({
          rows: 5,
          cols: 5,
          boundaryMode: BoundaryMode.BOUNDED,
        });
        engine.setCell(2, 2, ALIVE); // center cell of 5x5
        engine.resize(9, 9, { preserveState: true });

        assertEqual(engine.lattice.rows, 9);
        assertEqual(engine.lattice.cols, 9);
        assertEqual(engine.lattice.getCell(4, 4), ALIVE, 'center cell maps to new center (4, 4)');
        assertEqual(engine.getState().population, 1);

        // Ensure reset() works cleanly after resize without buffer length mismatch
        engine.step();
        engine.reset();
        assertEqual(engine.lattice.getCell(4, 4), ALIVE, 'reset restores resized snapshot');
      });

      test('subscribe() emits lifecycle events and supports clean unsubscription', () => {
        const engine = new SimulationEngine({ rows: 6, cols: 6 });
        const events = [];
        const unsub = engine.subscribe((type, state) => {
          events.push({ type, gen: state.generation, pop: state.population });
        });

        engine.setCell(2, 2, ALIVE);
        engine.step();
        engine.setSpeed(20);
        engine.setBoundaryMode(BoundaryMode.BOUNDED);
        unsub();
        engine.step(); // Should not be recorded after unsub()

        assertEqual(events.length, 4, 'received 4 events before unsubscribe');
        assertEqual(events[0].type, 'state');
        assertEqual(events[1].type, 'step');
        assertEqual(events[2].type, 'speed');
        assertEqual(events[3].type, 'boundary');
      });

      test('setCells() and clearRegion() batch edits into a single state event with exact population', () => {
        const engine = new SimulationEngine({ rows: 8, cols: 8, boundaryMode: BoundaryMode.BOUNDED });
        let stateEvents = 0;
        engine.subscribe((type) => {
          if (type === 'state') stateEvents++;
        });

        const changed = engine.setCells(
          [
            { row: 1, col: 1 },
            { row: 1, col: 2 },
            { row: 2, col: 1 },
            { row: 2, col: 2 },
            { row: 5, col: 5 },
          ],
          ALIVE
        );
        assertEqual(changed, 5, '5 cells painted');
        assertEqual(stateEvents, 1, 'batch paint emits 1 state event');
        assertEqual(engine.getState().population, 5);

        const cleared = engine.clearRegion(0, 0, 3, 3);
        assertEqual(cleared, 4, '4 live cells cleared inside region');
        assertEqual(stateEvents, 2, 'clearRegion emits 1 state event');
        assertEqual(engine.getState().population, 1, 'cell outside region preserved');
        assertEqual(engine.lattice.getCell(5, 5), ALIVE);
      });

      test('randomizeRegion() seeds only inside the target rectangle with deterministic seed', () => {
        const engine = new SimulationEngine({ rows: 10, cols: 10, boundaryMode: BoundaryMode.BOUNDED });
        engine.setCell(0, 0, ALIVE); // Outside region [4..7, 4..7]
        engine.randomizeRegion(4, 4, 7, 7, 0.5, 42);

        const region = engine.lattice.countRegion(4, 4, 7, 7);
        assert(region.alive > 0 && region.alive < 16, 'seeded region has mixed live/dead cells');
        assertEqual(engine.lattice.getCell(0, 0), ALIVE, 'outside live cell preserved');
        assertEqual(engine.getState().population, region.alive + 1, 'global population stays exact');
      });

      test('stepBack() restores exact previous generations and enforces maxHistory', () => {
        const engine = new SimulationEngine({
          rows: 10,
          cols: 10,
          boundaryMode: BoundaryMode.BOUNDED,
          maxHistory: 4,
        });
        engine.loadPattern('glider', { center: false, row: 1, col: 1 });
        assertEqual(engine.getState().canStepBack, false, 'empty history at t=0');
        assertEqual(engine.stepBack(), null, 'stepBack at t=0 returns null');

        const snapshots = [engine.lattice.clone()];
        for (let t = 1; t <= 5; t++) {
          engine.step();
          snapshots.push(engine.lattice.clone());
        }
        // maxHistory = 4 -> retained t=1, t=2, t=3, t=4
        assertEqual(engine.getState().historyLength, 4, 'history capped at maxHistory');
        assertEqual(engine.getState().generation, 5);

        for (let expectedGen = 4; expectedGen >= 1; expectedGen--) {
          const restored = engine.stepBack();
          assertEqual(restored.generation, expectedGen, `restored generation ${expectedGen}`);
          assert(engine.lattice.equals(snapshots[expectedGen]), `exact cell state restored at t=${expectedGen}`);
        }
        assertEqual(engine.getState().canStepBack, false, 'history exhausted after 4 stepBacks');
        assertEqual(engine.stepBack(), null);
      });

      test('stepBack() circular ring buffer wraps beyond maxHistory and restores exact ages and trails', () => {
        const engine = new SimulationEngine({
          rows: 10,
          cols: 10,
          boundaryMode: BoundaryMode.BOUNDED,
          maxHistory: 3,
        });
        // 2x2 Block (ages monotonically) + Horizontal Blinker (creates fading trails)
        engine.setCells(
          [
            { row: 1, col: 1 },
            { row: 1, col: 2 },
            { row: 2, col: 1 },
            { row: 2, col: 2 },
            { row: 6, col: 4 },
            { row: 6, col: 5 },
            { row: 6, col: 6 },
          ],
          ALIVE
        );

        const snaps = [engine.lattice.clone()];
        // Step 7 times (> 2x maxHistory) to wrap around the ring buffer twice
        for (let t = 1; t <= 7; t++) {
          engine.step();
          snaps.push(engine.lattice.clone());
        }

        assertEqual(engine.getState().historyLength, 3, 'ring buffer retains exact maxHistory=3');
        assertEqual(engine.getState().generation, 7);

        for (let expectedGen = 6; expectedGen >= 4; expectedGen--) {
          const restored = engine.stepBack();
          assertEqual(restored.generation, expectedGen, `restored generation ${expectedGen}`);
          assert(engine.lattice.equals(snaps[expectedGen]), `cells match at t=${expectedGen}`);
          for (let i = 0; i < engine.lattice.ages.length; i++) {
            assertEqual(engine.lattice.ages[i], snaps[expectedGen].ages[i], `age[${i}] restored at t=${expectedGen}`);
            assertEqual(engine.lattice.trails[i], snaps[expectedGen].trails[i], `trail[${i}] restored at t=${expectedGen}`);
          }
        }
        assertEqual(engine.stepBack(), null, 'ring buffer exhausted after 3 stepBacks');
      });

      test('clear() preserves t=0 reset snapshot so reset() recovers from accidental clear', () => {
        const engine = new SimulationEngine({ rows: 10, cols: 10, boundaryMode: BoundaryMode.BOUNDED });
        engine.loadPattern('glider', { center: false, row: 2, col: 2 });
        const initial = engine.lattice.clone();
        assertEqual(engine.getState().population, 5, 'initial glider population');

        // Accidental clear at t=0
        engine.clear();
        assertEqual(engine.getState().population, 0, 'cleared board has 0 live cells');
        assertEqual(engine.getState().generation, 0);

        engine.reset();
        assertEqual(engine.getState().population, 5, 'reset recovers t=0 glider after clear at t=0');
        assert(engine.lattice.equals(initial), 'exact t=0 cells restored');

        // Accidental clear after advancing 5 steps
        for (let t = 0; t < 5; t++) engine.step();
        engine.clear();
        assertEqual(engine.getState().population, 0, 'cleared after stepping');
        engine.reset();
        assertEqual(engine.getState().population, 5, 'reset recovers t=0 glider after clear at t=5');
        assert(engine.lattice.equals(initial), 'exact t=0 cells restored after stepping + clear');
      });

      test('invertRegion() and transformRegion() mutate selection atomically, preserving ages and clearing trails', () => {
        const engine = new SimulationEngine({ rows: 6, cols: 6, boundaryMode: BoundaryMode.BOUNDED });
        // Place an isolated 2x2 Block at (1..2, 1..2) and step 5 times so its ages become 6
        engine.setCells(
          [
            { row: 1, col: 1 },
            { row: 1, col: 2 },
            { row: 2, col: 1 },
            { row: 2, col: 2 },
          ],
          ALIVE
        );
        for (let t = 0; t < 5; t++) engine.step();
        assertEqual(engine.lattice.ages[engine.lattice.index(1, 1)], 6, 'block aged to 6');

        // Add an outside guard cell at (5, 5), a stale trail at (1, 3), and a fresh age-1 cell at (2, 3)
        engine.setCell(5, 5, ALIVE);
        engine.lattice.trails[engine.lattice.index(1, 3)] = 200;
        engine.setCell(2, 3, ALIVE);

        // Horizontal flip inside [1..2, 1..3]: cols [1,2,3] -> [3,2,1]
        const before = engine.lattice.extractRegion(1, 1, 2, 3);
        engine.transformRegion(1, 1, 2, 3, flipMatrixHorizontal);
        assertMatrixEqual(
          engine.lattice.extractRegion(1, 1, 2, 3),
          flipMatrixHorizontal(before),
          'region mirrored horizontally in place'
        );
        assertEqual(engine.lattice.ages[engine.lattice.index(1, 3)], 6, 'mirrored block cell keeps age 6');
        assertEqual(engine.lattice.ages[engine.lattice.index(2, 1)], 1, 'mirrored newborn cell keeps age 1');
        assertEqual(engine.lattice.trails[engine.lattice.index(1, 3)], 0, 'stale trail inside region cleared');
        assertEqual(engine.lattice.trails[engine.lattice.index(1, 1)], 0, 'trail inside region zeroed');
        assertEqual(engine.lattice.getCell(5, 5), ALIVE, 'outside cell untouched by transformRegion');

        // Invert 2x3 region (6 cells: 5 alive -> 1 alive, plus outside guard cell = 2 total)
        engine.invertRegion(1, 1, 2, 3);
        assertEqual(engine.lattice.getCell(5, 5), ALIVE, 'outside cell untouched by invertRegion');
        assertEqual(engine.lattice.countRegion(1, 1, 2, 3).alive, 1, 'inverted region has 1 live cell');
        assertEqual(engine.getState().population, 2, 'global population synced');
      });

      test('expandBrushCells() handles 1x1, 3x3, 5x5, Spray, deduplication, and 2-way/4-way mirror symmetry', () => {
        // 3x3 interior = 9 cells; 3x3 at top-left corner (0,0) clamps to 2x2 = 4 cells
        assertEqual(expandBrushCells([{ row: 5, col: 5 }], 12, 12, { brushSize: '3' }).length, 9, '3x3 interior = 9');
        assertEqual(expandBrushCells([{ row: 0, col: 0 }], 12, 12, { brushSize: '3' }).length, 4, '3x3 corner = 4');
        assertEqual(expandBrushCells([{ row: 5, col: 5 }], 12, 12, { brushSize: '5' }).length, 25, '5x5 interior = 25');

        // Adjacent 3x3 anchors deduplicate overlapping 6 cells (9 + 9 - 6 = 12)
        const overlap = expandBrushCells([{ row: 5, col: 5 }, { row: 5, col: 6 }], 12, 12, { brushSize: '3' });
        assertEqual(overlap.length, 12, 'overlapping 3x3 stroke deduplicates to 12 unique cells');

        // 4-Way mirror symmetry on a 10x12 lattice for anchor (1, 2) -> (1,2), (1,9), (8,2), (8,9)
        const quad = expandBrushCells([{ row: 1, col: 2 }], 10, 12, {
          brushSize: '1',
          symmetryMode: SymmetryMode.QUAD,
        });
        assertEqual(quad.length, 4, '4-way mirror emits 4 distinct corners');
        const quadKeys = new Set(quad.map((p) => `${p.row},${p.col}`));
        assert(quadKeys.has('1,2') && quadKeys.has('1,9') && quadKeys.has('8,2') && quadKeys.has('8,9'), 'exact 4-way reflection');

        // Spray + 4-Way symmetry produces exact 4-way mirror symmetry with guaranteeOne
        const sprayPts = expandBrushCells([{ row: 4, col: 4 }], 20, 20, {
          brushSize: 'spray',
          symmetryMode: SymmetryMode.QUAD,
          rng: createSeededRandom(42),
          guaranteeOne: true,
        });
        assert(sprayPts.length >= 4, '4-way spray guarantees mirrored points');
        const spraySet = new Set(sprayPts.map((p) => `${p.row},${p.col}`));
        for (const p of sprayPts) {
          assert(spraySet.has(`${p.row},${19 - p.col}`), 'spray H mirror exact');
          assert(spraySet.has(`${19 - p.row},${p.col}`), 'spray V mirror exact');
          assert(spraySet.has(`${19 - p.row},${19 - p.col}`), 'spray diagonal mirror exact');
        }
      });

      test('Album B3/S23 Logic Gates (NOT, AND, NOR, OR) satisfy truth tables and cache independent clones', () => {
        if (!AlbumMod || typeof AlbumMod.buildLogicGateLattice !== 'function') {
          return;
        }
        const checkOutput = (lattice, r1, c1, r2, c2) => {
          let maxAlive = 0;
          for (let t = 0; t < 40; t++) {
            lattice.step();
            const count = lattice.countRegion(r1, c1, r2, c2).alive;
            if (count > maxAlive) maxAlive = count;
          }
          return maxAlive >= 5 ? 1 : 0;
        };

        // Verify cached clones are completely independent
        const notA = AlbumMod.buildLogicGateLattice('gateNot', false, false);
        const notB = AlbumMod.buildLogicGateLattice('gateNot', false, false);
        assert(notA !== notB, 'cached gate returns distinct Lattice instances');
        const genBefore = notB.generation;
        notA.step();
        assertEqual(notB.generation, genBefore, 'stepping first clone does not mutate cached copy');

        // NOT Gate: Output SW lane around r=42..62, c=10..34
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateNot', false, false), 42, 10, 62, 34), 1, 'NOT(0)=1');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateNot', true, false), 42, 10, 62, 34), 0, 'NOT(1)=0');

        // AND Gate: Output SE lane around r=52..78, c=68..98
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateAnd', false, false), 52, 68, 78, 98), 0, 'AND(0,0)=0');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateAnd', false, true), 52, 68, 78, 98), 0, 'AND(0,1)=0');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateAnd', true, false), 52, 68, 78, 98), 0, 'AND(1,0)=0');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateAnd', true, true), 52, 68, 78, 98), 1, 'AND(1,1)=1');

        // NOR Gate: Output SW lane around r=52..78, c=28..58
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateNor', false, false), 52, 28, 78, 58), 1, 'NOR(0,0)=1');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateNor', false, true), 52, 28, 78, 58), 0, 'NOR(0,1)=0');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateNor', true, false), 52, 28, 78, 58), 0, 'NOR(1,0)=0');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateNor', true, true), 52, 28, 78, 58), 0, 'NOR(1,1)=0');

        // OR Gate: Output SE lane around r=66..92, c=56..86
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateOr', false, false), 66, 56, 92, 86), 0, 'OR(0,0)=0');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateOr', false, true), 66, 56, 92, 86), 1, 'OR(0,1)=1');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateOr', true, false), 66, 56, 92, 86), 1, 'OR(1,0)=1');
        assertEqual(checkOutput(AlbumMod.buildLogicGateLattice('gateOr', true, true), 66, 56, 92, 86), 1, 'OR(1,1)=1');
      });
    });

    suite('10. 2D & 3D Renderer Geometry & Rendering', (test) => {
      function createMockCanvas(width, height) {
        let fillRectCalls = 0;
        const ctx = {
          fillStyle: '',
          strokeStyle: '',
          globalAlpha: 1,
          lineWidth: 1,
          font: '',
          textAlign: 'left',
          textBaseline: 'alphabetic',
          setTransform() {},
          fillRect() {
            fillRectCalls++;
          },
          strokeRect() {},
          beginPath() {},
          moveTo() {},
          lineTo() {},
          arc() {},
          closePath() {},
          fill() {},
          stroke() {},
          save() {},
          restore() {},
          setLineDash() {},
          fillText() {},
          measureText(str) {
            return { width: String(str).length * 7 };
          },
          getFillRectCalls() {
            return fillRectCalls;
          },
          resetCalls() {
            fillRectCalls = 0;
          },
        };
        return {
          width,
          height,
          clientWidth: width,
          clientHeight: height,
          getBoundingClientRect() {
            return { width, height, left: 0, top: 0 };
          },
          getContext() {
            return ctx;
          },
          _ctx: ctx,
        };
      }

      test('CanvasRenderer cellToScreen <-> screenToCell round-trips and computes exact visible bounds', () => {
        const lattice = new Lattice(20, 30, BoundaryMode.BOUNDED);
        const canvas = createMockCanvas(400, 300);
        const renderer = new CanvasRenderer(canvas, lattice, {
          viewportLocked: false,
          initialCellSize: 20,
        });

        // Round-trip coordinate math for interior cells
        for (const [r, c] of [[0, 0], [5, 12], [19, 29]]) {
          const box = renderer.cellToScreen(r, c);
          const hit = renderer.screenToCell(box.x + box.size * 0.5, box.y + box.size * 0.5);
          assertEqual(hit.row, r, `round-trip row (${r},${c})`);
          assertEqual(hit.col, c, `round-trip col (${r},${c})`);
          assertEqual(hit.inBounds, true, `inBounds (${r},${c})`);
        }

        // Exact frustum bounds when offset at (0, 0) with 20px cells on 400x300 canvas
        renderer.offsetX = 0;
        renderer.offsetY = 0;
        const bounds = renderer.getVisibleCellBounds();
        assertEqual(bounds.startRow, 0);
        assertEqual(bounds.endRow, 15, '300/20 = 15 inclusive');
        assertEqual(bounds.startCol, 0);
        assertEqual(bounds.endCol, 20, '400/20 = 20 inclusive');
      });

      test('CanvasRenderer zoomAt() keeps world pivot invariant and { render: false } suppresses draws', () => {
        const lattice = new Lattice(40, 40, BoundaryMode.ABSORBING);
        lattice.setCell(10, 10, ALIVE);
        lattice.step();
        const canvas = createMockCanvas(400, 300);
        const renderer = new CanvasRenderer(canvas, lattice, {
          viewportLocked: false,
          initialCellSize: 10,
        });

        const pivotX = 140;
        const pivotY = 95;
        const worldXBefore = (pivotX - renderer.offsetX) / renderer.cellSize;
        const worldYBefore = (pivotY - renderer.offsetY) / renderer.cellSize;

        renderer.zoomAt(2.0, pivotX, pivotY);
        const worldXAfter = (pivotX - renderer.offsetX) / renderer.cellSize;
        const worldYAfter = (pivotY - renderer.offsetY) / renderer.cellSize;
        assert(Math.abs(worldXAfter - worldXBefore) < 1e-6, 'zoomAt preserves X pivot world coord');
        assert(Math.abs(worldYAfter - worldYBefore) < 1e-6, 'zoomAt preserves Y pivot world coord');

        // Verify { render: false } avoids unnecessary draws
        canvas._ctx.resetCalls();
        renderer.setTheme('cyan', { render: false });
        renderer.setColorMode('light', { render: false });
        renderer.setShowTrails(true, { render: false });
        renderer.setColorByAge(true, { render: false });
        renderer.setSelection({ startRow: 1, endRow: 5, startCol: 1, endCol: 5 }, { render: false });
        assertEqual(canvas._ctx.getFillRectCalls(), 0, 'batched { render: false } triggers 0 draws');

        renderer.render();
        assert(canvas._ctx.getFillRectCalls() >= 2, 'single explicit render draws canvas and plane');

        // Verify brush footprint & symmetry axis guides render cleanly in square and spray modes
        renderer.setBrushConfig({ brushSize: '3', symmetryMode: SymmetryMode.QUAD, showBrushOverlay: true }, { render: false });
        renderer.setHoverCell({ row: 5, col: 6 }, { render: false });
        renderer.render();
        renderer.setBrushConfig({ brushSize: 'spray' }, { render: false });
        renderer.render();
      });

      test('Graph3DRenderer renders cleanly across Age/Wave modes, Heatmap, Trails, and Selection', () => {
        const lattice = new Lattice(12, 14, BoundaryMode.ABSORBING);
        lattice.loadMatrix(getPattern('glider').matrix, 3, 3);
        lattice.step();
        const canvas = createMockCanvas(600, 420);
        const r3d = new Graph3DRenderer(canvas, lattice, {
          theme: 'emerald',
          colorMode: 'dark',
          showGrid: true,
          showTrails: true,
          colorByAge: true,
          heightMode: 'age',
        });
        r3d.resizeCanvas();
        r3d.fitToView();
        r3d.setSelection({ startRow: 2, endRow: 6, startCol: 2, endCol: 7 });
        r3d.render();
        assert(canvas._ctx.getFillRectCalls() >= 1, '3D age mode rendered');

        r3d.setHeightMode('wave');
        r3d.setColorMode('light');
        r3d.setTheme('amber');
        r3d.orbitBy(0.5, 0.15);
        r3d.setColorByAge(false);
        r3d.render();
        const cam = r3d.getCameraState();
        assert(cam.cellSize >= 3 && cam.pitchDeg >= 10 && cam.pitchDeg <= 80, '3D camera metrics valid');
      });
    });

    return {
      passed,
      failed,
      total: passed + failed,
      suites,
    };
  }

  if (isNode) {
    module.exports = { runEngineTests };
    if (require.main === module) {
      const results = runEngineTests();
      for (const s of results.suites) {
        console.log(`\n${s.name}`);
        for (const t of s.tests) {
          const mark = t.passed ? 'PASS' : 'FAIL';
          console.log(`  [${mark}] ${t.title} (${t.durationMs.toFixed(2)}ms)`);
          if (!t.passed) console.error(`         ${t.error}`);
        }
      }
      console.log(`\nSummary: ${results.passed}/${results.total} passed, ${results.failed} failed.`);
      process.exit(results.failed === 0 ? 0 : 1);
    }
  } else {
    global.GameOfLifeTests = Object.assign(global.GameOfLifeTests || {}, {
      runEngineTests,
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
