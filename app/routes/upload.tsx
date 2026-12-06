import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import FileUploader from "~/components/upload/FileUploader";
import JobLinkImport from "~/components/upload/JobLinkImport";
import type { ImportedJob } from "~/lib/jobImport/importJob";
import Navbar from "~/components/layout/Navbar";
import Footer from "~/components/layout/Footer";
import AuroraBackground from "~/components/layout/AuroraBackground";
import AnalysisProgress, { type AnalysisStep } from "~/components/upload/AnalysisProgress";
import { usePuterStore } from "~/lib/puter";
import { useNavigate, useSearchParams } from "react-router";
import CompanyLogo from "~/components/ui/CompanyLogo";
import SameJobDialog, { type SameJobMatch } from "~/components/upload/SameJobDialog";
import { listResumes } from "~/lib/resumes";
import { findSameJob, groupVersions } from "~/lib/versions";
import GloCompanion from "~/components/glo/GloCompanion";
import { gloReact } from "~/lib/glo/store";
import { readResumeProgress, seedProgress, type ResumeProgress } from "~/lib/progress";
import { applyHistory, buildHistory, checkWording, snapshotPrevious } from "~/lib/revision";
import { convertPdfToImage } from "~/lib/pdftoimg";
import { computeChecks, extractPdfText, MAX_RESUME_TEXT } from "~/lib/resumeChecks";
import { describeError, readFeedback } from "~/lib/feedback";
import { generateUUID } from "~/lib/utils";
import { FEEDBACK_SCHEMA_VERSION, prepareInstructions } from "~/constants";

export function meta() {
  return [
    { title: "GloUp | Upload" },
    {
      name: "description",
      content: "Upload your resume and the job you want for an ATS score and concrete fixes.",
    },
  ];
}

const REVISE_STEPS = [
  { n: "01", title: "Same job", body: "Carried over from your last version." },
  { n: "02", title: "Drop the new PDF", body: "Your edited resume, up to 20 MB." },
  { n: "03", title: "See what changed", body: "New score, side by side with the old." },
];

const STEPS = [
  { n: "01", title: "Add the job", body: "Paste a link, or the posting itself." },
  { n: "02", title: "Drop your PDF", body: "One resume, up to 20 MB." },
  { n: "03", title: "Get your score", body: "ATS match plus line-by-line fixes." },
];

// Stages of handleAnalyze, shown in the progress card. Each has the
// percentage the bar jumps to when that stage starts.
const ANALYSIS_STEPS: (AnalysisStep & { at: number })[] = [
  { key: "upload", label: "Uploading resume", at: 5 },
  { key: "convert", label: "Converting to image", at: 20 },
  { key: "preview", label: "Uploading preview", at: 35 },
  { key: "save", label: "Saving details", at: 45 },
  { key: "analyze", label: "Analyzing with AI", at: 50 },
  { key: "finish", label: "Finishing up", at: 95 },
];

// While waiting on the model, creep the bar from the analyze step toward this
// ceiling so the UI keeps moving. It jumps to 100 when the response lands.
const ANALYZE_CEILING = 90;


const fadeUp = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
});

