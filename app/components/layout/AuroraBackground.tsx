import { useEffect } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

/**
 * Slow-drifting aurora blobs, a faint dot grid, film grain, twinkling stars,
 * drifting sparkles, drifting light specks, two breathing light beams and
 * a soft glow that trails the cursor. Shared by every page; sits on top of
 * the page background bg-main-gloup.webp (pre-rendered from bg-main-gloup.svg:
 * as an SVG its 170px blurs were re-run tile by tile while scrolling in Safari).
 * Render it as the first child of a `relative overflow-hidden` container
 * and put the page content in a `relative` sibling after it.
 *
 * Performance (Safari especially): nothing here uses filter: blur or a blend
 * mode, and everything that moves only animates transform or opacity, on its
 * own layer (will-change), so the GPU moves already-drawn layers instead of
 * the page being repainted. Without will-change, motion's JS-driven x/y made
 * the browser redraw the whole page-sized background on every frame. The
 * soft glows are radial gradients sized to look like the old blurred circles.
 */

/** A soft round glow: a radial gradient that fades out like a heavily blurred circle. */
const glowOf = (rgb: string, alpha: number) =>
  `radial-gradient(closest-side, rgba(${rgb},${alpha}) 0%, rgba(${rgb},${alpha * 0.85}) 25%, rgba(${rgb},${alpha * 0.45}) 50%, rgba(${rgb},${alpha * 0.12}) 75%, transparent 100%)`;

/* Fixed positions so server and client render the same stars. */
const STARS = [
  { x: 6, y: 12, s: 2, d: 0 },
  { x: 14, y: 68, s: 1.5, d: 1.1 },
  { x: 22, y: 30, s: 1, d: 2.3 },
  { x: 31, y: 84, s: 2, d: 0.6 },
  { x: 43, y: 8, s: 1.5, d: 1.8 },
  { x: 52, y: 92, s: 1, d: 2.9 },
  { x: 61, y: 18, s: 2, d: 0.3 },
  { x: 69, y: 56, s: 1, d: 1.5 },
  { x: 77, y: 6, s: 1.5, d: 2.6 },
  { x: 84, y: 74, s: 2, d: 0.9 },
  { x: 91, y: 38, s: 1, d: 2.1 },
  { x: 96, y: 88, s: 1.5, d: 1.3 },
];

// Small seeded random generator: the same "random" layout on the server and
// in the browser, so hydration matches and the layout is stable across visits.
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (rand: () => number, min: number, max: number) => min + rand() * (max - min);

type Sparkle = { x: number; y: number; size: number; dur: number; delay: number; peak: number; rot: number; tint: string };
type Mote = { x: number; y: number; size: number; dur: number; delay: number; peak: number; drift: number };

// Mostly white, with a few in the brand's colors (soft violet, pink, orange).
const SPARKLE_TINTS = ["#ffffff", "#ffffff", "#ffffff", "#ddd6fe", "#fbcfe8", "#fed7aa"];

/* Little four-point sparkles (the logo's shape) that drift down, spin and
   twinkle. Clustered on the left side and top right, plus a few more along
   both side margins so they never cross cards or text. */
const SPARKLES: Sparkle[] = (() => {
  const rand = seeded(42);
  const make = (n: number, [x0, x1]: number[], [y0, y1]: number[]) =>
    Array.from({ length: n }, () => {
      const dur = between(rand, 6, 11);
      return {
        x: between(rand, x0, x1),
        y: between(rand, y0, y1),
        size: between(rand, 6, 14),
        dur,
        delay: -between(rand, 0, dur), // negative: already mid-flight on load
        peak: between(rand, 0.45, 0.9),
        rot: between(rand, 0, 90),
        tint: SPARKLE_TINTS[Math.floor(rand() * SPARKLE_TINTS.length)],
      };
    });
  // the rest stay in the side margins so they never cut across cards or text
  return [
    ...make(8, [2, 12], [44, 68]),
    ...make(7, [87, 98], [1, 18]),
    ...make(3, [0, 10], [12, 95]),
    ...make(3, [90, 100], [25, 95]),
  ];
})();

/* Tiny specks of light that drift upward and fade. */
const MOTES: Mote[] = (() => {
  const rand = seeded(7);
  return Array.from({ length: 26 }, () => {
    const dur = between(rand, 10, 18);
    return {
      x: between(rand, 0, 100),
      y: between(rand, 5, 100),
      size: between(rand, 1, 2.6),
      dur,
      delay: -between(rand, 0, dur),
      peak: between(rand, 0.3, 0.8),
      drift: between(rand, -24, 24),
    };
  });
})();

// A soft light beam: bright at the top, fading out down and to the sides
// (what a blurred gradient bar used to draw, without the blur).
// The ellipse fits inside its box, so it fades out on every side (no hard edge).
const BEAM = "radial-gradient(ellipse 45% 48% at 50% 48%, rgba(255,255,255,0.5), rgba(255,255,255,0.18) 45%, transparent 100%)";

