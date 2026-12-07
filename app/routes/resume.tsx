import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import ATS from '~/components/review/ATS';
import Details from '~/components/review/Details';
import Summary from '~/components/review/Summary';
import Navbar from '~/components/layout/Navbar';
import Footer from '~/components/layout/Footer';
import AuroraBackground from '~/components/layout/AuroraBackground';
import ScoreCircle from '~/components/score/ScoreCircle';
import ProjectionCard from '~/components/score/ProjectionCard';
import PointsBreakdown from '~/components/review/PointsBreakdown';
import RecheckDialog from '~/components/review/RecheckDialog';
import CompareCard from '~/components/review/CompareCard';
import FixDeck from '~/components/review/FixDeck';
import JobMatch from '~/components/review/JobMatch';
import QuickChecks from '~/components/review/QuickChecks';
import { PreviewSkeleton, ResumePreview } from '~/components/review/ResumePreview';
import ReviewEmptyState from '~/components/review/ReviewEmptyState';
import TargetRole from '~/components/review/TargetRole';
import { usePuterStore } from '~/lib/puter';
import { normalizeFeedback } from '~/lib/feedback';
import { verdictFor } from '~/lib/score';
import { countFixes, useFixProgress } from '~/lib/progress';
import { computePoints } from '~/lib/points';
import { useRecheck } from '~/lib/recheck';
import { extractPdfText, MAX_RESUME_TEXT } from '~/lib/resumeChecks';
import { useCardSpotlight } from '~/lib/useCardSpotlight';
import VersionBar, { type VersionEntry } from '~/components/review/VersionBar';
import { listResumes } from '~/lib/resumes';
import { groupVersions } from '~/lib/versions';
import { summarizeRevision, type SummaryBucket } from '~/lib/revision';
import { ReadOnlyContext } from '~/lib/readOnly';
import GloCompanion from '~/components/glo/GloCompanion';
import { gloSetback, useGloReaction } from '~/lib/glo/store';
import { changeOf } from '~/lib/revision';


export const meta = () => ([
  {title: 'GloUp | Review'},
  {name: 'description', content: 'Detailed overview of your resume'},
])

// loading  → still fetching from kv / fs
// ready    → feedback is here, show everything
// incomplete → record exists but the analysis never finished (feedback is null)
// missing  → no record for this id, or the files could not be read
type Status = 'loading' | 'ready' | 'incomplete' | 'missing';

const fadeUp = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
});

const BackIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
    <path d="M15 18l-6-6 6-6" />
  </svg>
);

type TabKey = 'fixes' | 'breakdown' | 'ats' | 'fit';

