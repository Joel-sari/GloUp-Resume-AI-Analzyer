import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { usePuterStore } from "./lib/puter";
import { useEffect } from "react";
import ProfileManager from "./components/layout/ProfileManager";

export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
];

// Link previews need absolute URLs, so these point at the live site.
const SITE_URL = "https://gloupresume.com";
const SHARE_DESCRIPTION = "A job-matched resume score, line-by-line fixes, and a score that climbs as you fix them.";

export function Layout({ children }: { children: React.ReactNode }) {

  // the init that comes from out usePuterStore() starts our connection up with Puter
  const { init } = usePuterStore(); 


  // the init function verifies whether or not the user is there
  useEffect(()=> {
    init()

  }, [init])

  // Browsers only download the italic Mona Sans file (~40 KB) the first time
  // italic text appears. On the review page that's the first click on
  // Breakdown (quoted lines), and in Safari the download + re-layout made
  // that click stutter. Fetch it quietly once the page has settled instead.
  useEffect(() => {
    const timer = setTimeout(() => {
      document.fonts?.load('italic 400 1em "Mona Sans"').catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, []);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
        {/* the link preview card (iMessage, LinkedIn, Discord, Slack, X); same on every page */}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="GloUp" />
        <meta property="og:url" content={SITE_URL} />
        <meta property="og:title" content="GloUp: Give your resume the Glow Up" />
        <meta property="og:description" content={SHARE_DESCRIPTION} />
        <meta property="og:image" content={`${SITE_URL}/og-image.png`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="GloUp: a resume score climbing from 68 to 84 with your fixes" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="theme-color" content="#0a0a0f" />
      </head>
      <body>
        <script src="https://js.puter.com/v2/"></script>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <Outlet />
      {/* asks for a display name on first sign-in; also the "Edit name" dialog */}
      <ProfileManager />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = notFound ? "This page doesn't exist" : "Something went wrong";
  let details = notFound
    ? "The link may be broken, or the page was moved."
    : "An unexpected error occurred. Try again, or head back to your dashboard.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error) && !notFound) {
    details = error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    // only show the real error while developing
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-16">
      <div className="w-full max-w-xl rounded-[28px] bg-gradient-to-br from-violet/60 via-pink/40 to-orange/40 p-px shadow-[0_30px_90px_-30px_rgba(168,85,247,0.6)]">
        <div className="flex flex-col items-center gap-4 rounded-[27px] bg-surface/95 p-10 text-center">
          <p className="text-7xl font-bold text-gradient">{notFound ? "404" : "Oops"}</p>
          <p className="text-2xl font-semibold text-ink">{title}</p>
          <p className="text-muted">{details}</p>
          <a href="/" className="primary-button mt-2 w-fit px-6 py-3 font-semibold hover:primary-gradient-hover">
            Back to dashboard
          </a>
          {stack && (
            <pre className="mt-4 max-h-64 w-full overflow-auto rounded-xl bg-base p-4 text-left text-xs text-muted">
              <code>{stack}</code>
            </pre>
          )}
        </div>
      </div>
    </main>
  );
}
