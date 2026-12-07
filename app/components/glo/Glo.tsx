import { useEffect, useId, useRef, useState } from 'react'
import type { AccessoryId, ColorId, EffectId, EmoteId, FormId } from '~/lib/glo/rewards'
import Accessory, { isHat, type Layer } from './Accessories'

// Glo, the user's sparkle pet. The body is one SVG path through the tips
// (ear, hands, feet) and the dips between them; moods and emotes move the
// tips (springs that stop once settled). Four forms:
//   Spark: a chubby baby with nub tips, big face and a little tuft
//   Glo: the star with the floppy top tip
//   Nova: a little sun: eight points, a white-hot core, sunburst rays, a flame crest
//   Constellation: a little galaxy: a soft star with a swirling galaxy inside
//                  (spiral arms, nebulas, twinkling stars), a tilted planet
//                  ring with a moon, a comet crest and starry eyes
// Floating, breathing, blinking and the slow spins are CSS loops that pause
// off-screen; nothing uses blur filters (see app.css "Glo" and the Safari notes).

export type Mood = 'idle' | 'happy' | 'proud' | 'curious' | 'shocked' | 'sad' | 'sleepy' | 'spin';

export interface GloLook {
  form: FormId;
  color: ColorId;
  accessory?: AccessoryId | null;
  effect?: EffectId | null;
}

const INK = '#2a1238';
const CX = 100;
const CY = 108;

const line = (d: string, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
const open = (c: string, r = 10, dx = 0, dy = 0) =>
  [84, 116].map((x) => `<ellipse cx="${x}" cy="104" rx="${r * 0.78}" ry="${r}" fill="${c}"/><circle cx="${x + 2.5 + dx}" cy="${100 + dy}" r="3" fill="#fff"/><circle cx="${x - 2 + dx}" cy="${108 + dy}" r="1.4" fill="#fff" opacity=".7"/>`).join('');

// pose = top, right, bottom, left tip (x, y each); eyes/mouth take the ink color;
// g = aura strength, a = a one-off move, r = head tilt, blink = eyes are open (so they can blink)
type MoodDef = { p: number[]; e: (c: string) => string; m: (c: string) => string; g: number; a?: 'hop' | 'spin'; r?: number; blink?: boolean };
const MOODS: Record<Mood, MoodDef> = {
  idle: { p: [104, 28, 176, 106, 100, 181, 24, 106], e: (c) => open(c), m: (c) => line('M93 124q7 6 14 0', c), g: 0.65, blink: true },
  happy: { p: [114, 22, 177, 78, 100, 183, 23, 78], e: (c) => line('M76 106q8-13 16 0M108 106q8-13 16 0', c), m: (c) => `<path d="M87 121h26q-2 19-13 19t-13-19z" fill="${c}"/><path d="M94 135q6-6 12 0-6 5-12 0z" fill="#ec4899"/>`, g: 1, a: 'hop' },
  proud: { p: [100, 19, 162, 132, 100, 183, 38, 132], e: (c) => line('M77 102q7 8 14 0M109 102q7 8 14 0', c), m: (c) => line('M89 123q11 13 22 0', c), g: 0.95 },
  curious: { p: [134, 36, 174, 92, 100, 181, 30, 130], e: (c) => open(c, 11, 1, -3), m: (c) => line('M96 127h9', c), g: 0.65, r: 9, blink: true },
  shocked: { p: [100, 12, 186, 90, 100, 186, 14, 90], e: (c) => open(c, 14), m: (c) => `<ellipse cx="100" cy="131" rx="6" ry="8" fill="${c}"/>`, g: 0.85, a: 'hop' },
  sad: { p: [143, 46, 164, 150, 100, 177, 36, 150], e: (c) => open(c, 9, -2, 4) + line('M76 90l12-5M124 90l-12-5', c), m: (c) => line('M92 132q8-8 16 0', c), g: 0.3, blink: true },
  sleepy: { p: [146, 55, 162, 144, 100, 174, 38, 144], e: (c) => line('M76 106h16M108 106h16', c), m: (c) => `<ellipse cx="100" cy="127" rx="4" ry="3" fill="${c}"/>`, g: 0.2 },
  spin: { p: [100, 22, 178, 108, 100, 184, 22, 108], e: (c) => line('M78 99l11 6-11 6M122 99l-11 6 11 6', c), m: (c) => line('M88 122q12 16 24 0', c), g: 1, a: 'spin' },
};

// ---- emotes: short sequences of poses (plus a body move) ----

// Arms drawn in FRONT of Glo (its own points, in the body's deeper tone):
//   fold "mouth" = the left point folded over the mouth (scuba)
//   reach        = the right point raised beside the face, wagging side to side (scuba)
type Frame = { p: number[]; face: Mood; t?: string; ms: number; fold?: 'mouth'; reach?: boolean };
/**
 * One arm brushing around its side of the lower body in a circle (Rock Out):
 * the tip travels a loop beside the bottom point while Glo leans into that side
 * and bobs once per quarter turn.
 */
function brush(side: 'right' | 'left'): Frame[] {
  const right = side === 'right';
  // the loop sits just outside the lower body, so the arm brushes along it without cutting in
  const [cx, cy, rx, ry] = [right ? 170 : 30, 150, 13, 26];
  const steps = 10;
  return Array.from({ length: steps + 1 }, (_, i) => {
    // start at the top of the loop (by the hip), sweep in toward the middle, under, and back up the outside
    const a = -Math.PI / 2 + (right ? -1 : 1) * (i / steps) * Math.PI * 2;
    const tip = [Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)];
    const other = right ? [30, 118] : [170, 118];
    const bob = i % 2 ? 2 : -2;
    return {
      p: right ? [102, 30, tip[0], tip[1], 102, 182, other[0], other[1]] : [98, 30, other[0], other[1], 98, 182, tip[0], tip[1]],
      face: 'proud' as Mood,
      t: `translate(${right ? 3 : -3}px,${bob}px) rotate(${right ? 5 : -5}deg)`,
      ms: 95,
    };
  });
}

