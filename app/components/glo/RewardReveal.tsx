import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import Glo, { PALETTES, type GloLook } from '~/components/glo/Glo'
import Sparkle from '~/components/ui/Sparkle'
import { KIND_NAME, REWARD_ABOUT, REWARD_NAME, type EmoteId, type Reward } from '~/lib/glo/rewards'
import { RARITY } from '~/lib/glo/rarity'

// The moment you claim a tier: each reward gets its own reveal (a burst, Glo
// wearing it, its name and cute line), with "Wear it" or "Later". A tier with
// two rewards shows them one after the other. Forms get the evolution instead.

const BURST = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const reach = i % 2 ? 0.75 : 1.1;
  return { x: Math.cos(a) * 130 * reach, y: Math.sin(a) * 110 * reach, big: i % 3 === 0 };
});

interface Props {
  rewards: Reward[];
  look: GloLook;
  onWear: (reward: Reward) => void;
  onDone: () => void;
}

const RewardReveal = ({ rewards, look, onWear, onDone }: Props) => {
  const [i, setI] = useState(0);
  const [emoteKey, setEmoteKey] = useState(1);
  const primary = useRef<HTMLButtonElement>(null);
  const reward = rewards[i];
  const last = i === rewards.length - 1;
  const rarity = RARITY[reward.kind];

  useEffect(() => {
    primary.current?.focus();
    setEmoteKey((k) => k + 1);
  }, [i]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const next = () => (last ? onDone() : setI((n) => n + 1));
  const wear = () => {
    onWear(reward);
    next();
  };

  // Glo wearing (or doing) the reward
  const shown: GloLook = reward.kind === 'emote' ? look : { ...look, [reward.kind]: reward.id };
  const action = reward.kind === 'emote' ? 'Use when petted' : 'Wear it';

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-[#0b0712]/85 p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reveal-name"
        initial={{ opacity: 0, y: 24, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
        className="relative w-full max-w-sm overflow-hidden rounded-[30px] border border-border bg-surface text-center shadow-[0_40px_120px_-30px_rgba(168,85,247,0.7)]"
      >
        {/* the reward's own glow */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-80" style={{ background: `radial-gradient(ellipse 65% 60% at 50% 38%, ${rarity.glow}, transparent 72%)` }} />

        <AnimatePresence mode="wait">
          <motion.div
            key={reward.id}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -30 }}
            transition={{ duration: 0.25 }}
            className="relative flex flex-col items-center gap-3 px-6 pt-6"
          >
            <p className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] ${rarity.text}`}>
              <Sparkle className="h-3 w-3" /> New {KIND_NAME[reward.kind].toLowerCase()} unlocked
            </p>

            {/* the reveal: a burst, then Glo with it on */}
            <div className="relative grid h-52 w-full place-items-center">
              {BURST.map((b, n) => (
                <motion.span
                  key={n}
                  aria-hidden
                  className={`absolute ${rarity.text}`}
                  initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
                  animate={{ x: b.x, y: b.y, opacity: [0, 1, 0], scale: 1 }}
                  transition={{ duration: 1.1, delay: 0.15 + (n % 4) * 0.03, ease: 'easeOut' }}
                >
                  <Sparkle className={b.big ? 'h-4 w-4' : 'h-2.5 w-2.5'} />
                </motion.span>
              ))}
              <motion.div
                initial={{ scale: 0.3, rotate: -20, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 240, damping: 13, delay: 0.1 }}
              >
                <Glo
                  look={shown}
                  mood="happy"
                  size={180}
                  interactive
                  onPet={() => setEmoteKey((k) => k + 1)}
                  emote={reward.kind === 'emote' ? (reward.id as EmoteId) : null}
                  emoteKey={emoteKey}
                  label={`Your Glo with ${REWARD_NAME[reward.id]}`}
                />
              </motion.div>
              {reward.kind === 'color' && (
                <span
                  aria-hidden
                  className="absolute bottom-2 right-8 h-9 w-9 rounded-full ring-2 ring-white/30"
                  style={{ background: `radial-gradient(circle at 38% 32%, ${PALETTES[reward.id].fill[0]}, ${PALETTES[reward.id].fill[1]} 50%, ${PALETTES[reward.id].fill[2]})` }}
                />
              )}
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <h2 id="reveal-name" className="text-3xl! font-bold! leading-tight! tracking-tight!">
                <span className="text-gradient">{REWARD_NAME[reward.id]}</span>
              </h2>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${rarity.ring} ${rarity.text}`}>
                {rarity.label} {KIND_NAME[reward.kind].toLowerCase()}
              </span>
              <p className="mt-1 text-sm text-muted">{REWARD_ABOUT[reward.id]}</p>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="relative flex flex-col gap-2 px-6 pb-6 pt-5">
          <button ref={primary} type="button" onClick={wear} className="primary-button py-3 text-[1rem] font-semibold hover:primary-gradient-hover">
            {action}
          </button>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">{rewards.length > 1 ? `${i + 1} of ${rewards.length}` : ''}</span>
            <button type="button" onClick={next} className="text-xs font-semibold text-muted hover:text-ink">
              {last ? 'Later' : 'Next'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default RewardReveal
