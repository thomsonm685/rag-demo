import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ApiError, checkShare, ownPasscodeFor, unlockShare } from '@/lib/api.ts';
import { ReportFrame } from '@/components/ReportFrame.tsx';
import { Sealed } from '@/components/Sealed.tsx';
import { ThemeToggle } from '@/components/ThemeToggle.tsx';
import { Logo } from '@/components/Logo.tsx';
import { useTheme } from '@/lib/theme.ts';

/**
 * A shared report, opened by someone who may have no account.
 *
 * This is the only page in the app that serves owned content without a session, so it is
 * written to give away as little as possible. A link that does not exist, a link that was
 * revoked, and a wrong passcode all produce the same sentence — anything else turns the
 * page into a way to find out which links are real.
 *
 * Deliberately outside the app shell: no rail, no nav, nothing to sign into. The reader
 * came for one document.
 *
 * Two ways in without typing anything. A `?code=` on the URL, for a link sent with the
 * passcode already in it; and, for whoever wrote the report, the passcode looked up from
 * their own session — opening your own link should not mean hunting for a code you own.
 * Both end the same way: a tick, then the document.
 */
export function SharePage() {
  const { shareId } = useParams();
  const [params, setParams] = useSearchParams();
  const [passcode, setPasscode] = useState('');
  // 'sealing' is the moment between a correct passcode and the document: long enough to
  // read as confirmation, short enough not to be a wait.
  const [sealing, setSealing] = useState(false);
  const attempted = useRef(false);
  const [report, setReport] = useState<{ title: string; html: string; createdAt: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exists, setExists] = useState<boolean | null>(null);
  // No account here, so no server-side preference to read — the choice lives in this
  // browser, which is the only place a reader of a shared link has.
  const { theme, toggle } = useTheme();

  useEffect(() => {
    document.title = 'Shared report';
    if (!shareId) return;
    void checkShare(shareId)
      .then((result) => setExists(result.exists))
      .catch(() => setExists(false));
  }, [shareId]);

  useEffect(() => {
    if (report) document.title = report.title;
  }, [report]);

  const unlock = useCallback(
    async (code: string, withSeal: boolean) => {
      if (!shareId || !code.trim()) return;
      setBusy(true);
      setError(null);
      try {
        const opened = await unlockShare(shareId, code);
        if (withSeal) {
          // Hold the tick, then reveal. The report is already in hand, so this is a
          // deliberate beat rather than a load.
          setSealing(true);
          window.setTimeout(() => {
            setReport(opened);
            setSealing(false);
          }, 900);
        } else {
          setReport(opened);
        }
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'That did not work. Check the passcode and retry.',
        );
      } finally {
        setBusy(false);
      }
    },
    [shareId],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    void unlock(passcode, false);
  }

  // One shot, on arrival: a code on the URL, or one this account already owns.
  useEffect(() => {
    if (!shareId || attempted.current) return;
    attempted.current = true;

    const fromUrl = params.get('code');
    if (fromUrl) {
      setPasscode(fromUrl);
      // Taken out of the address bar once used. A passcode in a URL survives in history,
      // in a pasted link and in anything that logs referrers — having served its purpose
      // it should not keep travelling.
      params.delete('code');
      setParams(params, { replace: true });
      void unlock(fromUrl, true);
      return;
    }

    // Silent by design: not owning the report is the ordinary case, not an error.
    void ownPasscodeFor(shareId)
      .then(({ passcode: own }) => {
        setPasscode(own);
        void unlock(own, true);
      })
      .catch(() => undefined);
  }, [shareId, params, setParams, unlock]);

  // Shown while the tick plays, and while an autofilled attempt is still in flight —
  // otherwise the passcode form flashes up for anyone being let in automatically.
  if (sealing || (busy && !report && attempted.current && passcode && !error)) {
    return <Sealed label={sealing ? 'Unlocked' : 'Checking…'} />;
  }

  if (report) {
    return (
      <div className="min-h-screen">
        <header className="sticky top-0 z-10 border-b border-border bg-bg/90 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-baseline gap-x-4 gap-y-1 px-6 py-3">
            <Logo className="text-sm" />
            <span className="label">Shared report</span>
            <span className="label ml-auto">
              {new Date(report.createdAt).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </span>
            <ThemeToggle theme={theme} onToggle={toggle} />
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-6 py-6">
          {/* No heading here: the document begins with its own <h1>, and two titles
              stacked reads as a mistake rather than as emphasis. */}
          <ReportFrame html={report.html} title={report.title} dark={theme === 'dark'} />
          <p className="label mt-4">
            Written from SEC filings. Every claim in this report carries its source.
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-sm">
        <p className="label">Haystack</p>
        <h1 className="mt-2 text-2xl">
          {exists === false ? 'This link is not available' : 'Enter the passcode'}
        </h1>

        {exists === false ? (
          <p className="mt-3 text-sm text-muted-foreground">
            It may have expired, or sharing may have been stopped. Ask whoever sent it for a new
            link.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-muted-foreground">
              This report is protected. The passcode came with the link.
            </p>

            <form onSubmit={submit} className="mt-6 space-y-3">
              <label className="block">
                <span className="label">Passcode</span>
                <input
                  value={passcode}
                  onChange={(event) => setPasscode(event.target.value)}
                  placeholder="ABCD-EFGH"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Passcode"
                  className="mt-1 h-10 w-full rounded-md border border-input bg-transparent px-3 text-center font-mono text-base tracking-widest placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={busy || !passcode.trim()}
                className="hover-elevate h-10 w-full rounded-md bg-primary text-sm text-primary-foreground disabled:opacity-40"
              >
                {busy ? 'Opening…' : 'Open report'}
              </button>
            </form>

            {error && (
              <p className="band band-flag mt-4 text-sm" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
