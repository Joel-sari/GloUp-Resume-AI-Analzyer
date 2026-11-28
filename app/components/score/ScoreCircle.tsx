import { useId } from "react";
import { motion } from "motion/react";
import AnimatedNumber from "~/components/ui/AnimatedNumber";

const clamp = (n: number) => Math.min(Math.max(n, 0), 100);

interface ScoreCircleProps {
  score: number;
  size?: number;
  /** where resolved fixes are taking the score: drawn as a glowing gold arc past the real one */
  projected?: number;
}

const ScoreCircle = ({ score = 75, size = 100, projected }: ScoreCircleProps) => {
  const radius = 40;
  const stroke = 8;
  const normalizedRadius = radius - stroke / 2;
  const circumference = 2 * Math.PI * normalizedRadius;
  const offsetFor = (value: number) => circumference * (1 - clamp(value) / 100);
  const strokeDashoffset = offsetFor(score);
  // Several circles can be on one page; each needs its own gradient id.
  const gradientId = `score-grad-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const rising = projected !== undefined && projected > score;
  // the tip of the projected arc (the svg is turned -90°, so 0 is 12 o'clock on screen)
  const angle = (clamp(projected ?? 0) / 100) * Math.PI * 2;
  const tip = { cx: 50 + normalizedRadius * Math.cos(angle), cy: 50 + normalizedRadius * Math.sin(angle) };

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        height="100%"
        width="100%"
        viewBox="0 0 100 100"
        className="-rotate-90 transform overflow-visible"
      >
        <circle
          cx="50"
          cy="50"
          r={normalizedRadius}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={stroke}
          fill="transparent"
        />
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7c3aed" />
            <stop offset="55%" stopColor="#ec4899" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <linearGradient id={`${gradientId}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="50%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f472b6" />
          </linearGradient>
        </defs>

        {/* projected: a breathing gold arc under the real one, so only the gained part shows */}
        {rising && (
          <motion.circle
            cx="50"
            cy="50"
            r={normalizedRadius}
            stroke={`url(#${gradientId}-gold)`}
            strokeWidth={stroke}
            fill="transparent"
            strokeDasharray={circumference}
            strokeLinecap="round"
            initial={{ strokeDashoffset, opacity: 0.9 }}
            animate={{ strokeDashoffset: offsetFor(projected), opacity: [0.65, 1, 0.65] }}
            transition={{
              strokeDashoffset: { type: "spring", stiffness: 90, damping: 18 },
              opacity: { duration: 2.2, repeat: Infinity, ease: "easeInOut" },
            }}
            style={{ filter: "drop-shadow(0 0 5px rgba(251,191,36,0.75))" }}
          />
        )}

        {/* fills from empty the first time it scrolls into view */}
        <motion.circle
          cx="50"
          cy="50"
          r={normalizedRadius}
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          fill="transparent"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          whileInView={{ strokeDashoffset }}
          viewport={{ once: true }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          strokeLinecap="round"
          style={{ filter: "drop-shadow(0 0 6px rgba(236,72,153,0.45))" }}
        />

        {/* a star twinkling at the tip of where you're headed */}
        {rising && (
          <motion.circle
            fill="#fffbeb"
            initial={false}
            animate={{ cx: tip.cx, cy: tip.cy, r: [1.8, 3.2, 1.8], opacity: [0.7, 1, 0.7] }}
            transition={{
              cx: { type: "spring", stiffness: 90, damping: 18 },
              cy: { type: "spring", stiffness: 90, damping: 18 },
              r: { duration: 1.6, repeat: Infinity, ease: "easeInOut" },
              opacity: { duration: 1.6, repeat: Infinity, ease: "easeInOut" },
            }}
            style={{ filter: "drop-shadow(0 0 4px #fde68a) drop-shadow(0 0 8px rgba(251,191,36,0.8))" }}
          />
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <AnimatedNumber
          value={score}
          className={`font-bold leading-none text-ink ${size < 80 ? "text-[1rem]" : "text-lg"}`}
        />
        {/* "/ 100" only fits on the bigger rings */}
        {size >= 80 && (
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">
            / 100
          </span>
        )}
      </div>
    </div>
  );
};

export default ScoreCircle;
