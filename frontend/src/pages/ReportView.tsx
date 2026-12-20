import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Copy } from 'lucide-react';
import { getReport, type Report } from '@/lib/api.ts';
import { ReportFrame } from '@/components/ReportFrame.tsx';

/**
 * One report, watched while it is written and read once it is.
 *
 * This is what the new tab opens into. The report takes minutes, so the page has to be
 * worth arriving at before the document exists — it shows what is being written, and the
 * link and passcode, which are known from the moment the report is started and do not
 * depend on the writing finishing.
 *
 * Polling stops the moment the status is terminal. There is nothing further to learn.
 */

const POLL_MS = 4000;

export function ReportViewPage() {
  const { id } = useParams();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const load = async () => {
      try {
        const next = await getReport(id);
        if (cancelled) return;
        setReport(next);
        if (next.status === 'generating') {
          timer.current = window.setTimeout(() => void load(), POLL_MS);
        }
      } catch {
        if (!cancelled) setError('That report could not be loaded.');
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [id]);

  useEffect(() => {
    if (report) document.title = report.title;
  }, [report]);

  if (error) return <p className="p-8 text-sm">{error}</p>;
  if (!report) return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;

  const url = `${window.location.origin}/share/${report.shareId}`;

  return (
    <div className="stream">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <header>
          <Link to="/reports" className="label underline-offset-4 hover:underline">
            ← All reports
          </Link>
          {/* Only while there is no document to supply its own title. */}
          {report.status !== 'ready' && <h1 className="mt-2 text-xl">{report.title}</h1>}
        </header>

        {/* Known from the moment the report was started, so it is shown immediately —
            you can hand the link over while the document is still being written. */}
        {!report.revokedAt && (
          <section className="card p-4">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <input
                readOnly
                value={url}
                onFocus={(event) => event.currentTarget.select()}
                className="h-8 w-full rounded-md border border-input bg-transparent px-2 font-mono text-xs text-muted-foreground"
              />
              <div className="flex items-center gap-2">
                <span className="label">Passcode</span>
                <span className="font-mono tracking-widest">{report.passcode ?? '—'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  .writeText(`${report.title}\n${url}\nPasscode: ${report.passcode ?? '—'}`)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  })
                  .catch(() => undefined);
              }}
              className="hover-elevate bordered mt-3 flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs"
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              {copied ? 'Copied' : 'Copy link and passcode'}
            </button>
            {report.status === 'generating' && (
              <p className="label mt-3">The link will not open until the report is finished.</p>
            )}
          </section>
        )}

        {report.status === 'generating' && (
          <section className="card p-6">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-primary" />
              <p className="text-sm">Reading the filings and writing the report…</p>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              This takes a few minutes. You can close this tab — it keeps going, and the report will
              be waiting under Reports.
            </p>
            {/* Shaped like the document it stands in for, rather than a bare spinner. */}
            <div className="mt-5 space-y-2" aria-hidden="true">
              <div className="shimmer h-5 w-1/2" />
              <div className="shimmer h-3 w-full" />
              <div className="shimmer h-3 w-11/12" />
              <div className="shimmer h-3 w-4/5" />
              <div className="shimmer mt-4 h-5 w-1/3" />
              <div className="shimmer h-3 w-full" />
              <div className="shimmer h-3 w-3/4" />
            </div>
          </section>
        )}

        {report.status === 'failed' && (
          <p className="band band-flag text-sm">
            {report.error ?? 'The report could not be written.'} Nothing was spent on the share link
            — you can start another from the conversation.
          </p>
        )}

        {report.status === 'ready' && (
          <ReportFrame
            html={report.html}
            title={report.title}
            dark={document.documentElement.classList.contains('dark')}
          />
        )}
      </div>
    </div>
  );
}