/** Huss: one arm punches straight out to its side while the other keeps guard; the body turns into it. */
function punch(side: 'left' | 'right'): Frame {
  const left = side === 'left';
  return {
    p: left ? [96, 30, 172, 54, 98, 180, 0, 94] : [104, 30, 200, 94, 102, 180, 28, 54],
    face: 'spin',
    t: `translate(${left ? -7 : 7}px,0) rotate(${left ? -4 : 4}deg)`,
    ms: 150,
  };
}
/** Back to guard after a punch, still turned a little toward that side. */
function guard(side: 'left' | 'right'): Frame {
  return { p: [100, 30, 172, 54, 100, 180, 28, 54], face: 'idle', t: `translate(${side === 'left' ? -2 : 2}px,2px)`, ms: 170 };
}

/** `preview` is the frame shown on the reward track and in the wardrobe. */
export const EMOTES: Record<EmoteId, { frames: Frame[]; preview: number }> = {
  // the right tip waves hello
  wave: {
    preview: 1,
    frames: [
      ...[0, 1, 2].flatMap(() => [
        { p: [106, 26, 172, 52, 100, 182, 26, 110], face: 'happy' as Mood, t: 'rotate(-4deg)', ms: 190 },
        { p: [106, 26, 186, 84, 100, 182, 26, 110], face: 'happy' as Mood, t: 'rotate(-4deg)', ms: 190 },
      ]),
      { p: [104, 28, 176, 106, 100, 181, 24, 106], face: 'happy', ms: 260 },
    ],
  },
  // snap into the dab, hold it, snap back
  dab: {
    preview: 1,
    frames: [
      { p: [100, 34, 168, 116, 100, 178, 32, 116], face: 'curious', t: 'scale(0.96,1.04)', ms: 180 },
      // one arm shoots out up-right, the other folds in to the face, head ducks into it
      { p: [82, 46, 192, 40, 108, 182, 92, 70], face: 'proud', t: 'rotate(-10deg) translate(6px,4px)', ms: 1100 },
      { p: [104, 28, 176, 106, 100, 181, 24, 106], face: 'happy', ms: 300 },
    ],
  },
  // the scuba dance: the left point folds over the mouth; the right point comes
  // up beside the face and wags side to side, while the body bobs to the beat
  scuba: {
    preview: 1,
    frames: [
      { p: [102, 30, 166, 120, 102, 180, 56, 118], face: 'idle', fold: 'mouth', reach: true, ms: 220 },
      ...[0, 1, 2, 3, 4, 5].flatMap(() => [
        { p: [102, 27, 166, 118, 104, 178, 56, 117], face: 'idle' as Mood, t: 'translateY(-4px) rotate(-2deg)', ms: 240, fold: 'mouth' as const, reach: true },
        { p: [100, 32, 166, 122, 100, 183, 56, 120], face: 'idle' as Mood, t: 'translateY(3px) rotate(2deg) scale(1.02,0.97)', ms: 240, fold: 'mouth' as const, reach: true },
      ]),
      { p: [104, 28, 176, 106, 100, 181, 24, 106], face: 'happy', ms: 280 },
    ],
  },
  // jump with both arms up, three times
  hype: {
    preview: 1,
    frames: [
      ...[0, 1, 2].flatMap(() => [
        { p: [100, 34, 170, 118, 100, 176, 30, 118], face: 'happy' as Mood, t: 'translateY(4px) scale(1.06,0.92)', ms: 150 },
        { p: [100, 20, 172, 44, 100, 186, 28, 44], face: 'shocked' as Mood, t: 'translateY(-26px) scale(0.96,1.05)', ms: 230 },
      ]),
      { p: [104, 28, 176, 106, 100, 181, 24, 106], face: 'happy', ms: 280 },
    ],
  },
  // shadow boxing: guard up and bounce, three sharp punches (HUSS HUSS HUSS),
  // a fast combo, then an uppercut
  huss: {
    // the first jab
    preview: 5,
    frames: [
      // guard up: both fists raised beside the face
      { p: [100, 30, 172, 54, 100, 180, 28, 54], face: 'idle', t: 'translateY(2px)', ms: 200 },
      ...[0, 1].flatMap(() => [
        { p: [100, 28, 172, 50, 100, 182, 28, 50], face: 'idle' as Mood, t: 'translateY(-5px)', ms: 160 },
        { p: [100, 32, 172, 57, 100, 178, 28, 57], face: 'idle' as Mood, t: 'translateY(3px) scale(1.03,0.97)', ms: 160 },
      ]),
      // HUSS HUSS HUSS: left, right, left, snapping back to guard each time
      ...(['left', 'right', 'left'] as const).flatMap((side) => [punch(side), guard(side)]),
      // a fast combo
      ...(['left', 'right', 'left', 'right'] as const).flatMap((side) => [{ ...punch(side), ms: 110 }, { ...guard(side), ms: 110 }]),
      // the finisher: dip, then an uppercut straight up
      { p: [100, 34, 160, 128, 100, 176, 28, 54], face: 'idle', t: 'translate(-3px,6px) scale(1.05,0.94)', ms: 180 },
      { p: [104, 22, 178, 16, 104, 184, 28, 54], face: 'proud', t: 'rotate(-6deg) translate(-2px,-10px) scale(0.97,1.04)', ms: 600 },
      { p: [104, 28, 176, 106, 100, 181, 24, 106], face: 'happy', ms: 280 },
    ],
  },
  // Jersey club energy: arms out, one drops while the other holds level, back and
  // forth; then each arm brushes around its side of the lower body in a circle; then
  // two punches up into the air
  rockout: {
    preview: 1,
    frames: [
      // both arms stick straight out, nice and long
      { p: [100, 26, 196, 96, 100, 182, 4, 96], face: 'happy', t: 'scale(1.03,0.97)', ms: 300 },
      // then one arm drops while the other holds level, back and forth, dipping toward the low side
      ...[0, 1, 2].flatMap(() => [
        { p: [102, 28, 172, 162, 102, 182, 4, 96], face: 'spin' as Mood, t: 'translate(4px,4px) rotate(5deg)', ms: 280 },
        { p: [98, 28, 196, 96, 98, 182, 28, 162], face: 'spin' as Mood, t: 'translate(-4px,4px) rotate(-5deg)', ms: 280 },
      ]),
      // the brush: right arm circles its side of the lower body, then the left
      ...brush('right'),
      ...brush('left'),
      // the finish: punch up into the air, twice, and hold it
      ...[0, 1].flatMap((n) => [
        // wind up: fist cocked low at the side, body crouched
        { p: [100, 32, 166, 144, 102, 178, 34, 132], face: 'happy' as Mood, t: 'translate(-2px,5px) scale(1.05,0.94)', ms: n ? 150 : 220 },
        // punch: the right arm shoots straight up high, body stretches into it
        { p: [104, 22, 182, 18, 104, 184, 40, 140], face: 'proud' as Mood, t: 'rotate(-8deg) translate(-3px,-8px) scale(0.97,1.04)', ms: n ? 700 : 260 },
      ]),
      { p: [104, 28, 176, 106, 100, 181, 24, 106], face: 'happy', ms: 280 },
    ],
  },
};

