import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import Glo, { type GloLook } from '~/components/glo/Glo'
import Sparkle from '~/components/ui/Sparkle'
import { REWARD_NAME, type FormId } from '~/lib/glo/rewards'

// The evolution moment, when a new form is claimed: Glo glows white and
// flickers between its old and new shapes, faster and faster, then the new
// form appears with a spin and a burst. Reduced motion skips straight to it.

const FLICKER = [420, 360, 300, 250, 210, 175, 150, 130, 115, 100, 90, 80];

const BURST = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2;
  const reach = i % 2 ? 1 : 1.45;
  return { x: Math.cos(a) * 120 * reach, y: Math.sin(a) * 120 * reach, big: i % 3 === 0 };
});

interface EvolutionProps {
  from: FormId;
  to: FormId;
  look: GloLook;
  onDone: () => void;
}

const Evolution = ({ from, to, look, onDone }: EvolutionProps) => {
  const [showNew, setShowNew] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRevealed(true);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 600;
    FLICKER.forEach((ms, i) => {
      at += ms;
      timers.push(setTimeout(() => setShowNew(i % 2 === 0), at));
    });
    timers.push(setTimeout(() => setRevealed(true), at + 260));
    return () => timers.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (revealed) button.current?.focus();
  }, [revealed]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${REWARD_NAME[from]} is evolving`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onKeyDown={(e) => e.key === 'Escape' && revealed && onDone()}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-base/90 px-6 text-center"
    >
      {/* the light gathering behind Glo */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute h-[560px] w-[560px] rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.35),rgba(236,72,153,0.15)_45%,transparent)]"
        initial={{ scale: 0.4, opacity: 0.4 }}
        animate={{ scale: revealed ? 1.3 : 0.9, opacity: revealed ? 0.9 : 0.6 }}
        transition={{ duration: revealed ? 0.6 : 2.4, ease: 'easeOut' }}
      />

      <p className="relative text-sm font-semibold uppercase tracking-[0.2em] text-muted">
        {revealed ? 'Evolution complete' : `${REWARD_NAME[from]} is evolving…`}
      </p>

      <div className="relative grid h-[290px] w-[290px] place-items-center">
        {revealed ? (
          <>
            <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }}>
              <Glo look={{ ...look, form: to }} mood="spin" size={250} label={`Glo as ${REWARD_NAME[to]}`} />
            </motion.div>
            <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2">
              {BURST.map((p, i) => (
                <motion.span
                  key={i}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${p.big ? 'text-[#fde68a]' : 'text-[#f472b6]'}`}
                  initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
                  animate={{ x: p.x, y: p.y, opacity: [1, 1, 0], scale: p.big ? 1.4 : 0.9, rotate: 140 }}
                  transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1], times: [0, 0.55, 1] }}
                >
                  <Sparkle className={p.big ? 'h-6 w-6' : 'h-4 w-4'} />
                </motion.span>
              ))}
            </span>
          </>
        ) : (
          <Glo still silhouette look={{ ...look, form: showNew ? to : from }} size={250} label="" />
        )}
      </div>

      <div className="relative flex min-h-24 flex-col items-center gap-4">
        {revealed && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="flex flex-col items-center gap-4">
            <h2 className="text-3xl! font-bold! text-ink!">
              {REWARD_NAME[from]} evolved into <span className="text-gold">{REWARD_NAME[to]}</span>!
            </h2>
            <button ref={button} type="button" onClick={onDone} className="primary-button w-fit px-6 py-2.5 font-semibold hover:primary-gradient-hover">
              Amazing
            </button>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
};

export default Evolution
