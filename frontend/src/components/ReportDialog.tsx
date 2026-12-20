import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import {
  ApiError,
  createReport,
  type ChatTurn,
  type Depth,
  type StartedReport,
} from '@/lib/api.ts';

/**
 * Starting a report from a conversation.
 *
 * It returns as soon as the work is queued, not when it finishes — a report takes
 * minutes, and a modal that blocks for minutes is a modal that traps you. What comes
 * back immediately is the link and the passcode, which are assigned up front and do not
 * depend on the writing completing.
 *
 * From here the work is watched on its own page, in a new tab. Closing this dialog, or
 * the whole tab, does not stop anything.
 */

export function ReportDialog({
  open,
  onClose,
  messages,
  documentIds,
  threadId,
}: {
  open: boolean;
  onClose: () => void;
  messages: ChatTurn[];
  documentIds: string[];
  threadId?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [instruction, setInstruction] = useState('');
  const [depth, setDepth] = useState<Depth>('standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<StartedReport | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
    if (open) {
      setMade(null);
      setError(null);
      setCopied(false);
    }
  }, [open]);

  const shareUrl = made ? `${window.location.origin}/share/${made.shareId}` : '';
  const reportUrl = made ? `/reports/${made._id}` : '';

  async function write() {
    setBusy(true);
    setError(null);
    try {
      setMade(
        await createReport({
          messages,
          ...(instruction.trim() && { instruction: instruction.trim() }),
          documentIds,
          depth,
          ...(threadId && { threadId }),
        }),
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'The report could not be written. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyBoth() {
    if (!made) return;
    try {
      await navigator.clipboard.writeText(`${made.title}\n${shareUrl}\nPasscode: ${made.passcode}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard permission can be refused; both values are on screen to read.
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-0 text-foreground backdrop:bg-black/50"
    >
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-base">{made ? 'Writing your report' : 'Write a report'}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {made
            ? 'It takes a few minutes. You can close this — it keeps going.'
            : 'The agent reads the filings behind this conversation and writes them up as a document you can share.'}
        </p>
      </div>

      <div className="px-5 py-4">
        {made ? (
          <div className="space-y-4">
            <p className="font-display text-base">{made.title}</p>

            <label className="block">
              <span className="label">Link</span>
              <input
                readOnly
                value={shareUrl}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 font-mono text-xs"
              />
            </label>

            <label className="block">
              <span className="label">Passcode</span>
              <input
                readOnly
                value={made.passcode}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-1 h-10 w-full rounded-md border border-input bg-transparent px-2 text-center font-mono text-lg tracking-widest"
              />
            </label>

            <p className="band band-accent text-sm">
              The link will not open until the report is finished. Both are listed under Reports, so
              nothing here is the only copy.
            </p>

            <button
              type="button"
              onClick={() => void copyBoth()}
              className="hover-elevate bordered flex w-full items-center justify-center gap-2 rounded-md border border-border py-2 text-sm"
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied link and passcode' : 'Copy link and passcode'}
            </button>

            {/* The point of starting asynchronously: watch it somewhere that is not a
                modal, without losing the conversation you were in. */}
            <a
              href={reportUrl}
              target="_blank"
              rel="noopener"
              className="hover-elevate flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2 text-sm text-primary-foreground"
            >
              <ExternalLink className="size-3.5" />
              Watch it in a new tab
            </a>
          </div>
        ) : (
          <div className="space-y-4">
            <label className="block">
              <span className="label">What should it cover?</span>
              <textarea
                value={instruction}
                onChange={(event) => setInstruction(event.target.value)}
                rows={3}
                placeholder="Optional. Leave blank to write up the whole conversation."
                className="mt-1 w-full resize-none rounded-md border border-input bg-transparent px-2 py-1.5 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="label">Length</span>
              <div className="mt-1 flex gap-2">
                {(['brief', 'standard', 'deep'] as Depth[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setDepth(option)}
                    data-selected={depth === option}
                    className="hover-elevate bordered flex-1 rounded-md border border-border py-1.5 text-sm capitalize"
                  >
                    {option}
                  </button>
                ))}
              </div>
            </label>

            <p className="label">
              {documentIds.length > 0
                ? `${documentIds.length} filing${documentIds.length === 1 ? '' : 's'} available to the agent in full`
                : 'No cited filings in this conversation yet'}
            </p>

            {error && (
              <p className="band band-flag text-sm" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="hover-elevate rounded-md px-3 py-1.5 text-sm text-muted-foreground"
        >
          {made ? 'Done' : 'Cancel'}
        </button>
        {!made && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void write()}
            className="hover-elevate rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-40"
          >
            {busy ? 'Starting…' : 'Write report'}
          </button>
        )}
      </div>
    </dialog>
  );
}
