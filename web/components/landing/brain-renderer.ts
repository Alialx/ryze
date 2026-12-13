import { BRAIN_COLS, BRAIN_MASK, BRAIN_ROWS } from "@/components/landing/brain-mask";

/** Cell height divided by cell width. */
const CELL_RATIO = 1.3;
export const BRAIN_ASPECT = BRAIN_COLS / (BRAIN_ROWS * CELL_RATIO);

const GLYPHS = ".:-=+*#%@";
// Glyphs for each shade, sparse to dense. Shade 0 is empty.
const SHADE_GLYPHS = ["", ".:-", "-=+", "+*=", "*#%", "#%@"];

const FRAME_MS = 1000 / 30;
const TRAVEL_MS = 1150;
const STAGGER_MS = 850;
const ASSEMBLE_MS = TRAVEL_MS + STAGGER_MS;
const WAVE_MS = 1700;
const WAVE_GAP_MS = 3200;
const WAVE_WIDTH = 0.13;

type Kind = "ink" | "black" | "white";

interface Cell {
  col: number;
  row: number;
  shade: number;
  kind: Kind;
  glyph: string;
  // Where the cell starts, as fractions of the canvas
  startX: number;
  startY: number;
  delay: number;
  landed: boolean;
  blinkUntil: number;
}

interface Palette {
  ink: string[];
  tile: string[];
  black: string;
  white: string;
  hairline: string;
  fire: string;
}

function pick(text: string): string {
  return text[Math.floor(Math.random() * text.length)];
}