/** Body colors: [center, middle, edge] and the aura around Glo. */
export const PALETTES: Record<ColorId, { fill: [string, string, string]; aura: [string, string, string]; cheek: string }> = {
  sunset: { fill: ['#fff3c4', '#fb923c', '#ec4899'], aura: ['#f97316', '#ec4899', '#7c3aed'], cheek: '#ec4899' },
  mint: { fill: ['#ecfdf5', '#34d399', '#0ea5e9'], aura: ['#10b981', '#0ea5e9', '#6366f1'], cheek: '#f472b6' },
  ice: { fill: ['#f0f9ff', '#7dd3fc', '#6366f1'], aura: ['#38bdf8', '#6366f1', '#a855f7'], cheek: '#f472b6' },
  aurora: { fill: ['#f5f3ff', '#c084fc', '#7c3aed'], aura: ['#a855f7', '#ec4899', '#22d3ee'], cheek: '#f472b6' },
  rose: { fill: ['#fff1f2', '#fb7185', '#be185d'], aura: ['#f43f5e', '#ec4899', '#a855f7'], cheek: '#be185d' },
  midnight: { fill: ['#e0e7ff', '#818cf8', '#3730a3'], aura: ['#6366f1', '#312e81', '#0ea5e9'], cheek: '#f472b6' },
  prism: { fill: ['#fefce8', '#f472b6', '#22d3ee'], aura: ['#f472b6', '#facc15', '#22d3ee'], cheek: '#ec4899' },
  gold: { fill: ['#fffbeb', '#fbbf24', '#d97706'], aura: ['#fbbf24', '#f59e0b', '#f472b6'], cheek: '#f97316' },
};

// ---- the body ----

type Pt = [number, number];

