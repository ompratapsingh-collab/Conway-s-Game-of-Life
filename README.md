# Conway's Game of Life — Interactive Simulator

A zero-dependency, browser-based **Conway's Game of Life (`B3/S23`)** simulator built with vanilla JavaScript and HTML5 Canvas. Runs directly by opening `index.html` or hosting as a static site—no build step or external packages required.

## Features

- **Core `B3/S23` Engine**
  - Double-buffered `Uint8Array` lattice with fixed-timestep accumulator (`1–60` gen/s).
  - Three edge topologies: **Vanish** (`absorbing` perimeter sink), **Wall** (`bounded`), and **Wrap** (`toroidal`).
  - **Step +1** and **Step -1** (circular ring-buffer history), **Reset** to `t = 0`, and **Clear** with reset recovery.
- **Drawing, Brush & Symmetry Tools**
  - Smart draw/erase brush with **Bresenham** gap-free strokes.
  - Brush sizes (`1×1`, `3×3`, `5×5`, **Spray**) and live **Mirror Symmetry** (`Off`, `Horizontal ↔`, `Vertical ↕`, `4-Way` kaleidoscope) with dashed axis guides and mirrored hover previews.
  - **Pattern Stamps** with ghost preview, 90° rotation, horizontal/vertical flip, and persistent custom stamps (`localStorage`).
- **Excel-Style Area Selection**
  - Select regions with `Shift+Drag` or `Shift+Arrow` keys for live `Total / Alive / Dead` counts.
  - **Copy (`Ctrl+C`)**, **Cut (`Ctrl+X`)**, **Paste (`Ctrl+V`)**, **Flip**, **Invert**, **Seed Area**, **Clear Area**, and **Save** as a reusable custom stamp.
- **2D Grid & Interactive 3D Graph**
  - Crisp HiDPI 2D canvas with frustum culling, cursor-anchored zoom, and non-interfering pan (`WASD`, Right-drag, Alt-drag, or D-pad).
  - Interactive **3D Graph** (`X = Cols`, `Z = Rows`, `Y = Age` or `Wave`) with free orbit/tilt, auto-orbit, **Age Heatmap**, and **Fade Trails**.
  - **Dark / Light** mode switch + 4 color themes (`Emerald`, `Cyan`, `Amber`, `Mono`).
- **Pattern & Logic Gate Album**
  - Click the top-left **Conway's Game of Life** title to open the info modal and launch the **Album** featuring classic patterns plus mathematically verified `B3/S23` **OR, AND, NOT, NOR** logic gates and **Eater 1** with interactive `Input A` / `Input B` toggles and live truth tables.

## Getting Started

1. Clone or download this repository.
2. Open `index.html` in any modern web browser.

## Running Verification Tests

Open `tests/verify.html` in your browser to run all **52 unit tests across 10 suites** covering `B3/S23` rules, boundary topologies, canonical patterns, ring-buffer history, brush/symmetry geometry, verified Album logic gate truth tables, and 2D/3D renderers.

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Play / Pause | `Space` |
| Step +1 / Step -1 | `→` / `←` (or `.` / `,`) |
| Draw / Select / Stamp | `1` / `2` / `3` |
| Brush Size / Mirror Symmetry | `[` `]` / `M` |
| Area Select | `Shift+Drag` or `Shift+Arrows` |
| Copy / Cut / Paste Selection | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| Flip H / Flip V / Invert | `X` / `Y` / `I` |
| Rotate Stamp 90° | `R` |
| 2D ↔ 3D Graph / Age Heatmap | `V` / `H` |
| Toggle Trail / Grid | `T` / `G` |
| Pan | `WASD` / `Right-Drag` / `Alt+Drag` |
| Zoom In / Out / Fit | `+` / `-` / `0` |
| Clear / Random Soup / Dismiss | `C` / `N` / `Esc` |

## Project Structure

```text
├── index.html             # Application layout, modals, and Album markup
├── styles.css             # Dark/Light themes and responsive UI styles
├── src/
│   ├── automaton.js       # Pure B3/S23 lattice math & absorbing perimeter sink
│   ├── patterns.js        # Built-in ASCII pattern catalog, transforms & custom stamps
│   ├── engine.js          # Fixed-timestep loop, Step -1 ring buffer & brush expansion
│   ├── renderer.js        # 2D HiDPI canvas renderer, LUTs & brush/symmetry overlays
│   ├── renderer3d.js      # Orthographic 3D graph renderer with height/shade LUTs
│   ├── album.js           # Brand showcase modal & 70/30 Pattern / Logic Gate Album
│   └── app.js             # UI state orchestration, pointer/keyboard gestures
└── tests/
    ├── verify.html        # Browser test runner
    ├── automaton.test.js  # Automaton & math unit tests
    └── engine.test.js     # Engine, brush, logic-gate & renderer unit tests
```

## Creator

**Om Pratap**

## Declaration

**This project was designed, directed and tested by Om Pratap with the assistance of AI coding tools for code implementation and optimization.**
