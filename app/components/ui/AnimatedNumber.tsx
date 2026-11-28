import { useEffect, useRef } from "react";
import { motion, useInView, useMotionValue, useSpring, useTransform } from "motion/react";

/** Counts up from `from` (default 0) to `value` the first time it scrolls into view, then follows changes. */
const AnimatedNumber = ({ value, from = 0, className }: { value: number; from?: number; className?: string }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const raw = useMotionValue(from);
  const spring = useSpring(raw, { stiffness: 70, damping: 20 });
  const rounded = useTransform(spring, (v) => Math.round(v));

  useEffect(() => {
    if (inView) raw.set(value);
  }, [inView, value, raw]);

  return (
    <motion.span ref={ref} className={className}>
      {rounded}
    </motion.span>
  );
};

export default AnimatedNumber;
