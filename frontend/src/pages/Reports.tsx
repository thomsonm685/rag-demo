import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { listReports, replacePasscode, stopSharing, type ReportSummary } from '@/lib/api.ts';

/**
 * Every report this account has written, and the ones still being written.
 *
 * Reports take minutes, so the queue is the reason this page exists rather than a list
 * tucked into settings: you start one, leave, and come back to it. Anything still
 * generating sits at the top and refreshes itself; everything finished sits below with
 * the two things you need to hand it over — the link and the passcode.
 *
 * Polling only runs while something is actually generating. A page that polls forever
 * because it might one day have something to show is a page that quietly costs battery.
 */

// Fast while something is being written, slow otherwise. Slow rather than off, because
// a report can be started from another tab and this page would never learn about it —
// on a page whose job is to be a queue, that is the wrong kind of quiet.
const POLL_ACTIVE_MS = 4000;
const POLL_IDLE_MS = 20000;

function Passcode({ value }: { value: string | null }) {
  if (!value) {
    // Only reachable if the stored value cannot be decrypted — a changed JWT_SECRET,
    // normally. Saying so beats rendering an empty box.
    return <span className="label">unreadable — issue a new one</span>;
  }
  return <span className="font-mono tracking-widest">{value}</span>;
}

function CopyBoth({ report }: { report: ReportSummary }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/share/${report.shareId}`;

  return (
    <button
      type="button"
      onClick={() => {
        // Both together: a link sent without its passcode cannot be opened, and that is
        // the most common way this gets handed over wrong.
        void navigator.clipboard
          .writeText(`${report.title}\n${url}\nPasscode: ${report.passcode ?? '—'}`)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
          .catch(() => undefined);
      }}
      className="hover-elevate bordered flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs"
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      {copied ? 'Copied' : 'Copy link and passcode'}
    </button>
  );
}

export function ReportsPage() {
  const [reports, setReports] = useState<ReportSummary[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  async function refresh() {
    try {
      setReports(await listReports());
    } catch {
      setReports([]);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  // Re-armed after every load, at a rate that matches what is happening.
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (reports === null) return;
    const working = reports.some((report) => report.status === 'generating');
    timer.current = window.setTimeout(
      () => void refresh(),
      working ? POLL_ACTIVE_MS : POLL_IDLE_MS,
    );
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [reports]);

  async function reissue(id: string) {
    setConfirming(null);
    try {
      await replacePasscode(id);
      await refresh();
    } catch {
      // The row is unchanged and the old passcode still works — the safe failure.
    }
  }

  async function revoke(id: string) {
    try {
      await stopSharing(id);
      await refresh();
    } catch {
      // Sharing continues, which is visibly the previous state.
    }
  }

  if (!reports) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;

  const queue = reports.filter((report) => report.status === 'generating');
  const done = reports.filter((report) => report.status !== 'generating');

  return (
    <div className="stream">
      <div className="measure mx-auto space-y-8 px-4 py-8">
        <header>
          <h1 className="text-2xl">Reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Written from your conversations and shared by link. Anyone with the link and the
            passcode can read one — no account needed.
          </p>
        </header>

        {queue.length > 0 && (
          <section>
            <p className="label">In progress</p>
            <div className="register mt-2 border-t border-border">
              {queue.map((report) => (
                <div key={report._id} className="flex flex-wrap items-center gap-3 py-4">
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 animate-pulse rounded-full bg-primary"
                  />
                  <p className="min-w-0 flex-1 truncate text-sm">{report.title}</p>
                  <span className="label">writing…</span>
                  <Link
                    to={`/reports/${report._id}`}
                    className="hover-elevate bordered flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs"
                  >
                    Open
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          {queue.length > 0 && <p className="label">Finished</p>}

          {done.length === 0 && queue.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              None yet. Open a conversation and choose &ldquo;Write a report&rdquo;.
            </p>
          ) : (
            <div className="register mt-2 border-t border-border">
              {done.map((report) => {
                const url = `${window.location.origin}/share/${report.shareId}`;
                const live = !report.revokedAt && report.status === 'ready';
                return (
                  <div key={report._id} className="py-4">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <Link
                        to={`/reports/${report._id}`}
                        className="min-w-0 flex-1 truncate text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {report.title}
                      </Link>
                      {report.status === 'failed' ? (
                        <span className="chip chip-flag">Failed</span>
                      ) : live ? (
                        <span className="chip">Shared</span>
                      ) : (
                        <span className="chip chip-quiet">Stopped</span>
                      )}
                      <span data-figure className="label">
                        {report.viewCount} {report.viewCount === 1 ? 'view' : 'views'}
                      </span>
                    </div>

                    {report.status === 'failed' && (
                      <p className="band band-flag mt-2 text-sm">
                        {report.error ?? 'The report could not be written.'}
                      </p>
                    )}

                    {live && (
                      <>
                        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                          <input
                            readOnly
                            value={url}
                            onFocus={(event) => event.currentTarget.select()}
                            className="h-8 w-full rounded-md border border-input bg-transparent px-2 font-mono text-xs text-muted-foreground"
                          />
                          <div className="flex items-center gap-2">
                            <span className="label">Passcode</span>
                            <Passcode value={report.passcode} />
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <CopyBoth report={report} />
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener"
                            className="hover-elevate bordered flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs"
                          >
                            <ExternalLink className="size-3" />
                            Open as a reader
                          </a>

                          {confirming === report._id ? (
                            <>
                              <span className="label">Replace the passcode?</span>
                              <button
                                type="button"
                                onClick={() => void reissue(report._id)}
                                className="hover-elevate bordered rounded-md border border-border px-2 py-1 text-xs"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirming(null)}
                                className="hover-elevate rounded-md px-2 py-1 text-xs text-muted-foreground"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirming(report._id)}
                                className="hover-elevate rounded-md px-2 py-1 text-xs text-muted-foreground"
                              >
                                New passcode
                              </button>
                              <button
                                type="button"
                                onClick={() => void revoke(report._id)}
                                className="hover-elevate rounded-md px-2 py-1 text-xs text-[hsl(var(--critical))]"
                              >
                                Stop sharing
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
