/** "Pass": an arrow curving up and over, as in moving past this one. */
const PassIcon = ({ className = 'h-4 w-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M4 18v-2a7 7 0 0 1 7-7h9" />
    <path d="M15 4l5 5-5 5" />
  </svg>
);

/** Pass is sky blue: calm, apart from resolve (green/pink), gains (gold) and errors (red). */
export const PASS_STYLE = {
  idle: 'border-[#38bdf8]/45 bg-[#38bdf8]/10 text-[#7dd3fc] hover:border-[#38bdf8]/80 hover:bg-[#38bdf8]/20',
  active: 'border-[#38bdf8]/70 bg-[#38bdf8]/20 text-[#bae6fd]',
  badge: 'bg-[#38bdf8]/15 text-[#7dd3fc] ring-1 ring-[#38bdf8]/35',
};

export default PassIcon
