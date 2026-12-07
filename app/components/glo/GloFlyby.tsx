import { useEffect, useRef, useState, type RefObject } from 'react'
import { AnimatePresence, animate, motion, type AnimationPlaybackControls } from 'motion/react'
import Glo, { type Mood } from '~/components/glo/Glo'
import Sparkle from '~/components/ui/Sparkle'
import type { EmoteId } from '~/lib/glo/rewards'

// The welcome page's first impression (once per device): Glo swoops in from
// the left with a sparkle trail, does a loop, stops to wave hello, then dives
// onto the resume demo and takes its seat there. Everything moves with
// transforms only, on a layer that never blocks clicks.
//
// Smoothness: the route is one continuous curve (a spline through a few
// points, walked at an even speed), driven by a single eased progress value,
// so Glo never slows down at the points or turns sharp corners.

const SIZE = 110;
const TRAIL = 6;
const TRAIL_GAP = 26; // px along the path between trail sparkles

type Pt = [number, number];

/** A smooth curve through the points (Catmull-Rom), sampled densely, measured by length. */
function curve(points: Pt[]) {
  const dense: Pt[] = [];
  const p = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i < p.length - 2; i++) {
    const [p0, p1, p2, p3] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    for (let s = 0; s < 32; s++) {
      const t = s / 32, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(points[points.length - 1]);
  const len = [0];
  for (let i = 1; i < dense.length; i++) len.push(len[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const total = len[len.length - 1];
  /** The point `d` px along the curve. */
  const at = (d: number): Pt => {
    const x = Math.min(Math.max(d, 0), total);
    let lo = 0, hi = len.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (len[mid] < x) lo = mid;
      else hi = mid;
    }
    const k = len[hi] === len[lo] ? 0 : (x - len[lo]) / (len[hi] - len[lo]);
    return [dense[lo][0] + (dense[hi][0] - dense[lo][0]) * k, dense[lo][1] + (dense[hi][1] - dense[lo][1]) * k];
  };
  /** How far along the curve a given input point sits (for timing the loop's spin). */
  const lengthAt = (i: number) => len[Math.min(i * 32, len.length - 1)];
  return { at, total, lengthAt };
}

/** The swoop: in from the left, one loop, up to where Glo says hi. */
function swoop(w: number, h: number) {
  const pts: Pt[] = [
    [-SIZE * 1.5, h * 0.66],
    [w * 0.12, h * 0.52],
  ];
  // the loop: once around a circle, starting at its bottom
  const c: Pt = [w * 0.27, h * 0.36];
  const r = Math.min(120, h * 0.13);
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 - (i / 8) * Math.PI * 2;
    pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
  }
  pts.push([w * 0.37, h * 0.3]);
  pts.push([w * 0.44, h * 0.2]);
  const path = curve(pts);
  return { ...path, loopFrom: path.lengthAt(2), loopTo: path.lengthAt(10) };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const place = (el: HTMLElement, [x, y]: Pt, rotate = 0, scale = 1) => {
  el.style.transform = `translate3d(${x - SIZE / 2}px, ${y - SIZE / 2}px, 0) rotate(${rotate}deg) scale(${scale})`;
};

const GloFlyby = ({ target, onLanded }: { target: RefObject<HTMLElement | null>; onLanded: () => void }) => {
  const scope = useRef<HTMLDivElement>(null);
  const [mood, setMood] = useState<Mood>('happy');
  const [emote, setEmote] = useState<{ id: EmoteId; key: number } | null>(null);
  const [hello, setHello] = useState(false);

  useEffect(() => {
    let stopped = false;
    let running: AnimationPlaybackControls | null = null;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const run = async () => {
      const root = scope.current;
      if (!root) return;
      const flyer = root.querySelector('[data-flyer]') as HTMLElement;
      const trail = [...root.querySelectorAll('[data-trail]')] as HTMLElement[];
      const route = swoop(window.innerWidth, window.innerHeight);
      await wait(600);
      if (stopped) return;

      // in, around the loop, up to the hello spot, with the trail a little behind
      setMood('spin');
      running = animate(0, 1, {
        duration: 2.8,
        ease: [0.4, 0, 0.2, 1],
        onUpdate: (t) => {
          const d = t * route.total;
          const spin = smooth(clamp01((d - route.loopFrom) / (route.loopTo - route.loopFrom)));
          // a gentle lean on the way in, then one full turn through the loop
          const lean = -10 * Math.sin(Math.PI * clamp01(d / route.loopFrom));
          place(flyer, route.at(d), lean - spin * 360);
          // the trail fades in after takeoff and out as Glo slows to a stop
          const fade = Math.min(clamp01(t / 0.08), clamp01((1 - t) / 0.12));
          trail.forEach((el, i) => {
            place(el, route.at(d - TRAIL_GAP * (i + 1)));
            el.style.opacity = String(fade * (0.9 - i * 0.12));
          });
        },
      });
      await running;
      if (stopped) return;
      trail.forEach((el) => (el.style.opacity = '0'));

      // hello!
      setMood('happy');
      setHello(true);
      setEmote({ id: 'wave', key: 1 });
      await wait(1700);
      if (stopped) return;
      setHello(false);
      await wait(150);
      if (stopped) return;

      // dive onto the demo along a soft arc, landing where its Glo sits
      const box = target.current?.getBoundingClientRect();
      if (box) {
        // land at exactly the size the demo's Glo sits at (it differs on phones)
        const seated = target.current?.querySelector('[role=img]')?.getBoundingClientRect().width;
        const land = (seated || 96) / SIZE;
        const from = route.at(route.total);
        const to: Pt = [box.left + box.width / 2, box.top + box.height / 2];
        const ctrl: Pt = [from[0] + (to[0] - from[0]) * 0.35, Math.min(from[1], to[1]) - 70];
        setMood('proud');
        running = animate(0, 1, {
          duration: 1.1,
          ease: [0.45, 0, 0.2, 1],
          onUpdate: (t) => {
            const u = 1 - t;
            const p: Pt = [
              u * u * from[0] + 2 * u * t * ctrl[0] + t * t * to[0],
              u * u * from[1] + 2 * u * t * ctrl[1] + t * t * to[1],
            ];
            place(flyer, p, Math.sin(t * Math.PI) * 14, 1 + (land - 1) * t + Math.sin(t * Math.PI) * 0.05);
          },
        });
        await running;
      }
      if (!stopped) onLanded();
    };
    void run();
    return () => {
      stopped = true;
      running?.stop();
    };
  }, []);

  return (
    <div ref={scope} aria-hidden className="pointer-events-none fixed inset-0 z-30 overflow-hidden">
      {/* the sparkle trail */}
      {Array.from({ length: TRAIL }, (_, i) => (
        <div
          key={i}
          data-trail
          className="absolute left-0 top-0 grid place-items-center will-change-transform"
          style={{ width: SIZE, height: SIZE, opacity: 0, transform: `translate3d(${-SIZE * 2}px, 0, 0)` }}
        >
          <Sparkle className={`text-[#fde68a] ${i < 2 ? 'h-5 w-5' : i < 4 ? 'h-4 w-4' : 'h-3 w-3'}`} />
        </div>
      ))}
      <div data-flyer className="absolute left-0 top-0 will-change-transform" style={{ width: SIZE, height: SIZE, transform: `translate3d(${-SIZE * 2}px, 0, 0)` }}>
        <Glo look={{ form: 'spark', color: 'sunset' }} mood={mood} size={SIZE} emote={emote?.id ?? null} emoteKey={emote?.key ?? 0} label="" />
        <AnimatePresence>
          {hello && (
            <motion.span
              className="absolute bottom-full left-1/2 mb-1 w-max -translate-x-1/2 rounded-2xl rounded-bl-md border border-border bg-surface px-3 py-1.5 text-sm font-bold text-ink shadow-[0_14px_34px_-14px_rgba(0,0,0,0.9)]"
              initial={{ opacity: 0, y: 6, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              Hi! I'm Glo <span className="text-gold">✦</span>
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default GloFlyby
