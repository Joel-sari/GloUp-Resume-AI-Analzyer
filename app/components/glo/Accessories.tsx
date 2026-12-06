import type { AccessoryId, ColorId, FormId } from '~/lib/glo/rewards'

// What Glo wears. Each piece is drawn in layers so it sits ON Glo, not over it:
//   behind  before the body (the headphone band passes behind the head)
//   face    moves with the eyes (glasses, shades)
//   sides   tilts with the face but not the eyes (headphone cups)
//   body    on the body, below the face (bow tie)
//   top     rides the top point, so a hat follows it when it droops or tilts
// Depth comes from shared gradients: a shine overlay (lit top, shaded bottom),
// a gloss for round parts, and soft shadows clipped to Glo's body. Colors come
// from Glo's palette, so every accessory matches the color it's worn with.
// No blur filters anywhere (see the Safari notes in app.css).

export type Layer = 'defs' | 'behind' | 'face' | 'sides' | 'body' | 'top';

/** Hats sit on the top point and replace what normally rides it (tuft, crest, comet). */
export const isHat = (id: AccessoryId | null | undefined) => id === 'cap' || id === 'beanie';

interface Props {
  id: AccessoryId;
  layer: Layer;
  uid: string;
  form: FormId;
  palette: { fill: [string, string, string]; aura: [string, string, string]; cheek: string };
  color: ColorId;
}

const INK = '#2a1238';
const GOLD = ['#fef3c7', '#fbbf24', '#b45309'];

/** Mirror a left-side piece onto the right. */
const MIRROR = 'matrix(-1 0 0 1 200 0)';