const Upload = () => {

  const { auth, isLoading, fs, ai, kv} = usePuterStore();
  const navigate = useNavigate();


  const [isProcessing, setIsProcessing] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const creepTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // The job fields. They live here (not in the form) so they survive the form
  // unmounting while processing, and so a link import can fill them in.
  const [fields, setFields] = useState({ companyName: "", jobTitle: "", jobDescription: "" });
  // the posting's link, when it was imported from one
  const [jobUrl, setJobUrl] = useState<string | undefined>();
  const setField = (name: keyof typeof fields) => (e: { target: { value: string } }) =>
    setFields((f) => ({ ...f, [name]: e.target.value }));

  // while a link import runs the fields shimmer; when it lands they glow briefly
  const [importing, setImporting] = useState(false);
  const [justFilled, setJustFilled] = useState(false);
  useEffect(() => {
    if (!justFilled) return;
    const timer = setTimeout(() => setJustFilled(false), 1600);
    return () => clearTimeout(timer);
  }, [justFilled]);

  const handleImport = (job: ImportedJob) => {
    setFields({ companyName: job.companyName, jobTitle: job.jobTitle, jobDescription: job.description });
    setJobUrl(job.url);
    setJustFilled(true);
    gloReact("happy", "Found the posting!");
  };

  // "Paste it instead" from a failed import: jump to the description box
  const focusDescription = () => {
    const box = document.getElementById("job-description");
    box?.scrollIntoView({ behavior: "smooth", block: "center" });
    box?.focus({ preventScroll: true });
  };

  const fieldState = (placeholder: string, extra = "") => ({
    readOnly: importing,
    placeholder: importing ? "Importing…" : placeholder,
    className: `${extra} transition-[border-color,box-shadow,opacity] duration-500 ${
      importing ? "animate-pulse cursor-wait motion-reduce:animate-none" : ""
    } ${justFilled ? "border-accent/60! shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-accent)_22%,transparent)]" : ""}`,
  });
  // "Upload revised version" lands here with ?revise=<id>: load that version so
  // the job carries over and the new analysis can be compared with it.
  const [searchParams] = useSearchParams();
  const reviseId = searchParams.get("revise");
  const [revising, setRevising] = useState<{ parent: Resume; progress: ResumeProgress } | null>(null);
  const [reviseMissing, setReviseMissing] = useState(false);
  const [editJob, setEditJob] = useState(false);
  const nextVersion = revising ? (revising.parent.revision?.version ?? 1) + 1 : 1;

  useEffect(() => {
    if (!reviseId || isLoading || !auth.isAuthenticated) return;
    let cancelled = false;
    (async () => {
      const raw = await kv.get(`resume:${reviseId}`);
      let parent = raw ? (JSON.parse(raw) as Resume) : null;
      // a version that never got its analysis has nothing to compare with
      if (!parent?.feedback) {
        if (!cancelled) setReviseMissing(true);
        return;
      }
      // revising an older version (from an old link or the history list)
      // continues from the newest one, so there's never a second "v2"
      const group = groupVersions(await listResumes().catch(() => [])).find((g) => g.versions.some((v) => v.id === parent!.id));
      if (group?.latest.feedback && group.latest.id !== parent.id) parent = group.latest;
      const progress = await readResumeProgress(parent.id).catch(() => ({ statuses: {}, disputes: {} }));
      if (cancelled) return;
      setRevising({ parent, progress });
      setFields({ companyName: parent.companyName ?? "", jobTitle: parent.jobTitle ?? "", jobDescription: parent.jobDescription ?? "" });
      setJobUrl(parent.jobUrl);
    })().catch(() => !cancelled && setReviseMissing(true));
    return () => {
      cancelled = true;
    };
  }, [reviseId, isLoading, auth.isAuthenticated]);

  // The record saved by the last attempt, reused when retrying with the same PDF.
  const savedAttempt = useRef<{ file: File; record: Resume } | null>(null);

  // Earlier analyses, loaded in the background so submitting can check for
  // the same job right away (and offer to save this as its next version).
  const existing = useRef<Promise<Resume[]> | null>(null);
  const loadExisting = () =>
    (existing.current ??= listResumes().catch(() => []));
  useEffect(() => {
    if (!isLoading && auth.isAuthenticated && !reviseId) loadExisting();
  }, [isLoading, auth.isAuthenticated, reviseId]);
  const [sameJob, setSameJob] = useState<SameJobMatch | null>(null);
  const [checkingSameJob, setCheckingSameJob] = useState(false);

  // Managing the file state
  const [file, setFile] = useState<File | null>(null);

  const handleFileSelect = (file: File | null) => {
    setFile(file);
    if (file) gloReact("happy", "Got it!");
  };

  // Glo reads along while a job link imports
  useEffect(() => {
    if (importing) gloReact("curious", "Reading the posting…");
  }, [importing]);

  const stopCreep = () => {
    if (creepTimer.current) {
      clearInterval(creepTimer.current);
      creepTimer.current = null;
    }
  };

  // clear the timer if the user navigates away mid-run
  useEffect(() => stopCreep, []);

  // not signed in → sign in first, then come back here
  useEffect(() => {
    if (!isLoading && !auth.isAuthenticated) navigate(`/auth?next=${encodeURIComponent(reviseId ? `/upload?revise=${reviseId}` : "/upload")}`);
  }, [isLoading, auth.isAuthenticated, navigate]);

  // Advance the progress card to a named stage.
  const goToStep = (key: string, text: string) => {
    const i = ANALYSIS_STEPS.findIndex((s) => s.key === key);
    setCurrentStep(i);
    setProgress(ANALYSIS_STEPS[i].at);
    setStatusText(text);
  };

  const fail = (message: string) => {
    stopCreep();
    setError(message);
  };

  const handleAnalyze = async (
    { companyName, jobTitle, jobDescription, file }: { companyName: string; jobTitle: string; jobDescription: string; file: File },
    // set when the user chose to save this as the next version of an earlier analysis
    asVersionOf?: SameJobMatch,
  ) => {
    const prior = asVersionOf ?? revising;
    const version = prior ? (prior.parent.revision?.version ?? 1) + 1 : 1;
    setIsProcessing(true);
    setError(null);

    // retrying with the same PDF: keep its id and files instead of adding another card
    const previous = savedAttempt.current?.file === file ? savedAttempt.current.record : null;

    try {
      let stored: Pick<Resume, "resumePath" | "imagePath" | "checks" | "resumeText"> & { wording?: ResumeRevision["wording"] };

      if (previous) {
        stored = { ...previous, wording: previous.revision?.wording };
      } else {
        goToStep("upload", "Uploading your resume...");
        // we are uploading the file to puter storage, fs => file storage
        const uploadedFile = await fs.upload([file]);
        if (!uploadedFile) return fail("Failed to upload the resume.");

        goToStep("convert", "Converting PDF to image...");
        // render the preview and read the text (for quick checks) in parallel
        const [imageFile, pdfText] = await Promise.all([
          convertPdfToImage(file),
          extractPdfText(file),
        ]);
        if (imageFile.imageUrl) URL.revokeObjectURL(imageFile.imageUrl); // only the file is used here
        if (!imageFile.file) return fail(imageFile.error ?? "Failed to convert the PDF.");

        goToStep("preview", "Uploading the preview...");
        const uploadedImage = await fs.upload([imageFile.file]);
        if (!uploadedImage) return fail("Failed to upload the preview image.");

        stored = {
          resumePath: uploadedFile.path,
          imagePath: uploadedImage.path,
          // text checks are a bonus: if extraction failed, the page just hides them
          checks: pdfText ? computeChecks(pdfText) : undefined,
          // rechecks send this instead of the PDF (much cheaper than page images)
          resumeText: pdfText?.text ? pdfText.text.slice(0, MAX_RESUME_TEXT) : undefined,
          // a revision: which of the previous version's resolved wording fixes made it into this PDF
          wording:
            prior?.parent.feedback && pdfText
              ? checkWording(prior.parent.feedback, prior.progress, pdfText.text)
              : undefined,
        };
      }

      goToStep("save", "Saving details...");
      const uuid = previous?.id ?? generateUUID();
      const snapshot = prior ? snapshotPrevious(prior.parent, prior.progress, { companyName, jobTitle, jobDescription }) : null;
      // memory: what the user decided on the last version. Only for the same
      // job, since a correction about fit for one job may not hold for another.
      const history = prior && snapshot?.sameJob ? buildHistory(prior.parent, prior.progress) : [];
      const resumeData: Resume = {
        id: uuid,
        resumePath: stored.resumePath,
        imagePath: stored.imagePath,
        companyName,
        jobTitle,
        jobDescription,
        jobUrl,
        feedback: null,
        checks: stored.checks,
        resumeText: stored.resumeText,
        revision:
          prior && snapshot
            ? {
                parentId: prior.parent.id,
                // older versions saved no rootId; their parent is version 1 in practice
                rootId: prior.parent.revision?.rootId ?? prior.parent.revision?.parentId ?? prior.parent.id,
                version,
                previous: snapshot,
                wording: stored.wording,
                history: history.length ? history : undefined,
              }
            : undefined,
        createdAt: Date.now(),
        schemaVersion: FEEDBACK_SCHEMA_VERSION,
      };
      // kv is puters key value storage
      const kvKey = `resume:${uuid}`;
      await kv.set(kvKey, JSON.stringify(resumeData));
      savedAttempt.current = { file, record: resumeData };

      goToStep("analyze", "Analyzing your resume...");
      // Keep the bar moving while the model works.
      creepTimer.current = setInterval(() => {
        setProgress((p) => (p < ANALYZE_CEILING ? p + 1 : p));
      }, 500);

      const feedback = await ai.feedback(
        stored.resumePath,
        // string of instructions to give to the AI
        prepareInstructions({ jobTitle, jobDescription, history }),
      );
      stopCreep();
      if (!feedback) return fail("The AI did not return a response.");

      goToStep("finish", "Reading the feedback...");

      // checks why the model stopped, then parses and validates the reply
      resumeData.feedback = readFeedback(feedback);

      // hold the AI to the history: link its tips to the earlier ones, and
      // start this version with the old passes and corrections in place
      if (history.length) {
        const carried = applyHistory(resumeData.feedback, history);
        resumeData.feedback = carried.feedback;
        if (Object.keys(carried.progress.statuses).length || Object.keys(carried.progress.disputes).length) {
          // not fatal: without it the new version just starts with everything open
          await seedProgress(uuid, carried.progress).catch((err) => console.error("Couldn't carry over progress", err));
        }
      }

      await kv.set(kvKey, JSON.stringify(resumeData));

      setCurrentStep(ANALYSIS_STEPS.length);
      setProgress(100);
      setStatusText("Analysis complete!");

      navigate(`/resume/${uuid}`);
    } catch (err) {
      console.error(err);
      fail(describeError(err));
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // the button is disabled without a PDF, but Enter in a field can still submit
    if (!file || checkingSameJob) return;
    // Already analyzed this job? Ask before making a second card. Not when
    // revising (that's already a version) or retrying the same PDF.
    if (!revising && savedAttempt.current?.file !== file) {
      setCheckingSameJob(true);
      try {
        const group = findSameJob(await loadExisting(), fields);
        if (group) {
          const progress = await readResumeProgress(group.latest.id).catch(() => ({ statuses: {}, disputes: {} }));
          setSameJob({ parent: group.latest, progress });
          return;
        }
      } catch (err) {
        console.error("Couldn't check for an earlier analysis", err); // not fatal: just analyze
      } finally {
        setCheckingSameJob(false);
      }
    }
    handleAnalyze({ ...fields, file });
  };

  const saveAsVersion = () => {
    if (!sameJob || !file) return;
    setRevising(sameJob); // the page now reads "Version N"
    setSameJob(null);
    handleAnalyze({ ...fields, file }, sameJob);
  };

  const keepSeparate = () => {
    if (!file) return;
    setSameJob(null);
    handleAnalyze({ ...fields, file });
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative overflow-clip bg-[url('/images/bg-main-gloup.webp')] bg-cover">
        <AuroraBackground />

        <div className="relative flex min-h-screen flex-col">
          <Navbar />

          <section className="main-section">
            <div className="page-heading">
              <motion.span
                {...fadeUp(0)}
                className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-accent"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                {revising ? `Version ${nextVersion}` : "New analysis"}
              </motion.span>

              {revising ? (
                <>
                  <motion.h1 {...fadeUp(0.1)}>
                    Upload your <span className="text-gradient whitespace-nowrap">revised resume</span>
                  </motion.h1>
                  <motion.h2 {...fadeUp(0.2)}>Same job, new version. We'll show you what changed.</motion.h2>
                </>
              ) : (
                <>
                  <motion.h1 {...fadeUp(0.1)}>
                    Get feedback to land your{" "}
                    <span className="text-gradient whitespace-nowrap">dream job</span>
                  </motion.h1>
                  <motion.h2 {...fadeUp(0.2)}>
                    Drop your resume for an ATS score and improvement tips.
                  </motion.h2>
                </>
              )}
              {reviseMissing && (
                <p className="text-sm text-badge-yellow-text">
                  We couldn't find the version you're revising, so this will be a new analysis.
                </p>
              )}
            </div>

            <AnimatePresence mode="wait">
              {isProcessing ? (
                <motion.div
                  key="processing"
                  className="w-full max-w-2xl rounded-[28px] bg-gradient-to-br from-violet/60 via-pink/40 to-orange/40 p-px shadow-[0_30px_90px_-30px_rgba(168,85,247,0.6)]"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                >
                  <AnalysisProgress
                    steps={ANALYSIS_STEPS}
                    currentStep={currentStep}
                    progress={progress}
                    statusText={statusText}
                    error={error}
                    onRetry={() => {
                      setIsProcessing(false);
                      setError(null);
                      setProgress(0);
                      setCurrentStep(0);
                    }}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="form"
                  className="flex w-full max-w-2xl flex-col gap-6"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.6, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                >
                  {/* how it works */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(revising ? REVISE_STEPS : STEPS).map((step, i) => (
                      <motion.div
                        key={step.n}
                        {...fadeUp(0.35 + i * 0.08)}
                        className="flex items-start gap-3 rounded-2xl border border-border bg-surface/70 px-4 py-3 backdrop-blur"
                      >
                        <span className="text-sm font-bold text-gradient">{step.n}</span>
                        <span className="flex flex-col">
                          <span className="text-sm font-semibold text-ink">{step.title}</span>
                          <span className="text-xs leading-5 text-muted">{step.body}</span>
                        </span>
                      </motion.div>
                    ))}
                  </div>

                  {/* the form card */}
                  <div className="rounded-[28px] bg-gradient-to-br from-violet/60 via-pink/40 to-orange/40 p-px shadow-[0_30px_90px_-30px_rgba(168,85,247,0.6)]">
                    <form
                      id="upload-form"
                      onSubmit={handleSubmit}
                      className="!gap-5 rounded-[27px] bg-surface/90 p-6 sm:p-8"
                    >
                      {revising && !editJob ? (
                        // revising: the job carries over, folded away so the PDF is the focus
                        <div className="flex w-full items-center gap-3 rounded-2xl border border-border bg-surface-2/50 p-3">
                          <CompanyLogo name={fields.companyName || fields.jobTitle} size={40} />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Same job as before</p>
                            <p className="truncate font-semibold text-ink">
                              {[fields.jobTitle, fields.companyName].filter(Boolean).join(" at ") || "General review (no job)"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditJob(true)}
                            className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:border-accent/50 hover:text-ink"
                          >
                            Change
                          </button>
                        </div>
                      ) : (
                      <>
                      {revising && (
                        <p className="w-full rounded-2xl border border-badge-yellow-text/30 bg-badge-yellow px-4 py-2.5 text-sm text-badge-yellow-text">
                          With a different job, the scores won't line up exactly with version {nextVersion - 1}.
                        </p>
                      )}
                      <JobLinkImport onImport={handleImport} onLoadingChange={setImporting} onFallback={focusDescription} />

                      <div className="flex w-full items-center gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                        <span className="h-px flex-1 bg-border" />
                        {jobUrl ? "Check the details" : "or fill it in"}
                        <span className="h-px flex-1 bg-border" />
                      </div>

                      <div className="grid w-full gap-5 sm:grid-cols-2">
                        <div className="form-div">
                          <label htmlFor="company-name">Company name</label>
                          <input
                            id="company-name"
                            type="text"
                            name="company-name"
                            {...fieldState("e.g. Stripe")}
                            value={fields.companyName}
                            onChange={setField("companyName")}
                            autoComplete="organization"
                          />
                        </div>
                        <div className="form-div">
                          <label htmlFor="job-title">Job title</label>
                          <input
                            id="job-title"
                            type="text"
                            name="job-title"
                            {...fieldState("e.g. Frontend Engineer")}
                            value={fields.jobTitle}
                            onChange={setField("jobTitle")}
                            autoComplete="organization-title"
                          />
                        </div>
                      </div>

                      <div className="form-div">
                        <label htmlFor="job-description">Job description</label>
                        <textarea
                          id="job-description"
                          rows={6}
                          name="job-description"
                          {...fieldState("Paste the full posting — requirements, responsibilities, nice-to-haves. The more we see, the sharper the feedback.", "resize-y")}
                          value={fields.jobDescription}
                          onChange={setField("jobDescription")}
                        />
                      </div>
                      </>
                      )}

                      <div className="form-div">
                        <label htmlFor="uploader">Resume</label>
                        <FileUploader file={file} onFileSelect={handleFileSelect} />
                      </div>

                      <motion.button
                        className="primary-button flex items-center justify-center gap-2 py-4 text-lg font-semibold hover:primary-gradient-hover disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
                        type="submit"
                        disabled={!file || checkingSameJob}
                        whileHover={file ? { scale: 1.02 } : undefined}
                        whileTap={file ? { scale: 0.98 } : undefined}
                      >
                        {checkingSameJob ? "Checking…" : "Analyze resume"}
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                          <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
                        </svg>
                      </motion.button>
                      {!file && (
                        <p className="-mt-2 w-full text-center text-xs text-muted">
                          Add your resume to run the analysis.
                        </p>
                      )}
                    </form>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <SameJobDialog match={sameJob} file={file} onVersion={saveAsVersion} onSeparate={keepSeparate} onCancel={() => setSameJob(null)} />
          </section>
          <Footer />
        </div>
        {/* Glo in the corner; it steps aside while analyzing (Glo is on the progress card then) */}
        {!isLoading && auth.isAuthenticated && !isProcessing && <GloCompanion />}
      </main>
    </MotionConfig>
  );
};

export default Upload;