/** A fixed pseudo-random number per cell, so the same cells are black or white every time. */
function cellNoise(col: number, row: number): number {
  const value = Math.sin(col * 127.1 + row * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function cellKind(col: number, row: number): Kind {
  const noise = cellNoise(col, row);
  if (noise < 0.022) return "black";
  if (noise > 0.97) return "white";
  return "ink";
}

function createCells(): Cell[] {
  return BRAIN_MASK.flatMap((line, row) =>
    Array.from(line, Number).flatMap((shade, col) =>
      shade === 0
        ? []
        : {
            col,
            row,
            shade,
            kind: cellKind(col, row),
            glyph: pick(SHADE_GLYPHS[shade]),
            startX: Math.random(),
            startY: Math.random(),
            // Mostly random, slightly later toward the stem
            delay: (Math.random() * 0.75 + (row / BRAIN_ROWS) * 0.25) * STAGGER_MS,
            landed: false,
            blinkUntil: 0,
          },
    ),
  );
}

function readPalette(canvas: HTMLCanvasElement): Palette {
  const styles = getComputedStyle(canvas);
  const token = (name: string) => styles.getPropertyValue(name).trim();
  const light = token("--brain-light");
  const tint = token("--purple-tint");
  const soft = token("--purple-soft");
  const purple = token("--purple");
  const strong = token("--purple-strong");
  return {
    ink: ["", soft, soft, purple, strong, light],
    tile: ["", tint, light, light, soft, strong],
    black: token("--text"),
    white: token("--card"),
    hairline: light,
    fire: purple,
  };
}

/** Draws and animates the brain on a canvas. Returns a function that stops it. */
export function startBrain(canvas: HTMLCanvasElement): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const ctx = context;

  const palette = readPalette(canvas);
  const fontFamily = getComputedStyle(canvas).fontFamily;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cells = createCells();

  let cellWidth = 0;
  let cellHeight = 0;
  let clock = 0; // only advances while running, so pausing never skips ahead
  let lastFrame = 0;
  let frame = 0;
  let onScreen = false;
  let ready = false;
  let stopped = false;

  function draw() {
    const width = cellWidth * BRAIN_COLS;
    const height = cellHeight * BRAIN_ROWS;
    const still = reducedMotion.matches;
    const idle = clock - ASSEMBLE_MS;
    const wave = idle > 0 ? ((idle % (WAVE_MS + WAVE_GAP_MS)) / WAVE_MS) * 1.4 - 0.2 : -1;

    ctx.clearRect(0, 0, width, height);
    for (const cell of cells) {
      const progress = still ? 1 : Math.min(1, Math.max(0, (clock - cell.delay) / TRAVEL_MS));
      const eased = 1 - (1 - progress) ** 3;
      const x = (cell.col * eased + cell.startX * (BRAIN_COLS - 1) * (1 - eased)) * cellWidth;
      const y = (cell.row * eased + cell.startY * (BRAIN_ROWS - 1) * (1 - eased)) * cellHeight;

      // The wave sweeps from the forehead to the back, slightly slanted.
      const position = (cell.col / BRAIN_COLS) * 0.85 + (cell.row / BRAIN_ROWS) * 0.15;
      const glow = still || idle <= 0 ? 0 : Math.exp(-(((position - wave) / WAVE_WIDTH) ** 2));

      // Black and white cells swap to plain ink while they blink.
      const kind = !still && clock < cell.blinkUntil ? "ink" : cell.kind;
      let tile = palette.tile[cell.shade];
      let ink = palette.ink[cell.shade];
      if (kind === "black") {
        tile = palette.black;
        ink = palette.white;
      } else if (kind === "white") {
        tile = palette.white;
        ink = palette.hairline;
      }

      // Tiles fade in as characters land, so the scattered state is characters only.
      const settled = eased ** 6;
      if (settled > 0.02) {
        ctx.globalAlpha = settled;
        ctx.fillStyle = tile;
        ctx.fillRect(x, y, cellWidth - 0.5, cellHeight - 0.5);
      }
      if (glow > 0.04 && kind === "ink") {
        ctx.globalAlpha = glow * 0.85;
        ctx.fillStyle = palette.fire;
        ctx.fillRect(x, y, cellWidth - 0.5, cellHeight - 0.5);
      }

      ctx.globalAlpha = 0.35 + 0.65 * eased;
      if (glow > 0.45 && kind === "ink") {
        ctx.fillStyle = palette.white;
      } else {
        // In flight, dark-tile cells use purple so they stay visible on the page colour.
        ctx.fillStyle = settled < 0.5 && cell.shade === 5 ? palette.fire : ink;
      }
      ctx.fillText(cell.glyph, x + cellWidth / 2, y + cellHeight / 2);
    }
    ctx.globalAlpha = 1;
  }

  function update() {
    for (const cell of cells) {
      if (clock < cell.delay + TRAVEL_MS) {
        // Still travelling: flicker through any glyph.
        if (Math.random() < 0.35) cell.glyph = pick(GLYPHS);
      } else if (!cell.landed || Math.random() < 0.008) {
        cell.landed = true;
        cell.glyph = pick(SHADE_GLYPHS[cell.shade]);
      }
      if (clock > ASSEMBLE_MS && cell.kind !== "ink" && clock > cell.blinkUntil && Math.random() < 0.0025) {
        cell.blinkUntil = clock + 180 + Math.random() * 320;
      }
    }
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const elapsed = now - lastFrame;
    // A little slack, so 60 Hz screens land on every second frame.
    if (elapsed < FRAME_MS - 3) return;
    lastFrame = now;
    clock += Math.min(elapsed, 100);
    update();
    draw();
  }

  /** Runs the loop only when it can be seen and motion is welcome. */
  function sync() {
    cancelAnimationFrame(frame);
    if (stopped || !ready) return;
    if (reducedMotion.matches) {
      for (const cell of cells) cell.glyph = SHADE_GLYPHS[cell.shade][1];
      draw();
    } else if (onScreen && !document.hidden) {
      lastFrame = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    cellWidth = width / BRAIN_COLS;
    cellHeight = height / BRAIN_ROWS;
    // Changing the canvas size resets its state.
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.font = `700 ${cellHeight * 0.92}px ${fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (ready) draw();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  });
  visibilityObserver.observe(canvas);
  document.addEventListener("visibilitychange", sync);
  reducedMotion.addEventListener("change", sync);

  // Wait for JetBrains Mono, but never hold the animation back for long.
  const fontLoaded = document.fonts.load(`700 16px ${fontFamily}`).catch(() => []);
  const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
  void Promise.race([fontLoaded, timeout]).then(() => {
    if (stopped) return;
    ready = true;
    resize();
    sync();
  });

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    document.removeEventListener("visibilitychange", sync);
    reducedMotion.removeEventListener("change", sync);
  };
}
