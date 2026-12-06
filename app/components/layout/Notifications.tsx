import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import Glo from '~/components/glo/Glo'
import { lookOf, useGlo } from '~/lib/glo/store'
import { FREE_TIER_CAP, TIERS, REWARD_NAME } from '~/lib/glo/rewards'

// The navbar's inbox: a bell with a count, a dropdown of messages, and a toast
// when something new arrives while you're using the app. Messages are worked
// out from the app's state (nothing to store or mark read): today, Glo rewards
// waiting to be claimed. Add more sources to useMessages.

interface Message {
  id: string;
  title: string;
  body: string;
  href: string;
}

function useMessages(): { messages: Message[]; claimable: number } {
  const { loaded, record, tier } = useGlo();
  if (!loaded) return { messages: [], claimable: 0 };
  const waiting = TIERS.filter((t) => t.tier <= tier && t.tier <= FREE_TIER_CAP && !record.claimed.includes(t.tier));
  const messages: Message[] = [];
  if (waiting.length) {
    const names = waiting.flatMap((t) => t.rewards.map((r) => REWARD_NAME[r.id]));
    messages.push({
      id: 'glo-claims',
      title: `${waiting.length} Glo ${waiting.length === 1 ? 'reward' : 'rewards'} to claim`,
      body: `You reached Tier ${tier}. Waiting: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`,
      href: '/rewards',
    });
  }
  return { messages, claimable: waiting.length };
}

const BellIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]" aria-hidden>
    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

const Notifications = () => {
  const { loaded, record, load } = useGlo();
  const { messages, claimable } = useMessages();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const before = useRef<number | null>(null);
  const location = useLocation();

  useEffect(() => {
    if (!loaded) void load();
  }, []);
  useEffect(() => setOpen(false), [location.pathname]);

  // something new to claim while you're here: a short toast (not on load, not on the Glo tab)
  useEffect(() => {
    if (!loaded) return;
    if (before.current !== null && claimable > before.current && location.pathname !== '/rewards') {
      setToast(claimable - before.current === 1 ? 'New Glo reward to claim' : `${claimable - before.current} new Glo rewards to claim`);
      const t = setTimeout(() => setToast(null), 5000);
      before.current = claimable;
      return () => clearTimeout(t);
    }
    before.current = claimable;
  }, [loaded, claimable]);

  // close on Escape or a click outside
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const count = messages.length ? claimable : 0;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={count ? `Notifications: ${count} new` : 'Notifications'}
        className="relative grid h-9 w-9 place-items-center rounded-full border border-border text-muted transition-colors hover:border-accent/50 hover:text-ink"
      >
        <BellIcon />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gold px-1 text-[10px] font-extrabold tabular-nums text-[#3b1d00] shadow-[0_0_10px_rgba(251,191,36,0.7)]">
            {count}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full z-50 mt-3 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)]"
          >
            <p className="border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">Notifications</p>
            {messages.length ? (
              <ul>
                {messages.map((m) => (
                  <li key={m.id}>
                    <Link to={m.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/70">
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#fbbf24]/10 ring-1 ring-[#fbbf24]/30">
                        <Glo still size={40} look={lookOf(record)} mood="happy" label="" />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-bold text-ink">{m.title}</span>
                        <span className="truncate text-xs text-muted">{m.body}</span>
                      </span>
                      <span aria-hidden className="ml-auto text-accent">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted">You're all caught up.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* a new reward while you're browsing */}
      <AnimatePresence>
        {toast && !open && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute right-0 top-full z-50 mt-3 whitespace-nowrap"
          >
            <Link
              to="/rewards"
              className="flex items-center gap-2 rounded-full border border-[#fbbf24]/50 bg-surface py-1.5 pl-2 pr-3.5 text-sm font-bold text-ink shadow-[0_16px_40px_-14px_rgba(251,191,36,0.6)]"
            >
              <Glo still size={26} look={lookOf(record)} mood="happy" label="" />
              <span className="text-gold">{toast}</span>
              <span aria-hidden className="text-accent">→</span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Notifications
