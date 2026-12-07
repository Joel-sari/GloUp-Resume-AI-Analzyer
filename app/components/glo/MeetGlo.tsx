import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import Glo, { type Mood } from '~/components/glo/Glo'
import Sparkle from '~/components/ui/Sparkle'
import { lookOf, useGlo } from '~/lib/glo/store'
import { REWARD_NAME, tierOf, type EmoteId, type FormId } from '~/lib/glo/rewards'

// The one-time welcome: Spark hatches, says hi, explains how it grows, and
// teases the forms it can become (as silhouettes). Shown on the dashboard the
// first time; remembered on the account (Glo's record), so it never repeats.

const LATER: FormId[] = ['glo', 'nova', 'constellation'];

const STEPS = [
  { title: "Hi! I'm your Glo.", body: `I'm a tiny ${REWARD_NAME.spark} for now. I grow when your resume does.` },
  { title: 'Help me grow', body: 'Land fixes, win back points and raise your score. Every bit of real progress gives me XP.' },
  { title: 'Who will I become?', body: 'Enough XP and I evolve. Colors, accessories and emotes unlock along the way too.' },
];

const MeetGlo = ({ hasResumes, onDone }: { hasResumes: boolean; onDone: () => void }) => {
  const { record } = useGlo();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [mood, setMood] = useState<Mood>('happy');
  const [replay, setReplay] = useState(0);
  const [emote, setEmote] = useState<{ id: EmoteId; key: number } | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const look = lookOf(record);
  const last = step === STEPS.length - 1;

  // hatch, then wave hello
  useEffect(() => {
    const t = setTimeout(() => setEmote({ id: 'wave', key: 1 }), 900);
    return () => clearTimeout(t);
  }, []);
  // each step: a fitting face, and focus on the main button
  useEffect(() => {
    setMood((['happy', 'proud', 'curious'] as Mood[])[step]);
    setReplay((r) => r + 1);
    primary.current?.focus();
  }, [step]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const next = () => {
    if (!last) return setStep((s) => s + 1);
    onDone();
    if (!hasResumes) navigate('/upload');
  };

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-[#0b0712]/80 p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="meet-glo-title"
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className="w-full max-w-md rounded-[30px] bg-gradient-to-br from-violet/60 via-pink/40 to-orange/40 p-px shadow-[0_40px_120px_-30px_rgba(168,85,247,0.7)]"
      >
        <div className="relative flex flex-col items-center gap-5 overflow-hidden rounded-[29px] bg-surface px-6 pb-6 pt-8 text-center sm:px-8">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_60%_70%_at_50%_30%,rgba(236,72,153,0.22),transparent_70%)]" />

          {/* the stage: Spark hatching, then the forms it can become */}
          <div className="relative grid h-44 w-full place-items-center">
            <AnimatePresence mode="wait">
              {step < 2 ? (
                <motion.div key="spark" className="relative" exit={{ opacity: 0, scale: 0.9 }}>
                  {/* the hatch: a flash ring and a burst of sparkles */}
                  <motion.span
                    aria-hidden
                    className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#fde68a]"
                    initial={{ scale: 0.2, opacity: 0.9 }}
                    animate={{ scale: 1.6, opacity: 0 }}
                    transition={{ duration: 0.9, delay: 0.25, ease: 'easeOut' }}
                  />
                  {[0, 60, 120, 180, 240, 300].map((deg, i) => (
                    <motion.span
                      key={deg}
                      aria-hidden
                      className="absolute left-1/2 top-1/2 text-[#fde68a]"
                      initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
                      animate={{ x: Math.cos((deg * Math.PI) / 180) * 90, y: Math.sin((deg * Math.PI) / 180) * 70, opacity: [0, 1, 0], scale: 1 }}
                      transition={{ duration: 1, delay: 0.3 + i * 0.03, ease: 'easeOut' }}
                    >
                      <Sparkle className={i % 2 ? 'h-3 w-3' : 'h-4 w-4'} />
                    </motion.span>
                  ))}
                  <motion.div
                    initial={{ scale: 0, rotate: -25 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 13, delay: 0.2 }}
                  >
                    <Glo
                      look={look}
                      mood={mood}
                      replay={replay}
                      size={150}
                      interactive
                      onPet={() => setEmote((e) => ({ id: 'wave', key: (e?.key ?? 0) + 1 }))}
                      emote={emote?.id ?? null}
                      emoteKey={emote?.key ?? 0}
                      label={`${REWARD_NAME[look.form]}, your Glo. Click to pet.`}
                    />
                  </motion.div>
                  {/* step 2: what earns XP */}
                  <AnimatePresence>
                    {step === 1 &&
                      ['+30 XP fix landed', '+10 XP per point'].map((chip, i) => (
                        <motion.span
                          key={chip}
                          className={`absolute whitespace-nowrap rounded-full border border-[#fbbf24]/50 bg-surface px-2.5 py-1 text-xs font-bold text-gold shadow-[0_10px_30px_-10px_rgba(251,191,36,0.6)] ${
                            i ? '-right-24 bottom-6' : '-left-24 top-6'
                          }`}
                          initial={{ opacity: 0, y: 10, scale: 0.8 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ type: 'spring', stiffness: 320, damping: 20, delay: 0.15 + i * 0.25 }}
                        >
                          {chip}
                        </motion.span>
                      ))}
                  </AnimatePresence>
                </motion.div>
              ) : (
                <motion.ol
                  key="forms"
                  aria-label="Forms to unlock"
                  className="flex items-end justify-center gap-1 sm:gap-2"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  <li className="flex flex-col items-center gap-1">
                    <Glo look={look} mood="happy" size={84} label={`${REWARD_NAME[look.form]}, you now`} />
                    <span className="text-[11px] font-bold text-ink">You now</span>
                  </li>
                  {LATER.map((form, i) => (
                    <motion.li
                      key={form}
                      className="flex flex-col items-center gap-1"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 + i * 0.15 }}
                    >
                      <span className="opacity-80">
                        <Glo still silhouette look={{ ...look, form }} size={72 + i * 6} label={`A mystery form, Tier ${tierOf('form', form)}`} />
                      </span>
                      <span className="text-[11px] font-semibold text-muted">Tier {tierOf('form', form)}</span>
                    </motion.li>
                  ))}
                </motion.ol>
              )}
            </AnimatePresence>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="relative flex min-h-[6.5rem] flex-col gap-2"
            >
              <h2 id="meet-glo-title" className="text-2xl! font-bold! text-ink! sm:text-3xl!">
                {step === 0 ? (
                  <>
                    Hi! I'm your <span className="text-gradient">Glo</span>.
                  </>
                ) : (
                  STEPS[step].title
                )}
              </h2>
              <p className="text-sm leading-6 text-muted">{STEPS[step].body}</p>
              {last && <p className="text-xs text-muted">I'll hang out in the corner. Drag me to either side.</p>}
            </motion.div>
          </AnimatePresence>

          <div className="relative flex w-full flex-col items-center gap-3">
            <button ref={primary} type="button" onClick={next} className="primary-button py-3 text-[1rem] font-semibold hover:primary-gradient-hover">
              {!last ? 'Next' : hasResumes ? "Let's go" : 'Upload my first resume'}
            </button>
            <div className="flex w-full items-center justify-between">
              <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
                {STEPS.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-5 primary-gradient' : 'w-1.5 bg-border'}`} />
                ))}
              </div>
              <button type="button" onClick={onDone} className="text-xs font-semibold text-muted hover:text-ink">
                {last && !hasResumes ? 'Look around first' : 'Skip'}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default MeetGlo
