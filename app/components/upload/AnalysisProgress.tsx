import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Glo, { type Mood } from "~/components/glo/Glo";
import { lookOf, useGlo } from "~/lib/glo/store";
import type { EmoteId } from "~/lib/glo/rewards";

export interface AnalysisStep {
  key: string;
  label: string;
}

interface AnalysisProgressProps {
  steps: AnalysisStep[];
  currentStep: number; // index into steps; steps.length means all done
  progress: number; // 0-100
  statusText: string;
  error?: string | null;
  onRetry?: () => void;
}

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

// What Glo is up to on each step. The AI step is the long one (10 to 20
// seconds, sometimes more), so Glo cycles through little bits there: a line,
// a face, and a couple of word chips that fly off the page into Glo.
type Bit = { line: string; mood: Mood; chips?: string[] };

const STEP_BITS: Record<string, Bit> = {
  upload: { line: "Got it! Sending it over…", mood: "happy" },
  convert: { line: "Taking a good look…", mood: "curious" },
  preview: { line: "Looking sharp.", mood: "proud" },
  save: { line: "Writing it down…", mood: "idle" },
  finish: { line: "Putting it all together…", mood: "proud" },
};

const AI_BITS: Bit[] = [
  { line: "Reading every bullet…", mood: "curious", chips: ["Experience", "Projects"] },
  { line: "Counting your keywords…", mood: "curious", chips: ["Keywords", "Skills"] },
  { line: "Looking for your wins…", mood: "proud", chips: ["Impact", "Numbers"] },
  { line: "Checking it like a robot would…", mood: "curious", chips: ["ATS", "Format"] },
  { line: "Weighing every word…", mood: "happy", chips: ["Tone", "Clarity"] },
];
// when it runs long, the bits change so it doesn't feel stuck
const LONG_BITS: Bit[] = [
  { line: "Still on it. Good things take a sec.", mood: "happy", chips: ["Tips"] },
  { line: "Double-checking everything…", mood: "curious", chips: ["Details"] },
  { line: "Writing your fixes…", mood: "proud", chips: ["Fixes"] },
];
const BIT_MS = 3200;

// what Glo says as the pets pile up
const PET_LINES: Record<number, string> = {
  1: "Hehe!",
  5: "That tickles!",
  10: "Okay okay, I'm still reading!",
  20: "Best. Break. Ever.",
  35: "You're really good at this.",
  50: "Pet master ✦",
};

