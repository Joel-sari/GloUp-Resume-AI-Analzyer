import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import Sparkle from '~/components/ui/Sparkle'
import AnimatedNumber from '~/components/ui/AnimatedNumber'
import { canRedoRecheck, useFixProgress } from '~/lib/progress'
import { MAX_REASON, MIN_REASON, recheckFix, useRecheck } from '~/lib/recheck'
import { gloSetback, useGloReaction } from '~/lib/glo/store'

interface RecheckDialogProps {
  resumePath: string;
  /** the resume's text, sent instead of the PDF when there is one */
  resumeText?: string;
  jobTitle?: string;
  jobDescription?: string;
  /** the real score right now (already including any correction) */
  score: number;
}

type Phase = { kind: 'form' } | { kind: 'checking' } | { kind: 'error'; message: string };

const BURST = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  const reach = i % 2 ? 1 : 1.45;
  return { x: Math.cos(a) * 60 * reach, y: Math.sin(a) * 60 * reach, big: i % 3 === 0 };
});

const pts = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`;

/** The AI agreed: gold medal, the points, and the score going up. */
const Agreed = ({ points, score, fresh }: { points: number; score: number; fresh: boolean }) => (
  <div className="relative flex flex-col items-center gap-3 overflow-hidden rounded-3xl border border-[#fbbf24]/40 bg-[radial-gradient(circle_at_50%_20%,rgba(251,191,36,0.22),rgba(244,114,182,0.06)_55%,transparent)] px-5 pb-6 pt-7 text-center">
    <span className="relative flex h-16 w-16 items-center justify-center">
      <motion.span
        className="absolute inset-0 rounded-full bg-gold shadow-[0_0_0_6px_rgba(251,191,36,0.15),0_0_50px_rgba(251,191,36,0.6)]"
        initial={fresh ? { scale: 0, rotate: -40 } : false}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 14 }}
      />
      <motion.svg viewBox="0 0 24 24" fill="none" stroke="#3b1d00" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="relative h-8 w-8">
        <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={fresh ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ delay: 0.3, duration: 0.4 }} />
      </motion.svg>
      {fresh &&
        BURST.map((p, i) => (
          <motion.span
            key={i}
            aria-hidden
            className={`absolute ${p.big ? 'text-[#fde68a]' : 'text-[#f472b6]'}`}
            initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
            animate={{ x: p.x, y: p.y, opacity: [1, 1, 0], scale: p.big ? 1.2 : 0.8, rotate: 120 }}
            transition={{ duration: 1, delay: 0.15, ease: [0.22, 1, 0.36, 1], times: [0, 0.5, 1] }}
          >
            <Sparkle className={p.big ? 'h-4 w-4' : 'h-3 w-3'} />
          </motion.span>
        ))}
    </span>
    <p className="text-gold text-3xl font-extrabold">+{pts(points)} back</p>
    <div className="flex items-baseline gap-3 tabular-nums">
      <span className="text-sm text-muted">Your score</span>
      <span className="text-lg font-bold text-muted">{score - points}</span>
      <span className="text-[#fbbf24]">→</span>
      {fresh ? (
        <AnimatedNumber value={score} from={score - points} className="text-gold text-3xl font-extrabold" />
      ) : (
        <span className="text-gold text-3xl font-extrabold">{score}</span>
      )}
    </div>
    <p className="text-sm text-muted">This fix no longer counts against you.</p>
  </div>
);

/** The AI disagreed: plain and clear, nothing changes. */
const Kept = () => (
  <div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-surface-2/40 px-5 pb-6 pt-7 text-center">
    <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-muted/40 bg-surface-2 text-muted">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
        <path d="M12 3v18M5 7h14M5 7l-3 7a3.5 3.5 0 0 0 6 0L5 7zM19 7l-3 7a3.5 3.5 0 0 0 6 0l-3-7zM8 21h8" />
      </svg>
    </span>
    <p className="text-2xl font-extrabold text-ink">No points change</p>
    <p className="text-sm text-muted">This one stays passed. Fix it in your resume and resolve it to win the points.</p>
  </div>
);

/**
 * "Did the AI get this wrong?": the user explains, the AI rechecks against the
 * resume, and the verdict is saved. One recheck per fix, so a fix that was
 * already rechecked opens straight to its verdict.
 */
const RecheckDialog = ({ resumePath, resumeText, jobTitle, jobDescription, score }: RecheckDialogProps) => {
  const target = useRecheck((s) => s.target);
  const close = useRecheck((s) => s.close);
  const dispute = useFixProgress((s) => (target ? s.disputes[target.key] : undefined));
  const addDispute = useFixProgress((s) => s.addDispute);
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });
  // the verdict just came in (animate it), vs. reopening an old one
  const [fresh, setFresh] = useState(false);

  // open/close the native dialog with the store; start fresh for each fix
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (target && !dialog.open) {
      setReason('');
      setPhase({ kind: 'form' });
      setFresh(false);
      dialog.showModal();
    } else if (!target && dialog.open) {
      dialog.close();
    }
  }, [target]);

  const checking = phase.kind === 'checking';
  const tooShort = reason.trim().length < MIN_REASON;

  // ask the AI, let the code decide, save it (a redo replaces an old-rules loss)
  const run = async (why: string) => {
    if (!target || checking) return;
    setPhase({ kind: 'checking' });
    try {
      const verdict = await recheckFix({ resumePath, resumeText, target, reason: why, jobTitle, jobDescription });
      setFresh(true);
      const saved = addDispute(target.key, { reason: why.trim(), ...verdict, at: Date.now() });
      if (saved) {
        if (verdict.userIsRight) useGloReaction.getState().react('proud', 'Points back!');
        else gloSetback('It stands this time.', 'On to the next one!');
      }
      setPhase(saved ? { kind: 'form' } : { kind: 'error', message: 'This fix was already rechecked.' });
    } catch (err) {
      setPhase({ kind: 'error', message: err instanceof Error ? err.message : 'Something went wrong. Try again.' });
    }
  };
  const submit = () => (tooShort ? undefined : run(reason));
  // an old verdict (the AI decided it alone) that went against you: one redo, same reason
  const canRedo = canRedoRecheck(dispute);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        // Esc: don't walk away from a recheck in progress
        e.preventDefault();
        if (!checking) close();
      }}
      onClick={(e) => e.target === ref.current && !checking && close()}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-[28px] border border-border bg-surface p-0 text-ink shadow-[0_40px_120px_-30px_rgba(168,85,247,0.6)] backdrop:bg-base/70 backdrop:backdrop-blur-sm open:animate-in open:fade-in open:zoom-in-95 open:duration-200"
    >
      {target && (
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Recheck</p>
              <p className="text-lg font-semibold text-ink">
                {dispute ? (dispute.userIsRight ? 'You were right' : 'The AI stands by this one') : 'Did the AI get this wrong?'}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={checking}
              aria-label="Close"
              className="rounded-full border border-border p-2 text-muted transition-colors hover:border-accent/50 hover:text-ink disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          {/* the fix in question (once there's a verdict, it moves under it) */}
          {!dispute && (
          <div className="flex flex-col gap-1 rounded-2xl border border-border bg-surface-2/50 p-4">
            <p className="text-xs font-semibold text-muted">
              {target.categoryLabel} · {target.points} {target.points === 1 ? 'pt' : 'pts'}
            </p>
            <p className="font-semibold text-ink">{target.tip.tip}</p>
            {target.tip.quote && <p className="text-sm italic leading-6 text-muted">“{target.tip.quote}”</p>}
          </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            {dispute && !checking ? (
              <motion.div
                key={`verdict-${dispute.at}`}
                role="status"
                initial={fresh ? { opacity: 0, scale: 0.94, y: 12 } : false}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                className="flex flex-col gap-4"
              >
                {dispute.userIsRight ? <Agreed points={target.points} score={score} fresh={fresh} /> : <Kept />}
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Why</p>
                  <p className="text-sm leading-6 text-ink">{dispute.reply}</p>
                </div>
                <div className="flex flex-col gap-1 border-t border-border pt-3 text-xs text-muted">
                  <p>
                    <span className="font-semibold text-ink">{target.tip.tip}</span> · {target.categoryLabel}
                  </p>
                  <p>
                    You said: <span className="italic">“{dispute.reason}”</span>
                  </p>
                </div>
                {canRedo && (
                  <div className="flex flex-col gap-2 rounded-2xl border border-accent/30 bg-accent/10 p-3.5">
                    <p className="text-sm text-ink">
                      This was decided by our old recheck rules. You get one more look under the new ones, with the same reason.
                    </p>
                    {phase.kind === 'error' && <p role="alert" className="text-sm font-medium text-badge-red-text">{phase.message}</p>}
                    <button
                      type="button"
                      onClick={() => void run(dispute.reason)}
                      className="inline-flex w-fit items-center gap-1.5 rounded-full border border-accent/50 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-accent/15"
                    >
                      <Sparkle className="h-4 w-4 text-accent" /> Recheck with the new rules
                    </button>
                  </div>
                )}
                <button type="button" onClick={close} className="primary-button w-full py-2.5 font-semibold hover:primary-gradient-hover">
                  {dispute.userIsRight ? 'Nice' : 'Got it'}
                </button>
              </motion.div>
            ) : checking ? (
              <motion.div key="checking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center gap-3 py-6" role="status">
                <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-accent/25 border-t-accent motion-reduce:animate-none" />
                <p className="text-sm text-muted">Rechecking against your resume…</p>
              </motion.div>
            ) : (
              <motion.form
                key="form"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <label htmlFor="recheck-reason" className="text-sm font-semibold text-ink">
                  What did it get wrong?
                </label>
                <textarea
                  id="recheck-reason"
                  autoFocus
                  rows={3}
                  maxLength={MAX_REASON}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (phase.kind === 'error') setPhase({ kind: 'form' });
                  }}
                  placeholder="e.g. My Projects section already shows this, or it doesn't apply to an internship."
                  className="resize-none text-sm"
                />
                {phase.kind === 'error' && (
                  <p role="alert" className="text-sm font-medium text-badge-red-text">{phase.message}</p>
                )}
                <p className="text-xs text-muted">One recheck per fix. If the AI agrees, its points count toward your real score.</p>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={close} className="back-button rounded-full px-4 py-2 text-sm font-semibold">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={tooShort}
                    className="primary-button w-fit px-5 py-2 text-sm font-semibold hover:primary-gradient-hover disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Recheck
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      )}
    </dialog>
  );
};

export default RecheckDialog