/** A smooth closed path through the points (the prototype's curve). */
function smooth(q: Pt[]) {
  const n = q.length;
  const f = (i: number) => q[(i + n) % n];
  let d = `M${f(0)}`;
  for (let i = 0; i < n; i++) {
    const a = f(i - 1), b = f(i), c = f(i + 1), e = f(i + 2);
    d += `C${b[0] + (c[0] - a[0]) / 7} ${b[1] + (c[1] - a[1]) / 7} ${c[0] - (e[0] - b[0]) / 7} ${c[1] - (e[1] - b[1]) / 7} ${c}`;
  }
  return d + 'Z';
}

const toward = ([x, y]: Pt, k: number): Pt => [CX + (x - CX) * k, CY + (y - CY) * k];
const tips = (p: number[]): Pt[] => [[p[0], p[1]], [p[2], p[3]], [p[4], p[5]], [p[6], p[7]]];
const DIPS: Pt[] = [[129, 79], [131, 140], [69, 140], [71, 79]];

// rounded: the server and the browser can differ in the last decimals of cos/sin, which breaks hydration
const r2 = (v: number) => Math.round(v * 100) / 100;
const polar = (angle: number, r: number): Pt => [r2(CX + Math.cos(angle) * r), r2(CY + Math.sin(angle) * r)];
const angleOf = ([x, y]: Pt) => Math.atan2(y - CY, x - CX);
/** The direction halfway between two points, seen from the center. */
const between = (a: Pt, b: Pt) => Math.atan2(Math.sin(angleOf(a)) + Math.sin(angleOf(b)), Math.cos(angleOf(a)) + Math.cos(angleOf(b)));

/** Where the crest / tuft / comet sits: on the top tip. */
const topOf = (form: FormId, p: number[]): Pt =>
  form === 'spark' ? toward([p[0], p[1]], 0.62) : form === 'constellation' ? toward([p[0], p[1]], 0.96) : ([p[0], p[1]] as Pt);

function bodyPath(form: FormId, pose: number[]) {
  const t = tips(pose);
  const q: Pt[] = [];
  if (form === 'spark') {
    // chubby: short nubs, full dips
    t.forEach((tip, i) => q.push(toward(tip, 0.62), toward(DIPS[i], 1.04)));
  } else if (form === 'constellation') {
    // a soft, round star: shorter tips, plump dips (a cute little galaxy)
    t.forEach((tip, i) => q.push(toward(tip, 0.96), toward(DIPS[i], 1.07)));
  } else if (form === 'nova') {
    // a little sun: longer main tips and a smaller point between each pair
    t.forEach((tip, i) => {
      const big = toward(tip, 1.08);
      const nextBig = toward(t[(i + 1) % 4], 1.08);
      const minor = polar(between(big, nextBig), 64);
      q.push(big, polar(between(big, minor), 42), minor, polar(between(minor, nextBig), 42));
    });
  } else {
    t.forEach((tip, i) => q.push(tip, DIPS[i]));
  }
  return smooth(q);
}

/** A four-point sparkle. */
const sparkle = (x: number, y: number, r: number) => {
  const k = r * 0.16;
  return `M${x} ${y - r}C${x + k} ${y - k} ${x + k} ${y - k} ${x + r} ${y}C${x + k} ${y + k} ${x + k} ${y + k} ${x} ${y + r}C${x - k} ${y + k} ${x - k} ${y + k} ${x - r} ${y}C${x - k} ${y - k} ${x - k} ${y - k} ${x} ${y - r}Z`;
};

// Constellation's galaxy: where its core sits (low and to the right, so the face stays on the dark part)
const CORE: Pt = [132, 154];
// stars inside the galaxy; the `true` ones twinkle
const STARS: [number, number, number, boolean][] = [
  [76, 84, 1.6, true], [124, 80, 1.2, false], [64, 122, 1.4, false], [142, 112, 1.6, true], [96, 152, 1.2, false],
  [108, 92, 0.9, false], [84, 138, 1.1, true], [150, 140, 1.2, false], [58, 100, 1.1, false], [100, 70, 1.3, true], [132, 156, 1, false],
];

interface GloProps {
  look: GloLook;
  mood?: Mood;
  /** CSS size in px (width; height follows) */
  size?: number;
  /** eyes follow the cursor, and clicking pets Glo */
  interactive?: boolean;
  onPet?: () => void;
  /** bump to replay the mood's move (hop / spin) */
  replay?: number;
  className?: string;
  label?: string;
  /** a static preview: no floating, breathing, blinking or springs (for lists of many) */
  still?: boolean;
  /** a glowing white shape with no face (the evolution animation) */
  silhouette?: boolean;
  /** play this emote (bump emoteKey to play it again); with `still`, its signature pose */
  emote?: EmoteId | null;
  emoteKey?: number;
  onEmoteEnd?: () => void;
}