const AnalysisProgress = ({ steps, currentStep, progress, statusText, error, onRetry }: AnalysisProgressProps) => {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const isDone = clamped >= 100 && !error;
  const reduced = useReducedMotion();
  const stepKey = steps[Math.min(currentStep, steps.length - 1)]?.key;
  const thinking = stepKey === "analyze" && !error && !isDone;

  const { loaded, record, load } = useGlo();
  useEffect(() => {
    if (!loaded) void load();
  }, []);

  // the AI step's bits, one every few seconds
  const [bit, setBit] = useState(0);
  useEffect(() => {
    setBit(0);
    if (!thinking) return;
    const t = setInterval(() => setBit((b) => b + 1), BIT_MS);
    return () => clearInterval(t);
  }, [thinking]);
  const aiBit = bit < AI_BITS.length ? AI_BITS[bit] : LONG_BITS[(bit - AI_BITS.length) % LONG_BITS.length];

  // petting: hearts, a happy face, your pet emote, and replies as the count climbs
  const [pets, setPets] = useState(0);
  const [hearts, setHearts] = useState<{ id: number; x: number; r: number }[]>([]);
  const [petted, setPetted] = useState<{ line: string | null; key: number } | null>(null);
  const [emote, setEmote] = useState<{ id: EmoteId; key: number } | null>(null);
  const heartId = useRef(0);
  const petTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(petTimer.current), []);
  const pet = () => {
    const n = pets + 1;
    setPets(n);
    const id = ++heartId.current;
    if (!reduced) {
      setHearts((h) => [...h.slice(-7), { id, x: (Math.random() - 0.5) * 70, r: (Math.random() - 0.5) * 40 }]);
      setTimeout(() => setHearts((h) => h.filter((x) => x.id !== id)), 1000);
    }
    const petEmote = record.equipped.emote;
    if (petEmote) setEmote((e) => ({ id: petEmote, key: (e?.key ?? 0) + 1 }));
    // a milestone line stays up while you keep petting
    setPetted((p) => ({ line: PET_LINES[n] ?? p?.line ?? null, key: id }));
    clearTimeout(petTimer.current);
    petTimer.current = setTimeout(() => setPetted(null), petEmote ? 2600 : 1600);
  };

  const scene: Bit = error
    ? { line: "That didn't work. Let's try again.", mood: "sad" }
    : isDone
      ? { line: "Done! Let's see it.", mood: "spin" }
      : thinking
        ? aiBit
        : (STEP_BITS[stepKey ?? ""] ?? { line: "Reading your resume…", mood: "curious" });
  // a pet wins for a moment (not over an error or the finish)
  const busy = !error && !isDone;
  const mood: Mood = busy && petted ? "happy" : scene.mood;
  const line = busy && petted?.line ? petted.line : scene.line;
  const scanning = busy && (thinking || stepKey === "convert");

  return (
    <div className="flex w-full flex-col gap-6 rounded-[27px] bg-surface/90 p-6 sm:p-8">
      {/* Glo, reading along: a mini page being scanned, words flying into Glo; pet it while you wait */}
      <div className="flex flex-col items-center gap-1">
        <div className="relative h-[150px] w-[280px]">
          {/* the page */}
          <motion.div
            aria-hidden
            className="absolute left-3 top-6 flex h-[92px] w-[70px] flex-col gap-1.5 overflow-hidden rounded-lg bg-white/90 p-2 shadow-[0_14px_30px_-12px_rgba(0,0,0,0.8)]"
            animate={reduced ? undefined : { rotate: [-4, -2, -4], y: [0, -3, 0] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
          >
            <span className="h-2 w-8 rounded-full bg-gradient-to-r from-violet to-pink" />
            {[90, 70, 85, 60, 80, 50].map((w, i) => (
              <span key={i} className="h-1 rounded-full bg-[#1a1124]/25" style={{ width: `${w}%` }} />
            ))}
            {scanning && !reduced && (
              <motion.span
                className="absolute inset-x-0 h-4 bg-gradient-to-b from-transparent via-[#c084fc]/55 to-transparent"
                initial={{ top: "-20%" }}
                animate={{ top: ["-20%", "100%"] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
          </motion.div>

          {/* words flying off the page into Glo */}
          {!reduced && (
            <AnimatePresence>
              {busy &&
                thinking &&
                aiBit.chips?.map((chip, i) => (
                  <motion.span
                    key={`${bit}-${chip}`}
                    aria-hidden
                    className="pointer-events-none absolute left-[44px] top-[56px] whitespace-nowrap rounded-full border border-accent/40 bg-surface px-2 py-0.5 text-[10px] font-bold text-ink shadow-lg"
                    initial={{ x: 0, y: 0, opacity: 0, scale: 0.6 }}
                    animate={{ x: [0, 60, 130], y: [0, -40 - i * 14, -6], opacity: [0, 1, 1, 0], scale: [0.6, 1, 0.5] }}
                    transition={{ duration: 1.5, delay: 0.3 + i * 0.45, ease: "easeInOut", times: [0, 0.5, 1] }}
                  >
                    {chip}
                  </motion.span>
                ))}
            </AnimatePresence>
          )}

          {/* Glo: click to pet */}
          <div className="absolute right-6 top-0">
            <Glo
              look={lookOf(record)}
              mood={mood}
              replay={petted?.key ?? 0}
              size={130}
              interactive={busy}
              onPet={pet}
              emote={emote?.id ?? null}
              emoteKey={emote?.key ?? 0}
              label={busy ? "Glo, reading along. Click to pet." : "Glo"}
            />
            {/* hearts */}
            <AnimatePresence>
              {hearts.map((h) => (
                <motion.span
                  key={h.id}
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-6 text-lg text-pink"
                  initial={{ x: 0, y: 0, opacity: 0, scale: 0.4, rotate: 0 }}
                  animate={{ x: h.x, y: -70, opacity: [0, 1, 0], scale: 1.1, rotate: h.r }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.95, ease: "easeOut" }}
                >
                  ♥
                </motion.span>
              ))}
            </AnimatePresence>
            {/* the pet count, once there is one */}
            <AnimatePresence>
              {pets > 0 && busy && (
                <motion.span
                  key="count"
                  className="absolute -right-3 top-1 rounded-full border border-pink/40 bg-surface px-2 py-0.5 text-[11px] font-bold tabular-nums text-pink shadow-lg"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  aria-label={`Petted ${pets} ${pets === 1 ? "time" : "times"}`}
                >
                  <motion.span key={pets} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="inline-block">
                    ♥ {pets}
                  </motion.span>
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div role="status" aria-live="polite" className="min-h-5">
          <AnimatePresence mode="wait">
            <motion.p
              key={line}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="text-sm font-semibold text-muted"
            >
              {line}
            </motion.p>
          </AnimatePresence>
        </div>
        {/* the hint keeps its space when it goes, so the card never jumps */}
        <motion.p
          aria-hidden={!(thinking && pets === 0)}
          initial={{ opacity: 0 }}
          animate={{ opacity: thinking && pets === 0 ? 1 : 0 }}
          transition={{ delay: thinking && pets === 0 ? 2.5 : 0 }}
          className="h-4 text-xs text-muted/80"
        >
          {busy ? "Psst. You can pet me while you wait." : ""}
        </motion.p>
      </div>

      {/* header: status + percentage */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {error ? (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-badge-red text-badge-red-text">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="h-3 w-3">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </span>
          ) : isDone ? (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-badge-green text-badge-green-text">
              <CheckIcon />
            </span>
          ) : (
            <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
          )}
          {/* not text-base: the theme has a color named "base", so that class sets near-black text */}
          <p
            role={error ? "alert" : undefined}
            className={`min-w-0 text-left text-[1rem] font-medium sm:text-lg ${error ? "break-words text-badge-red-text" : "truncate text-ink"}`}
          >
            {error ?? statusText}
          </p>
        </div>
        <motion.span
          key={clamped}
          initial={{ opacity: 0.6, y: 2 }}
          animate={{ opacity: 1, y: 0 }}
          className="shrink-0 text-2xl font-bold tabular-nums text-gradient"
        >
          {clamped}%
        </motion.span>
      </div>

      {/* progress bar */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-surface-2 ring-1 ring-border"
      >
        <motion.div
          className={`h-full rounded-full ${error ? "bg-badge-red-text/70" : "bg-gradient-to-r from-violet via-pink to-orange"}`}
          initial={{ width: 0 }}
          animate={{ width: `${clamped}%` }}
          transition={{ type: "spring", stiffness: 90, damping: 20 }}
        />
        {!error && !isDone && (
          <motion.div
            className="pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/25 to-transparent"
            initial={{ x: "-100%" }}
            animate={{ x: "calc(100% + 24rem)" }}
            transition={{ repeat: Infinity, duration: 1.8, ease: "linear" }}
          />
        )}
      </div>

      {/* step list */}
      <ol className="grid gap-2 text-left sm:grid-cols-2">
        {steps.map((step, i) => {
          const state = error && i === currentStep
            ? "error"
            : i < currentStep || isDone
              ? "done"
              : i === currentStep
                ? "active"
                : "pending";

          return (
            <li
              key={step.key}
              className={`flex items-center gap-3 rounded-2xl border px-3 py-2 transition-colors ${
                state === "active"
                  ? "border-accent/40 bg-accent/10"
                  : state === "error"
                    ? "border-badge-red-text/40 bg-badge-red"
                    : "border-border bg-surface/60"
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  state === "done"
                    ? "bg-gradient-to-br from-violet to-pink text-white"
                    : state === "active"
                      ? "border-2 border-accent/30 border-t-accent animate-spin"
                      : state === "error"
                        ? "bg-badge-red-text/80 text-white"
                        : "border border-border text-muted"
                }`}
              >
                {state === "done" ? <CheckIcon /> : state === "active" || state === "error" ? "" : i + 1}
              </span>
              <span className={`text-sm ${state === "pending" ? "text-muted" : "text-ink"}`}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>

      {!error && !isDone && (
        <p className="text-center text-xs text-muted">
          The AI step usually takes 10 to 20 seconds.
        </p>
      )}

      {error && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="primary-button py-3 font-semibold hover:primary-gradient-hover"
        >
          Try again
        </button>
      )}
    </div>
  );
};

export default AnalysisProgress;