const Accessory = ({ id, layer, uid, form, palette }: Props) => {
  const galaxy = form === 'constellation';
  // the accessory's own color: the palette's deepest accent, so it stands out from the body but matches it
  const accent = galaxy ? '#a78bfa' : palette.aura[2];
  const deep = galaxy ? '#1e1b4b' : INK;
  // shadows take the body's own deep tone (like real light on a colored surface)
  const shadow = galaxy ? '#000' : palette.fill[2];
  const u = (name: string) => `url(#${name}-${uid})`;
  const onBody = { clipPath: u('skin') };

  if (layer === 'defs') {
    return (
      <>
        <clipPath id={`skin-${uid}`}>
          <use href={`#body-${uid}`} />
        </clipPath>
        {/* over any color: lit along the top, shaded underneath */}
        <linearGradient id={`shine-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".42" stopColor="#fff" stopOpacity="0" />
          <stop offset=".62" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".32" />
        </linearGradient>
        {/* round parts: a hot spot up and to the left */}
        <radialGradient id={`gloss-${uid}`} cx=".34" cy=".28" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".75" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".12" />
          <stop offset=".7" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".3" />
        </radialGradient>
        {/* frames: the palette's color on top, deepening to ink */}
        <linearGradient id={`frame-${uid}`} gradientUnits="userSpaceOnUse" x1="0" y1="88" x2="0" y2="120">
          <stop offset="0" stopColor={galaxy ? '#f0f9ff' : palette.fill[2]} />
          <stop offset=".55" stopColor={galaxy ? '#c7d2fe' : deep} />
          <stop offset="1" stopColor={galaxy ? '#818cf8' : deep} />
        </linearGradient>
        {/* glasses arms fade out as they wrap around the head */}
        {[['l', 70, 54], ['r', 130, 146]].map(([side, from, to]) => (
          <linearGradient key={side} id={`temple-${side}-${uid}`} gradientUnits="userSpaceOnUse" x1={from} y1="0" x2={to} y2="0">
            <stop offset="0" stopColor={galaxy ? '#e0e7ff' : deep} />
            <stop offset="1" stopColor={galaxy ? '#e0e7ff' : deep} stopOpacity="0" />
          </linearGradient>
        ))}
        <linearGradient id={`lens-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".42" />
          <stop offset=".5" stopColor={palette.aura[0]} stopOpacity=".1" />
          <stop offset="1" stopColor="#fff" stopOpacity=".2" />
        </linearGradient>
        {/* shades: dark on top, the palette's glow reflected along the bottom */}
        <linearGradient id={`tint-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#12061c" />
          <stop offset=".55" stopColor={galaxy ? '#1e1b4b' : '#2a1238'} />
          <stop offset="1" stopColor={palette.aura[0]} />
        </linearGradient>
        <linearGradient id={`gold-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={GOLD[0]} />
          <stop offset=".4" stopColor={GOLD[1]} />
          <stop offset="1" stopColor={GOLD[2]} />
        </linearGradient>
        <radialGradient id={`pom-${uid}`} cx=".38" cy=".32" r=".75">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".6" stopColor={palette.fill[0]} />
          <stop offset="1" stopColor={palette.fill[1]} />
        </radialGradient>
      </>
    );
  }

  // ---- glasses: round, chunky frames with real glass ----
  if (id === 'glasses') {
    if (layer !== 'face') return null;
    const lens = (x: number) => <circle cx={x} cy="104" r="13.2" />;
    return (
      <g>
        <g {...onBody} opacity=".3">
          <g transform="translate(1.5 4.5)" fill="none" stroke={shadow} strokeWidth="5">
            <circle cx="84" cy="104" r="14.5" />
            <circle cx="116" cy="104" r="14.5" />
          </g>
        </g>
        {/* arms wrapping back around the head */}
        <path d="M69.8 100.5C64 99.5 59 100 55 103" fill="none" stroke={u('temple-l')} strokeWidth="3.6" strokeLinecap="round" />
        <path d="M130.2 100.5C136 99.5 141 100 145 103" fill="none" stroke={u('temple-r')} strokeWidth="3.6" strokeLinecap="round" />
        <defs>
          <clipPath id={`lenses-${uid}`}>
            {lens(84)}
            {lens(116)}
          </clipPath>
        </defs>
        <g fill={u('lens')}>
          {lens(84)}
          {lens(116)}
        </g>
        {/* glare across both lenses */}
        <g clipPath={`url(#lenses-${uid})`} stroke="#fff" strokeLinecap="round">
          <path d="M68 112L92 88M100 112L124 88" strokeWidth="6" opacity=".32" />
          <path d="M80 118L98 100M112 118L130 100" strokeWidth="2" opacity=".28" />
        </g>
        <g fill="none" stroke={u('frame')} strokeWidth="4.6">
          <circle cx="84" cy="104" r="14.5" />
          <circle cx="116" cy="104" r="14.5" />
        </g>
        <path d="M97.8 101.6q2.2-4.4 4.4 0" fill="none" stroke={u('frame')} strokeWidth="3.6" strokeLinecap="round" />
        {/* light catching the top of each rim, and the hinges */}
        <path d="M72.5 96.5a14.5 14.5 0 0 1 12.5-7M104.5 96.5a14.5 14.5 0 0 1 12.5-7" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".7" />
        {[69.8, 130.2].map((x) => (
          <g key={x}>
            <circle cx={x} cy="101" r="2.4" fill={galaxy ? '#c7d2fe' : deep} />
            <circle cx={x - 0.7} cy="100.3" r=".9" fill="#fff" opacity=".8" />
          </g>
        ))}
      </g>
    );
  }

  // ---- shades: dark gradient lenses with the palette's glow reflected in them ----
  if (id === 'shades') {
    if (layer !== 'face') return null;
    const LENS = 'M66.5 95.5Q66.5 92 70.5 92H95Q99.5 92 99 96.5L97.6 107Q96 117 86.5 117H80Q70 117 68.2 107Z';
    return (
      <g>
        <g {...onBody} opacity=".32">
          <g transform="translate(1.5 5)" fill={shadow}>
            <path d={LENS} />
            <path d={LENS} transform={MIRROR} />
          </g>
        </g>
        <path d="M67 97C62 97 58 98.5 55 101.5" fill="none" stroke={u('temple-l')} strokeWidth="3.8" strokeLinecap="round" />
        <path d="M133 97C138 97 142 98.5 145 101.5" fill="none" stroke={u('temple-r')} strokeWidth="3.8" strokeLinecap="round" />
        <defs>
          <clipPath id={`shades-${uid}`}>
            <path d={LENS} />
            <path d={LENS} transform={MIRROR} />
          </clipPath>
        </defs>
        <g fill={u('tint')}>
          <path d={LENS} />
          <path d={LENS} transform={MIRROR} />
        </g>
        <g clipPath={`url(#shades-${uid})`}>
          <path d="M64 114L88 88M100 114L124 88" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".16" />
          <path d="M84 118L104 96M116 118L136 96" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".14" />
        </g>
        {/* frame and brow bar */}
        <g fill="none" stroke={galaxy ? '#c7d2fe' : deep} strokeWidth="3" strokeLinejoin="round">
          <path d={LENS} />
          <path d={LENS} transform={MIRROR} />
        </g>
        <path d="M65 94.5Q100 88.5 135 94.5" fill="none" stroke={galaxy ? '#e0e7ff' : deep} strokeWidth="5" strokeLinecap="round" />
        <path d="M70 92.4Q100 87.6 130 92.4" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" opacity=".45" />
        <path d="M98.5 98q1.5-2 3 0" fill="none" stroke={galaxy ? '#c7d2fe' : deep} strokeWidth="3" strokeLinecap="round" />
        {/* a glint */}
        <path d="M75 95.5c.3 2.2.6 2.5 2.8 2.8c-2.2.3-2.5.6-2.8 2.8c-.3-2.2-.6-2.5-2.8-2.8c2.2-.3 2.5-.6 2.8-2.8z" fill="#fff" opacity=".95" />
      </g>
    );
  }

  // ---- headphones: the band goes behind the head, padded cups in front ----
  if (id === 'headphones') {
    if (layer === 'behind') {
      // the band hugs the top of the head (Spark's head is lower and rounder)
      const t = form === 'spark' ? 64 : 40;
      const band = `M51 112C48 ${t + 32} 70 ${t} 100 ${t}S152 ${t + 32} 149 112`;
      const pad = `M78 ${t + 7}Q100 ${t - 5} 122 ${t + 7}`;
      return (
        <g fill="none" strokeLinecap="round">
          <path d={band} stroke={deep} strokeWidth="10" />
          <path d={band} stroke={accent} strokeWidth="5" opacity=".9" />
          <path d={`M57 ${t + 46}C60 ${t + 22} 78 ${t + 5} 100 ${t + 4}`} stroke="#fff" strokeWidth="1.6" opacity=".4" />
          {/* the padded top */}
          <path d={pad} stroke={deep} strokeWidth="11" />
          <path d={pad} stroke={accent} strokeWidth="7" />
          <path d={`M84 ${t + 3.6}Q100 ${t - 3.6} 116 ${t + 3.6}`} stroke="#fff" strokeWidth="2" opacity=".5" />
        </g>
      );
    }
    if (layer !== 'sides') return null;
    const cup = (
      <g>
        <g {...onBody} opacity=".32">
          <ellipse cx="54" cy="119" rx="13" ry="18" fill={shadow} />
        </g>
        {/* the cushion, peeking out on the side toward the face */}
        <ellipse cx="57" cy="113" rx="8" ry="16.5" fill={deep} />
        <ellipse cx="57" cy="113" rx="8" ry="16.5" fill={u('shine')} />
        {/* the shell */}
        <ellipse cx="50" cy="113" rx="11.5" ry="18" fill={accent} />
        <ellipse cx="50" cy="113" rx="11.5" ry="18" fill={u('gloss')} />
        <ellipse cx="50" cy="113" rx="11.5" ry="18" fill="none" stroke={deep} strokeWidth="1.4" opacity=".55" />
        {/* the face plate, with a little sparkle on it */}
        <ellipse cx="48.5" cy="112" rx="6.5" ry="10.5" fill={palette.fill[1]} />
        <ellipse cx="48.5" cy="112" rx="6.5" ry="10.5" fill={u('shine')} />
        <path d="M48.5 106.5c.5 4 1.2 4.7 4 5.5c-2.8.8-3.5 1.5-4 5.5c-.5-4-1.2-4.7-4-5.5c2.8-.8 3.5-1.5 4-5.5z" fill="#fff" opacity=".9" />
        <path d="M43 101q4-5 9-4" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity=".65" />
      </g>
    );
    return (
      <g>
        {cup}
        <g transform={MIRROR}>{cup}</g>
      </g>
    );
  }

  // ---- bow tie: interview-ready ----
  if (id === 'bowtie') {
    if (layer !== 'body') return null;
    // on the round baby form it sits a little higher and smaller
    const place = form === 'spark' ? 'translate(100 143) scale(.82)' : form === 'nova' ? 'translate(100 155)' : 'translate(100 152)';
    const WING = 'M-3 -3C-10 -8-16 -11-19 -9C-22-6-22 6-19 9C-16 11-10 8-3 3Z';
    return (
      <g transform={place}>
        <g {...onBody} opacity=".3">
          <g transform="translate(1.5 4)" fill={shadow}>
            <path d={WING} />
            <path d={WING} transform="scale(-1 1)" />
          </g>
        </g>
        {[1, -1].map((s) => (
          <g key={s} transform={`scale(${s} 1)`}>
            <path d={WING} fill={accent} />
            <path d={WING} fill={u('shine')} />
            {/* the fabric's folds, pinched into the knot */}
            <path d="M-5 -1.5C-10 -3.5-14 -4.5-17 -4M-5 1.5C-10 3.5-14 4.5-17 4" fill="none" stroke={deep} strokeWidth="1.3" strokeLinecap="round" opacity=".3" />
            <path d="M-17.5 -6.5q4-2.5 9 .5" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".55" />
          </g>
        ))}
        <rect x="-5" y="-5" width="10" height="10" rx="3.2" fill={accent} />
        <rect x="-5" y="-5" width="10" height="10" rx="3.2" fill={u('shine')} />
        <rect x="-5" y="-5" width="10" height="10" rx="3.2" fill="none" stroke={deep} strokeWidth="1" opacity=".35" />
        <path d="M-2.6 -2.6h4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity=".6" />
      </g>
    );
  }

  // ---- hats: drawn around the top point (0,0 = the tip, up = away from the body) ----
  if (layer !== 'top') return null;
  // pulled down the point so it sits ON it (Nova's tips reach a bit past the pose point)
  const seat = {
    spark: 'translate(0 9) scale(1.05)',
    glo: 'translate(0 15) scale(1.15)',
    nova: 'translate(0 10) scale(1.15)',
    constellation: 'translate(0 12) scale(1.1)',
  }[form];

  if (id === 'cap') {
    return (
      <g transform={seat}>
        {/* the skull cap, hugging the point */}
        <path d="M-15 15C-16.5 7-15 0-12 -3H12C15 0 16.5 7 15 15C6 11.5-6 11.5-15 15Z" fill={deep} />
        <path d="M-15 15C-16.5 7-15 0-12 -3H12C15 0 16.5 7 15 15C6 11.5-6 11.5-15 15Z" fill={u('shine')} />
        <path d="M-15 15C-6 11.5 6 11.5 15 15" fill="none" stroke={galaxy ? '#a5b4fc' : palette.fill[2]} strokeWidth="1.6" opacity=".6" />
        {/* the board: a front edge for thickness, then the top face */}
        <path d="M-33 -6L0 3.5L33 -6V-2.5L0 7L-33 -2.5Z" fill="#12061c" />
        <path d="M-33 -6L0 -16L33 -6L0 3.5Z" fill={deep} />
        <path d="M-33 -6L0 -16L33 -6L0 3.5Z" fill={u('shine')} />
        <path d="M-33 -6L0 -16L33 -6" fill="none" stroke={galaxy ? '#c7d2fe' : palette.fill[2]} strokeWidth="1.4" strokeLinejoin="round" opacity=".75" />
        <path d="M-33 -6L0 3.5L33 -6" fill="none" stroke="#fff" strokeWidth=".8" strokeLinejoin="round" opacity=".18" />
        {/* the tassel */}
        <path d="M0 -6.5Q17 -6 25 -3V13" fill="none" stroke={u('gold')} strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="0" cy="-6.5" r="3" fill={u('gold')} />
        <circle cx="-.9" cy="-7.4" r="1" fill="#fff" opacity=".8" />
        <path d="M22.6 12.5h4.8l1.8 11.5h-8.4z" fill={u('gold')} />
        <path d="M23 15v8M25 15v8.5M27 15v8" stroke={GOLD[2]} strokeWidth=".7" opacity=".6" />
        <rect x="22" y="11" width="6" height="2.6" rx="1.3" fill={GOLD[1]} />
      </g>
    );
  }

  if (id === 'beanie') {
    return (
      <g transform={seat}>
        {/* a slouchy knit crown, leaning a little */}
        <path d="M-15 2C-16 -12-9 -23 2 -27C9 -29 13 -24 11 -17.5C9 -10 15.5 -6 15.5 2Z" fill={accent} />
        <path d="M-15 2C-16 -12-9 -23 2 -27C9 -29 13 -24 11 -17.5C9 -10 15.5 -6 15.5 2Z" fill={u('shine')} />
        {/* knit stitches */}
        <g fill="none" stroke={deep} strokeWidth="1.1" strokeLinecap="round" opacity=".22">
          <path d="M-10 -4l2 3 2-3M-3 -5l2 3 2-3M4 -5l2 3 2-3M10 -4l2 3 2-3" />
          <path d="M-8 -12l2 3 2-3M-1 -13l2 3 2-3M6 -12l2 3 2-3" />
          <path d="M-3 -20l2 3 2-3M3 -22l2 3 2-3" />
        </g>
        <path d="M-10 -10C-8 -18-3 -23 2 -25" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity=".45" />
        {/* the folded cuff, ribbed */}
        <path d="M-18 13C-19 7-18 2-16.5 -.5C-6 -4 6 -4 16.5 -.5C18 2 19 7 18 13C6 9.5-6 9.5-18 13Z" fill={accent} />
        <path d="M-18 13C-19 7-18 2-16.5 -.5C-6 -4 6 -4 16.5 -.5C18 2 19 7 18 13C6 9.5-6 9.5-18 13Z" fill="#fff" opacity=".14" />
        <path d="M-18 13C-19 7-18 2-16.5 -.5C-6 -4 6 -4 16.5 -.5C18 2 19 7 18 13C6 9.5-6 9.5-18 13Z" fill={u('shine')} />
        <path d="M-13 .5v9.5M-7.5 -1v9.5M-2.5 -1.6v9.6M2.5 -1.6v9.6M7.5 -1v9.5M13 .5v9.5" stroke={deep} strokeWidth="1.5" strokeLinecap="round" opacity=".22" />
        {/* the pom-pom */}
        <g transform="translate(6 -30)">
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <circle key={a} cx={(Math.cos((a * Math.PI) / 180) * 6.2).toFixed(2)} cy={(Math.sin((a * Math.PI) / 180) * 6.2).toFixed(2)} r="3.4" fill={palette.fill[0]} />
          ))}
          <circle r="7" fill={u('pom')} />
          <circle cx="-2.4" cy="-2.6" r="1.8" fill="#fff" opacity=".9" />
        </g>
      </g>
    );
  }

  return null;
};

export default Accessory