// Static SVG noise, tiled. Adds texture so the gradients don't look flat/banded.
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export default function AuroraBackground() {
  const reduced = useReducedMotion();

  // cursor glow (page coordinates, so it works on long scrolling pages)
  const mx = useMotionValue(-1000);
  const my = useMotionValue(-1000);
  const sx = useSpring(mx, { stiffness: 60, damping: 20 });
  const sy = useSpring(my, { stiffness: 60, damping: 20 });
  // the glow is a fixed-size circle moved with transform (no repaint per move)
  const gx = useTransform(sx, (v) => v - 520);
  const gy = useTransform(sy, (v) => v - 520);

  useEffect(() => {
    if (reduced) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mx.set(e.pageX);
      my.set(e.pageY);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [reduced, mx, my]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* the three aurora glows (same centers and reach as the old blurred circles) */}
      {/* drift is a CSS animation (app.css), so it runs off the main thread */}
      <div
        className="aurora-blob absolute -left-[440px] -top-[440px] h-[1120px] w-[1120px]"
        style={{ backgroundImage: glowOf("124,58,237", 0.3), "--dx": "80px", "--dy": "50px", "--dur": "18s" } as React.CSSProperties}
      />
      <div
        className="aurora-blob absolute -right-[408px] top-[calc(25%-280px)] h-[1080px] w-[1080px]"
        style={{ backgroundImage: glowOf("236,72,153", 0.25), "--dx": "-70px", "--dy": "60px", "--dur": "22s" } as React.CSSProperties}
      />
      <div
        className="aurora-blob absolute -bottom-[492px] left-[calc(33.333%-300px)] h-[1120px] w-[1120px]"
        style={{ backgroundImage: glowOf("249,115,22", 0.2), "--dx": "60px", "--dy": "-50px", "--dur": "20s" } as React.CSSProperties}
      />

      {/* two soft diagonal light beams, slowly breathing */}
      <div
        className="aurora-beam absolute left-[74%] top-[12%] h-[34%] w-[20%] origin-top rotate-[30deg]"
        style={{ backgroundImage: BEAM, "--lo": 0.05, "--hi": 0.14, "--dur": "9s", "--delay": "0s" } as React.CSSProperties}
      />
      <div
        className="aurora-beam absolute left-[11%] -top-[3%] h-[37%] w-[20%] origin-top rotate-[30deg]"
        style={{ backgroundImage: BEAM, "--lo": 0.04, "--hi": 0.12, "--dur": "12s", "--delay": "2s" } as React.CSSProperties}
      />

      {/* drifting sparkles + specks of light (animated in app.css) */}
      {SPARKLES.map((s, i) => (
        <span
          key={`s${i}`}
          className="bg-sparkle"
          style={
            {
              left: `${s.x}%`,
              top: `${s.y}%`,
              width: s.size,
              height: s.size,
              "--dur": `${s.dur}s`,
              "--delay": `${s.delay}s`,
              "--peak": s.peak,
              "--rot": `${s.rot}deg`,
              "--tint": s.tint,
            } as React.CSSProperties
          }
        >
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0c.6 5.6 6.4 11.4 12 12-5.6.6-11.4 6.4-12 12-.6-5.6-6.4-11.4-12-12C5.6 11.4 11.4 5.6 12 0z" />
          </svg>
        </span>
      ))}
      {MOTES.map((m, i) => (
        <span
          key={`m${i}`}
          className="bg-mote"
          style={
            {
              left: `${m.x}%`,
              top: `${m.y}%`,
              width: m.size,
              height: m.size,
              "--dur": `${m.dur}s`,
              "--delay": `${m.delay}s`,
              "--peak": m.peak,
              "--drift": `${m.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}

      {/* dot grid, fading out toward the bottom */}
      <div
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 0%, #000 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 0%, #000 30%, transparent 75%)",
        }}
      />

      {/* glow that trails the cursor */}
      {!reduced && (
        <motion.div
          className="absolute left-0 top-0 h-[1040px] w-[1040px] will-change-transform"
          style={{ x: gx, y: gy, backgroundImage: "radial-gradient(closest-side, rgba(168,85,247,0.13), transparent 60%)" }}
        />
      )}

      {/* film grain (plain opacity: a blend mode here makes Safari re-blend the whole page every frame) */}
      <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: GRAIN }} />

      {/* twinkling stars (animated in app.css) */}
      {STARS.map((star, i) => (
        <span
          key={i}
          className="bg-star"
          style={
            {
              left: `${star.x}%`,
              top: `${star.y}%`,
              width: star.s,
              height: star.s,
              "--delay": `${star.d}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