const Glo = ({
  look, mood = 'idle', size = 200, interactive = false, onPet, replay = 0, className = '', label = 'Glo',
  still = false, silhouette = false, emote = null, emoteKey = 0, onEmoteEnd,
}: GloProps) => {
  const uid = useId().replace(/:/g, '');
  const svg = useRef<SVGSVGElement>(null);
  const body = useRef<SVGPathElement>(null);
  const outline = useRef<SVGPathElement>(null);
  const topper = useRef<SVGGElement>(null);
  const lookRef = useRef<SVGGElement>(null);
  const act = useRef<SVGGElement>(null);

  // the emote frame playing right now (or the emote's signature pose when still)
  const [playing, setPlaying] = useState<Frame | null>(null);
  const frame = still && emote ? EMOTES[emote].frames[EMOTES[emote].preview] : playing;
  useEffect(() => {
    if (still || !emote || !emoteKey) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onEmoteEnd?.();
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 0;
    EMOTES[emote].frames.forEach((f) => {
      timers.push(setTimeout(() => setPlaying(f), at));
      at += f.ms;
    });
    timers.push(setTimeout(() => {
      setPlaying(null);
      onEmoteEnd?.();
    }, at));
    return () => timers.forEach(clearTimeout);
  }, [emoteKey]);

  const m = MOODS[frame?.face ?? mood];
  const goal = frame?.p ?? MOODS[mood].p;
  const form = look.form;
  const palette = PALETTES[look.color] ?? PALETTES.sunset;
  const galaxy = form === 'constellation';
  const nova = form === 'nova';
  // on the galaxy body the face and accessories glow instead of being dark
  const ink = galaxy ? '#e0f2fe' : INK;
  // starry eyes for the galaxy: the white highlight becomes a little sparkle
  const eyes = galaxy
    ? m.e(ink).replace(/<circle cx="([\d.]+)" cy="([\d.]+)" r="3" fill="#fff"\/>/g, (_, x, y) => `<path d="${sparkle(+x, +y, 4.4)}" fill="#fff"/>`).replace(new RegExp(`fill="${ink}"`, 'g'), `fill="#0b0826" stroke="${ink}" stroke-width="2.5"`)
    : m.e(ink);

  // springs from the current pose to the goal pose; stops once settled
  const pose = useRef<number[] | null>(null);
  const vel = useRef<number[]>(Array(8).fill(0));
  useEffect(() => {
    if (!pose.current) pose.current = [...goal];
    let raf = 0;
    const draw = () => {
      const p = pose.current!;
      const d = bodyPath(form, p);
      body.current?.setAttribute('d', d);
      outline.current?.setAttribute('d', d);
      const top = topOf(form, p);
      topper.current?.setAttribute('transform', `translate(${top[0]} ${top[1]}) rotate(${((angleOf(top) + Math.PI / 2) * 180) / Math.PI})`);
    };
    // emotes are snappier than moods
    const pull = frame ? 0.24 : 0.16;
    const step = () => {
      const p = pose.current!;
      let moving = false;
      p.forEach((v, i) => {
        vel.current[i] = (vel.current[i] + (goal[i] - v) * pull) * 0.7;
        p[i] += vel.current[i];
        if (Math.abs(vel.current[i]) + Math.abs(goal[i] - p[i]) > 0.1) moving = true;
      });
      draw();
      raf = moving ? requestAnimationFrame(step) : 0;
    };
    if (still || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pose.current = [...goal];
      draw();
    } else raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [goal.join(','), form]);

  // the mood's one-off move (hop / spin), replayable
  useEffect(() => {
    const el = act.current;
    const move = MOODS[mood].a;
    if (!el || !move || playing) return;
    el.classList.remove('glo-hop', 'glo-spin');
    void el.getBoundingClientRect();
    el.classList.add(move === 'hop' ? 'glo-hop' : 'glo-spin');
  }, [mood, replay]);

  // eyes follow the cursor (interactive Glo only), at most once a frame
  useEffect(() => {
    if (!interactive) return;
    let raf = 0;
    let x = 0;
    let y = 0;
    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = svg.current?.getBoundingClientRect();
        if (!r) return;
        const f = (v: number, n: number) => Math.max(-n, Math.min(n, v / 40));
        lookRef.current?.setAttribute('transform', `translate(${f(x - r.x - r.width / 2, 6)} ${f(y - r.y - r.height / 2, 5)})`);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [interactive]);

  // pause the loops while off-screen
  useEffect(() => {
    const el = svg.current;
    if (still || !el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => el.classList.toggle('glo-paused', !entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const auraStrength = silhouette ? 1 : Math.min(1, m.g + (nova || galaxy ? 0.25 : 0));
  const faceScale = form === 'spark' ? 1.2 : 1;
  const bodyFill = silhouette ? '#fff' : `url(#fill-${uid})`;
  const origin = { transformOrigin: `${CX}px ${CY}px` };
  const faceStyle = { transformOrigin: '100px 108px', transform: `rotate(${m.r ?? 0}deg) scale(${faceScale})`, transition: 'transform .3s' };
  const hat = isHat(look.accessory);
  const wear = (layer: Layer) =>
    look.accessory && !silhouette ? <Accessory id={look.accessory} layer={layer} uid={uid} form={form} palette={palette} color={look.color} /> : null;

  // Constellation's planet ring, tilted; drawn in two halves so it wraps around the body
  const ring = galaxy && !silhouette;
  const ringBack = ring && (
    <g transform={`rotate(-12 ${CX} 140)`}>
      <ellipse cx={CX} cy="140" rx="108" ry="20" fill="none" stroke={`url(#ring-${uid})`} strokeWidth="6" opacity=".55" />
      <circle cx={CX - 60} cy="123" r="3.5" fill={palette.fill[0]} opacity=".7" />
    </g>
  );
  const ringFront = ring && (
    <g transform={`rotate(-12 ${CX} 140)`}>
      <path d={`M${CX - 108} 140A108 20 0 0 0 ${CX + 108} 140`} fill="none" stroke={`url(#ring-${uid})`} strokeWidth="6" strokeLinecap="round" />
      <path d={`M${CX - 96} 144A96 14 0 0 0 ${CX + 96} 144`} fill="none" stroke="#fff" strokeWidth="1.2" opacity=".45" />
      {/* the moon */}
      <circle cx={CX + 84} cy="152" r="8" fill={palette.fill[0]} />
      <circle cx={CX + 81} cy="149" r="2.6" fill="#fff" opacity=".85" />
      <circle cx={CX + 87} cy="155" r="1.6" fill={palette.fill[2]} opacity=".5" />
    </g>
  );

  return (
    <svg
      ref={svg}
      viewBox="0 0 200 210"
      width={size}
      height={size * 1.05}
      role="img"
      aria-label={label}
      data-form={look.form}
      onClick={interactive ? onPet : undefined}
      className={`glo overflow-visible ${still ? 'glo-still' : ''} ${interactive ? 'cursor-pointer' : ''} ${className}`}
    >
      <defs>
        {galaxy ? (
          // the galaxy: a bright core low on the right, fading into deep space
          <radialGradient id={`fill-${uid}`} gradientUnits="userSpaceOnUse" cx={CORE[0]} cy={CORE[1]} r="124">
            <stop offset="0" stopColor="#fff" />
            <stop offset=".07" stopColor={palette.fill[0]} />
            <stop offset=".24" stopColor={palette.aura[1]} />
            <stop offset=".62" stopColor="#24175e" />
            <stop offset="1" stopColor="#0b0826" />
          </radialGradient>
        ) : (
          <radialGradient id={`fill-${uid}`} gradientUnits="userSpaceOnUse" cx="100" cy="122" r="92">
            <stop offset="0" stopColor={nova ? '#fff' : palette.fill[0]} />
            {nova && <stop offset=".18" stopColor={palette.fill[0]} />}
            <stop offset=".48" stopColor={palette.fill[1]} />
            <stop offset="1" stopColor={palette.fill[2]} />
          </radialGradient>
        )}
        <radialGradient id={`aura-${uid}`}>
          <stop offset="0" stopColor={silhouette ? '#fff' : palette.aura[0]} stopOpacity=".6" />
          <stop offset=".6" stopColor={silhouette ? '#fff' : galaxy ? '#7c3aed' : palette.aura[1]} stopOpacity=".18" />
          <stop offset="1" stopColor={palette.aura[2]} stopOpacity="0" />
        </radialGradient>
        {galaxy && (
          <>
            <clipPath id={`clip-${uid}`}>
              <use href={`#body-${uid}`} />
            </clipPath>
            <radialGradient id={`neb-a-${uid}`}>
              <stop offset="0" stopColor={palette.aura[0]} stopOpacity=".55" />
              <stop offset="1" stopColor={palette.aura[0]} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`neb-b-${uid}`}>
              <stop offset="0" stopColor="#22d3ee" stopOpacity=".4" />
              <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`ring-${uid}`} x1="0" x2="1">
              <stop offset="0" stopColor={palette.aura[2]} />
              <stop offset=".5" stopColor={palette.fill[0]} />
              <stop offset="1" stopColor={palette.fill[1]} />
            </linearGradient>
            <linearGradient id={`comet-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor={palette.fill[1]} stopOpacity="0" />
            </linearGradient>
          </>
        )}
        {wear('defs')}
      </defs>

      <g className="glo-float">
        {/* the glow around Glo: a gradient, never a blur */}
        <circle cx={CX} cy={CY} r={nova || galaxy ? 124 : 104} fill={`url(#aura-${uid})`} opacity={auraStrength} style={{ transition: 'opacity .4s' }} />

        {/* Nova: sunburst rays turning slowly behind */}
        {nova && !silhouette && (
          <g className="glo-rays" style={origin} opacity=".5">
            {Array.from({ length: 12 }, (_, i) => {
              const a = (i / 12) * Math.PI * 2;
              const [x1, y1] = polar(a, 70);
              const [x2, y2] = polar(a, i % 2 ? 104 : 116);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={palette.aura[0]} strokeWidth={i % 2 ? 2 : 3} strokeLinecap="round" />;
            })}
          </g>
        )}

        {look.effect === 'halo' && !silhouette && (
          <circle className="glo-halo" cx={CX} cy={CY} r="96" fill="none" stroke={palette.aura[0]} strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" style={origin} />
        )}

        <g ref={act} style={origin}>
          {/* emote moves (sway, jump, lean) */}
          <g style={{ ...origin, transform: frame?.t ?? 'none', transition: 'transform .16s ease-out' }}>
            {ringBack}
            <g className="glo-breathe" style={origin}>
              {/* what goes behind the head (the headphone band) */}
              {look.accessory === 'headphones' && <g style={faceStyle}>{wear('behind')}</g>}
              <path ref={body} id={`body-${uid}`} fill={bodyFill} />

              {/* Constellation: a swirling galaxy inside the body, and a soft glowing edge */}
              {galaxy && !silhouette && (
                <>
                  <g clipPath={`url(#clip-${uid})`}>
                    <circle cx="70" cy="84" r="38" fill={`url(#neb-a-${uid})`} />
                    <circle cx="146" cy="96" r="30" fill={`url(#neb-b-${uid})`} />
                    <g className="glo-galaxy" style={{ transformOrigin: `${CORE[0]}px ${CORE[1]}px` }}>
                      <path d={`M${CORE[0]} ${CORE[1]}c18-4 30-20 24-38s-26-24-44-14`} fill="none" stroke={palette.fill[0]} strokeWidth="7" strokeLinecap="round" opacity=".32" />
                      <path d={`M${CORE[0]} ${CORE[1]}c-18 4-30 20-24 38s26 24 44 14`} fill="none" stroke={palette.aura[0]} strokeWidth="7" strokeLinecap="round" opacity=".32" />
                      <path d={`M${CORE[0]} ${CORE[1]}c12-2 20-14 16-26`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".45" />
                      <path d={`M${CORE[0]} ${CORE[1]}c-12 2-20 14-16 26`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".45" />
                    </g>
                    {STARS.map(([x, y, r, twinkle], i) => (
                      <circle key={i} className={twinkle ? 'glo-twinkle' : undefined} style={twinkle ? { animationDelay: `${i * 0.37}s` } : undefined} cx={x} cy={y} r={r} fill="#fff" opacity=".85" />
                    ))}
                    <path className="glo-twinkle" style={{ animationDelay: '1.1s' }} d={sparkle(62, 108, 4)} fill="#fff" />
                    <path className="glo-twinkle" style={{ animationDelay: '2.3s' }} d={sparkle(140, 72, 3.2)} fill={palette.fill[0]} />
                  </g>
                  <path ref={outline} fill="none" stroke={palette.fill[1]} strokeWidth="2.5" strokeLinejoin="round" opacity=".8" />
                </>
              )}

              {/* what rides the top tip: Spark's tuft, Nova's flame crest, Constellation's comet */}
              {!silhouette && (
                <g ref={topper}>
                  {form === 'spark' && !hat && <path d="M-2 4q-4-14 8-20q-3 8 1 12q-4-2-7 3z" fill={palette.fill[1]} />}
                  {nova && !hat && (
                    <g>
                      <path d="M-10 6C-16-1-15-9-12-16C-9-9-5-5-3 2Z" fill={palette.fill[1]} />
                      <path d="M10 6C16-1 15-9 12-16C9-9 5-5 3 2Z" fill={palette.fill[1]} />
                      <path d="M0 4C-7-5-5-17 0-27C5-17 7-5 0 4Z" fill={palette.fill[2]} />
                      <path d="M0 2C-4-5-3-13 0-19C3-13 4-5 0 2Z" fill={palette.fill[0]} />
                      <path d="M0 0C-2-4-1-8 0-11C1-8 2-4 0 0Z" fill="#fff" />
                    </g>
                  )}
                  {galaxy && !hat && (
                    <g>
                      {/* a little comet streaking past the top tip */}
                      <path d="M4-14L-26 6L-22 9L6-10Z" fill={`url(#comet-${uid})`} opacity=".9" />
                      <path d={sparkle(6, -14, 8)} fill="#fff" />
                      <circle cx="6" cy="-14" r="3" fill={palette.fill[0]} />
                    </g>
                  )}
                  {/* a hat rides the top point */}
                  {wear('top')}
                </g>
              )}

              {!silhouette && (
                <g style={faceStyle}>
                  <g ref={lookRef} style={{ transition: 'transform .15s' }}>
                    <g className={m.blink && !frame ? 'glo-blink' : undefined} style={{ transformOrigin: '100px 113px' }} dangerouslySetInnerHTML={{ __html: eyes }} />
                    {/* cheeks stay inside the outline, even when an arm sweeps in close (chubby Spark) */}
                    <clipPath id={`cheeks-${uid}`}>
                      {/* the face group is tilted and scaled; undo that so the clip matches the outline you see */}
                      <use href={`#body-${uid}`} transform={`translate(100 108) scale(${1 / faceScale}) rotate(${-(m.r ?? 0)}) translate(-100 -108)`} />
                    </clipPath>
                    <g clipPath={`url(#cheeks-${uid})`}>
                      {/* Spark's face is drawn bigger on a small body, so its cheeks sit a little further in */}
                      <ellipse cx={form === 'spark' ? 75 : 71} cy="121" rx="8" ry="4.5" fill={palette.cheek} opacity={galaxy ? 0.65 : 0.45} />
                      <ellipse cx={form === 'spark' ? 125 : 129} cy="121" rx="8" ry="4.5" fill={palette.cheek} opacity={galaxy ? 0.65 : 0.45} />
                    </g>
                    <g dangerouslySetInnerHTML={{ __html: m.m(ink) }} />

                    {wear('face')}
                  </g>
                  {wear('sides')}
                </g>
              )}
              {/* on the body, below the face (the bow tie) */}
              {wear('body')}
              {/* arms in front of Glo (emotes): Glo's own points, softly shaded, both the same shape */}
              {(frame?.fold || frame?.reach) && !silhouette && (
                <defs>
                  {/* light along the top, deeper underneath */}
                  <linearGradient id={`fold-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={galaxy ? '#4c3a9a' : palette.fill[0]} />
                    <stop offset=".45" stopColor={galaxy ? '#3b2a78' : palette.fill[1]} />
                    <stop offset="1" stopColor={galaxy ? '#24175e' : palette.fill[2]} stopOpacity=".9" />
                  </linearGradient>
                </defs>
              )}
              {frame?.fold === 'mouth' && !silhouette && (
                // the left point folded over the mouth
                <g>
                  <path d="M64 112C78 114 92 118 104 123C111 126 110 133 103 134C90 137 77 139 64 138C54 136 54 114 64 112Z" fill={galaxy ? '#0b0826' : palette.fill[2]} opacity=".18" />
                  <path d="M64 108C78 110 92 114 104 119C111 122 110 129 103 130C90 133 77 135 64 134C54 132 54 110 64 108Z" fill={`url(#fold-${uid})`} />
                  <path d="M68 112C80 113 92 116 101 120" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".4" />
                </g>
              )}
              {frame?.reach && !silhouette && (
                // the right point aimed AT the screen: foreshortened (short, the near end
                // bigger than the shoulder end), lit where it's closest, casting a shadow
                // on the body behind it; it waves by swinging the near end side to side
                <g key={emoteKey} className="glo-reach" style={{ transformOrigin: '146px 117px' }}>
                  <defs>
                    <clipPath id={`onbody-${uid}`}>
                      <use href={`#body-${uid}`} />
                    </clipPath>
                    {/* along the arm: clear at the shoulder (the body shows through, so there's
                        no seam), filling in toward the near end, brightest where it's closest */}
                    <linearGradient id={`toward-${uid}`} gradientUnits="userSpaceOnUse" x1="160" y1="116" x2="118" y2="130">
                      <stop offset="0" stopColor={galaxy ? '#3b2a78' : palette.fill[1]} stopOpacity="0" />
                      <stop offset=".45" stopColor={galaxy ? '#3b2a78' : palette.fill[1]} stopOpacity=".75" />
                      <stop offset=".78" stopColor={galaxy ? '#4c3a9a' : palette.fill[1]} />
                      <stop offset="1" stopColor={galaxy ? '#6d5bc4' : palette.fill[0]} />
                    </linearGradient>
                  </defs>
                  {/* its shadow, falling only on the body behind it */}
                  <g clipPath={`url(#onbody-${uid})`}>
                    <path d="M140 110C130 111 122 120 124 127C126 136 136 139 143 135C147 132 150 126 148 118C146 112 144 110 140 110Z" fill={galaxy ? '#0b0826' : palette.fill[2]} opacity=".24" transform="translate(-3 -7)" />
                  </g>
                  {/* sits further inside the body */}
                  <g transform="translate(-12 0)">
                  <g className="glo-wag" style={{ transformOrigin: '158px 117px' }}>
                    {/* the arm, coming toward you: first in the body's own colors (so it grows out
                        of the star), then lit toward the near end */}
                    <path d="M162 106C152 108 141 111 133 113C121 114 116 124 118 132C120 142 132 146 140 141C147 136 154 130 163 125C168 120 168 108 162 106Z" fill={bodyFill} />
                    <path d="M162 106C152 108 141 111 133 113C121 114 116 124 118 132C120 142 132 146 140 141C147 136 154 130 163 125C168 120 168 108 162 106Z" fill={`url(#toward-${uid})`} />
                    {/* the tip, pointing right at you: a bright point of light */}
                    <path d={sparkle(129, 127, 5)} fill="#fff" opacity=".8" />
                    <path d="M144 114C140 115 136 116 133 117" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".35" />
                  </g>
                  </g>
                </g>
              )}
            </g>
            {ringFront}
          </g>
        </g>

        {/* orbiting sparkles (an effect any form can wear) */}
        {!silhouette && look.effect === 'orbit' && (
          <g className="glo-orbit" style={origin}>
            {[30, 150, 270].map((deg, i) => {
              const [x, y] = polar((deg * Math.PI) / 180, 98);
              return <path key={deg} d={sparkle(x, y, 6 - (i % 2) * 2)} fill={i % 2 ? palette.fill[1] : palette.fill[0]} />;
            })}
          </g>
        )}
      </g>
    </svg>
  );
};

export default Glo