const Resume = () => {

  const { auth, isLoading, fs, kv } = usePuterStore();
  // declared before the effects so it exists when their dependency arrays are read
  const { id } = useParams();
  const navigate = useNavigate()

  const [imageUrl, setImageUrl] = useState('');
  const [resumeUrl, setResumeUrl] = useState("");
  // the PDF's place in Puter storage, which a recheck attaches for the AI to re-read
  const [resumePath, setResumePath] = useState("");
  // the PDF's text, for rechecks (saved at upload; read from the PDF for older analyses)
  const [resumeText, setResumeText] = useState<string | undefined>();
  // set when this is a revised version; the earlier version may have been deleted since
  const [revision, setRevision] = useState<ResumeRevision | undefined>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [job, setJob] = useState<Pick<Resume, "companyName" | "jobTitle" | "jobDescription" | "jobUrl">>({});
  const [checks, setChecks] = useState<ResumeChecks | undefined>();
  const [status, setStatus] = useState<Status>('loading');
  const [tab, setTab] = useState<TabKey>('fixes');
  const tabBarRef = useRef<HTMLDivElement>(null);
  // every version of this resume for this job, and the newest finished one
  const [versions, setVersions] = useState<{ list: VersionEntry[]; latest: VersionEntry } | null>(null);
  // "still there" / "new" on the results card open the deck at that card
  const [jumpRequest, setJumpRequest] = useState<{ bucket: SummaryBucket; at: number } | null>(null);

  // glow on whichever card the cursor is over (see app.css .review-card)
  useCardSpotlight();

  // Links like #feedback-content (score breakdown rows) point at sections
  // that may live in another tab: switch to it, then scroll there once the
  // panel has swapped in.
  useEffect(() => {
    const onHash = () => {
      const target = decodeURIComponent(window.location.hash.slice(1));
      if (!target.startsWith('feedback-')) return;
      setTab(target === 'feedback-ATS' ? 'ats' : 'breakdown');
      setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // open a tab, then scroll to a section inside it once the panel has swapped in
  // "Start fixing": bring the flash cards into view, flash a ring so it's clear
  // where you landed, and focus the deck so Space / R / S work right away
  const startFixing = () => {
    const wasOpen = tab === 'fixes';
    setTab('fixes');
    setTimeout(() => {
      const deck = document.getElementById('fix-deck');
      if (!deck) return;
      deck.scrollIntoView({ behavior: 'smooth', block: 'center' });
      deck.focus({ preventScroll: true });
      deck.classList.remove('deck-arrive');
      void deck.offsetWidth; // restart the animation if it's clicked again
      deck.classList.add('deck-arrive');
    }, wasOpen ? 0 : 350);
  };

  const showSection = (next: TabKey, sectionId: string) => {
    selectTab(next);
    setTimeout(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
  };

  const selectTab = (next: TabKey) => {
    setTab(next);
    // if the tab bar has scrolled off the top, bring it back so the new panel starts in view
    const bar = tabBarRef.current;
    if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };


  // not signed in → send to auth, then come back to this resume
  useEffect(() => {
    if (!isLoading && !auth.isAuthenticated) navigate(`/auth?next=/resume/${id}`);
  }, [isLoading, auth.isAuthenticated, id, navigate]);

  // this is where we will get the data as this page is loaded
  useEffect(() => {
    // wait until puter is ready before touching kv / fs
    if (isLoading || !id) return;

    // if the user leaves (or the id changes) mid-load, ignore late results
    let cancelled = false;
    const objectUrls: string[] = [];

    // we will use the key value storage to get our information
    const loadResume = async () => {
      setStatus('loading');
      const stored = await kv.get(`resume:${id}`);
      if (cancelled) return;
      if (!stored) return setStatus('missing');

      const data = JSON.parse(stored);
      setJob({ companyName: data.companyName, jobTitle: data.jobTitle, jobDescription: data.jobDescription, jobUrl: data.jobUrl });
      setChecks(data.checks);
      setResumePath(data.resumePath);
      setResumeText(data.resumeText);
      setRevision(data.revision);

      // the PDF and the preview image download together, not one after the other
      // (the preview is only for the UI, so a missing one isn't fatal)
      const [resumeBlob, imageBlob] = await Promise.all([
        fs.read(data.resumePath),
        fs.read(data.imagePath).catch(() => undefined),
      ]);
      if (cancelled) return;
      if (!resumeBlob) return setStatus('missing');

      const pdfBlob = new Blob([resumeBlob], { type: 'application/pdf'})
      // older analyses didn't save the text: read it once, in the background,
      // and save it so later visits skip this (and rechecks can send text)
      if (!data.resumeText) {
        extractPdfText(new File([pdfBlob], 'resume.pdf', { type: 'application/pdf' }))
          .then(async (t) => {
            if (!t?.text) return;
            const text = t.text.slice(0, MAX_RESUME_TEXT);
            if (!cancelled) setResumeText(text);
            // re-read so a newer save of the record isn't overwritten
            const latest = await kv.get(`resume:${id}`);
            if (latest) await kv.set(`resume:${id}`, JSON.stringify({ ...JSON.parse(latest), resumeText: text }));
          })
          .catch(() => {});
      }
      const pdfUrl = URL.createObjectURL(pdfBlob);
      objectUrls.push(pdfUrl);
      // setting the state
      setResumeUrl(pdfUrl)

      if (imageBlob) {
        const imgUrl = URL.createObjectURL(imageBlob);
        objectUrls.push(imgUrl);
        setImageUrl(imgUrl)
      }

      //finally set loaded data into feedback state
      // normalize so older records (and odd model output) can't break the UI
      const fb = normalizeFeedback(data.feedback);
      if (!fb) return setStatus('incomplete');
      setFeedback(fb)
      setStatus('ready');
    };

    loadResume().catch((err) => {
      console.error(err);
      if (!cancelled) setStatus('missing');
    });

    // free the blob URLs when leaving the page
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [id, isLoading]);

  // the other versions, for the History list and to know if this one is the latest
  // (in the background: the page doesn't wait for it)
  useEffect(() => {
    if (isLoading || !auth.isAuthenticated || !id) return;
    let cancelled = false;
    // the old list stays up while switching versions, so the switcher can slide to the new one
    listResumes()
      .then((all) => {
        const group = groupVersions(all).find((g) => g.versions.some((v) => v.id === id));
        if (cancelled) return;
        if (!group || group.versions.length < 2) return setVersions(null);
        const entry = (r: Resume): VersionEntry => ({ id: r.id, version: r.revision?.version ?? 1 });
        setVersions({ list: group.versions.map(entry), latest: entry(group.latest) });
      })
      .catch((err) => console.error('Could not load the other versions', err));
    return () => {
      cancelled = true;
    };
  }, [id, isLoading, auth.isAuthenticated]);

  // which fixes the user has resolved or ignored (saved per resume)
  useEffect(() => {
    if (isLoading || !auth.isAuthenticated || !id) return;
    void useFixProgress.getState().load(id);
  }, [id, isLoading, auth.isAuthenticated]);
  // a recheck dialog left open shouldn't follow you to another resume
  useEffect(() => () => useRecheck.getState().close(), [id]);
  const statuses = useFixProgress((s) => s.statuses);
  const disputes = useFixProgress((s) => s.disputes);

  const openFixes = feedback ? countFixes(feedback, statuses).open : 0;
  const points = feedback ? computePoints(feedback, statuses, disputes) : null;
  // the real score includes points from rechecks the user won
  const verdict = points ? verdictFor(points.current) : null;
  const hasJob = Boolean(job.jobTitle?.trim() || job.jobDescription?.trim());

  // an older version (a newer one exists): its fixes are view only, and
  // "Upload revised version" continues from the newest
  const readOnly = versions && versions.latest.id !== id ? { latestVersion: versions.latest.version, latestHref: `/resume/${versions.latest.id}` } : null;
  const reviseHref = `/upload?revise=${versions?.latest.id ?? id}`;
  const summary = feedback && revision ? summarizeRevision(feedback, revision.history) : null;
  // a new version that scored higher: Glo cheers, once per version
  const gain = revision && points ? points.current - revision.previous.score : 0;
  const change = revision && points ? changeOf(revision.previous.score, points.current) : null;
  useEffect(() => {
    if (status !== 'ready' || !id || !revision || (change !== 'up' && change !== 'down')) return;
    const key = `glo-cheered-${id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      // private mode: cheer anyway
    }
    const t = setTimeout(
      () =>
        change === 'up'
          ? useGloReaction.getState().react('spin', `Up ${gain} since V${revision.previous.version}!`)
          : gloSetback(`Down ${-gain} from V${revision.previous.version}.`, "We'll win it back!"),
      900,
    );
    return () => clearTimeout(t);
  }, [status, change, id]);

  const jumpTo = (bucket: SummaryBucket) => {
    setJumpRequest({ bucket, at: Date.now() });
    startFixing();
  };

  const missingReqs = feedback?.requirements?.filter((r) => r.status === 'missing').length ?? 0;
  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'fixes', label: 'Fixes', count: openFixes },
    { key: 'breakdown', label: 'Breakdown' },
    { key: 'ats', label: 'ATS' },
    ...(feedback?.requirements?.length ? [{ key: 'fit' as const, label: 'Role fit', count: missingReqs || undefined }] : []),
  ];

  return (
    <MotionConfig reducedMotion="user">
      <ReadOnlyContext.Provider value={readOnly}>
      <main className="relative overflow-clip bg-[url('/images/bg-main-gloup.webp')] bg-cover">
        <AuroraBackground />

        <div className="relative flex min-h-screen flex-col">
          <Navbar />

          <div className="mx-auto w-full max-w-[1400px] px-4 pb-20 pt-8 sm:px-8">
            {/* top bar */}
            <motion.div {...fadeUp(0)} className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Link to="/" className="back-button rounded-full px-4 py-2 text-sm font-semibold">
                  <BackIcon />
                  Back to dashboard
                </Link>
                {/* more than one version: V1 · V2 · V3 */}
                {versions && id && versions.list.some((v) => v.id === id) && <VersionBar versions={versions.list} currentId={id} />}
              </div>
              <div className="flex flex-wrap items-center gap-2">
              {status === 'ready' && (
                <Link
                  to={reviseHref}
                  aria-label="Upload revised version"
                  title="Upload revised version"
                  className="back-button rounded-full p-2.5"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden>
                    <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
                  </svg>
                </Link>
              )}
              {resumeUrl && (
                <a
                  href={resumeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="back-button rounded-full px-4 py-2 text-sm font-semibold"
                >
                  Open PDF ↗
                </a>
              )}
              </div>
            </motion.div>

            {status === 'missing' ? (
              <ReviewEmptyState
                title="We couldn't find this resume"
                body="The link may be wrong, or the resume was deleted. Head back to your dashboard or run a fresh analysis."
              />
            ) : (
              <>
                {/* header: the job this resume was scored against is the headline */}
                <motion.div {...fadeUp(0.05)} className="mt-8 max-w-full">
                  <TargetRole jobTitle={job.jobTitle} companyName={job.companyName} jobDescription={job.jobDescription} jobUrl={job.jobUrl} />
                </motion.div>

                {/*
                  Desktop: left = the result (score + resume, sticky), right = the work (tabs).
                  Mobile: the left wrapper dissolves (display: contents) so the order
                  becomes score → tabs → resume.
                */}
                <div className="mt-8 flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-12">
                  <aside className="max-lg:contents lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-6">
                    <AnimatePresence>
                      {status === 'ready' && feedback && verdict && (
                        <motion.div
                          key="score"
                          className="max-lg:order-1"
                          initial={{ opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                        >
                          {/* score card, with a slowly rotating gradient ring */}
                          <div className="conic-ring rounded-[28px] p-[1.5px] shadow-[0_30px_90px_-30px_rgba(168,85,247,0.7)]">
                            <div className="flex flex-col items-center gap-4 rounded-[26.5px] bg-surface/95 p-5 sm:flex-row sm:gap-5">
                              <ScoreCircle score={points!.current} projected={points?.wonBack ? points.projected : undefined} />
                              <div className="flex flex-1 flex-col gap-1.5 text-center sm:text-left">
                                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Overall score</span>
                                <span className={`text-2xl font-bold ${verdict.text}`}>{verdict.label}</span>
                                {points!.corrected > 0 && (
                                  <span className="text-xs font-semibold text-[#fcd34d]">Includes +{points!.corrected} from corrections</span>
                                )}
                                {/* the AI's personal one-liner when we have it (v2), else the generic band text */}
                                <span className={`text-sm leading-6 ${feedback.headline ? 'text-ink' : 'text-muted'}`}>
                                  {feedback.headline ?? verdict.blurb}
                                </span>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* the resume itself; sized to fit under the score card on desktop */}
                    <div className="max-lg:order-3 max-lg:mt-6">
                      <AnimatePresence mode="wait">
                        {imageUrl && resumeUrl ? (
                          <ResumePreview key="preview" imageUrl={imageUrl} resumeUrl={resumeUrl} />
                        ) : (
                          <motion.div key="skeleton" exit={{ opacity: 0 }}>
                            <PreviewSkeleton />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </aside>

                  {/* right: the review itself */}
                  <section className="flex flex-col gap-6 max-lg:order-2">
                    <AnimatePresence mode="wait">
                      {status === 'ready' && feedback && verdict ? (
                        <motion.div
                          key="review"
                          className="flex flex-col gap-6"
                          initial={{ opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
                        >
                          {points && (
                            <ProjectionCard
                              reviseHref={reviseHref}
                              summary={points}
                              hasJob={hasJob}
                              onOpenClick={() => selectTab('fixes')}
                              onGapsClick={() => showSection('breakdown', 'points-gaps')}
                              onStartFixing={startFixing}
                              since={revision ? { version: revision.previous.version, score: revision.previous.score } : undefined}
                            >
                              {revision && feedback && (
                                <CompareCard revision={revision} current={points.current} feedback={feedback} summary={summary} onJump={jumpTo} />
                              )}
                            </ProjectionCard>
                          )}

                          {/* tab bar: sticks to the top while you scroll a panel */}
                          <div ref={tabBarRef} className="sticky top-20 z-30 scroll-mt-24">
                            <div role="tablist" aria-label="Review sections" className="flex gap-1 overflow-x-auto rounded-full border border-border bg-surface p-1 shadow-[0_16px_40px_-20px_rgba(0,0,0,0.9)]">
                              {tabs.map((t) => {
                                const active = tab === t.key;
                                return (
                                  <button
                                    key={t.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => selectTab(t.key)}
                                    className={`relative flex flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-colors ${active ? 'text-white' : 'text-muted hover:text-ink'}`}
                                  >
                                    {active && (
                                      <motion.span
                                        layoutId="review-tab-pill"
                                        className="absolute inset-0 rounded-full primary-gradient"
                                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                                      />
                                    )}
                                    <span className="relative">{t.label}</span>
                                    {t.count !== undefined && t.count > 0 && (
                                      <span className={`relative rounded-full px-1.5 text-xs ${active ? 'bg-white/20' : 'bg-surface-2'}`}>{t.count}</span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* the active panel; switching fades one out and the next in (no blur: filtering a tall panel is slow in Safari) */}
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                              key={tab}
                              role="tabpanel"
                              className="flex flex-col gap-6"
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -10 }}
                              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                            >
                              {tab === 'fixes' && <FixDeck feedback={feedback} reviseHref={reviseHref} history={revision?.history} jumpRequest={jumpRequest} />}
                              {tab === 'breakdown' && (
                                <>
                                  <Summary feedback={feedback}/>
                                  {points && <PointsBreakdown summary={points} requirements={feedback.requirements} hasJob={hasJob}/>}
                                  <Details feedback={feedback}/>
                                </>
                              )}
                              {tab === 'ats' && (
                                <>
                                  <ATS score={feedback.ATS.score} suggestions={feedback.ATS.tips} keywords={feedback.keywords} pointsByKey={points?.byKey}/>
                                  {checks && <QuickChecks checks={checks}/>}
                                </>
                              )}
                              {tab === 'fit' && feedback.requirements && (
                                <JobMatch requirements={feedback.requirements} jobTitle={job.jobTitle}/>
                              )}
                            </motion.div>
                          </AnimatePresence>
                        </motion.div>
                      ) : status === 'incomplete' ? (
                        <motion.div key="incomplete" {...fadeUp(0)} className="rounded-2xl border border-badge-yellow-text/30 bg-badge-yellow p-6">
                          <p className="text-lg font-semibold text-badge-yellow-text">This analysis didn't finish</p>
                          <p className="mt-1 text-muted">
                            Your resume was saved, but the AI review never came back. Run it again to get your score.
                          </p>
                          <Link to="/upload" className="primary-button mt-4 inline-block w-fit px-5 py-2.5 font-semibold hover:primary-gradient-hover">
                            Try again
                          </Link>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="loading"
                          className="flex flex-col items-center gap-4 rounded-[28px] border border-border bg-surface/70 p-8 backdrop-blur"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          <img src="/images/resume-scan-2.gif" alt="Loading your review" className="w-full max-w-xs rounded-2xl"/>
                          <p className="text-muted">Pulling up your review…</p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </section>
                </div>
              </>
            )}
          </div>
          <Footer />
        </div>
        {/* Glo, keeping you company in the corner */}
        {status === 'ready' && <GloCompanion />}
        {resumePath && points && <RecheckDialog resumePath={resumePath} resumeText={resumeText} jobTitle={job.jobTitle} jobDescription={job.jobDescription} score={points.current} />}
      </main>
      </ReadOnlyContext.Provider>
    </MotionConfig>
  );
};

export default Resume
