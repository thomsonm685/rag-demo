import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import {
  askAgent,
  ApiError,
  getThread,
  saveThread,
  type ChatTurn,
  type Citation,
} from '@/lib/api.ts';
import { Answer } from '@/components/Answer.tsx';
import { ReferencesDialog } from '@/components/ReferencesDialog.tsx';
import { viewerPath } from '@/lib/documents.ts';
import type { ShellContext } from '@/components/AppLayout.tsx';

interface Entry extends ChatTurn {
  citations?: Citation[];
}

const EXAMPLES = [
  'What supply chain risks does Apple disclose?',
  'How has Tesla described its regulatory exposure since 2023?',
  'Which companies name AI as a risk factor?',
];

/**
 * Conversation over the filing corpus.
 *
 * The thread is addressed by URL, so the rail in the shell can link to it directly and
 * neither component needs to know about the other. The agent itself is stateless — the
 * whole exchange is resent each turn.
 */
export function ChatPage() {
  const { threadId } = useParams();
  const navigate = useNavigate();
  const { refreshThreads } = useOutletContext<ShellContext>();

  const [history, setHistory] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Which answer's references are open. A single numeral no longer opens this — it links
  // straight to the passage — so there is nothing to scroll to.
  const [openRefs, setOpenRefs] = useState<number | null>(null);
  const foot = useRef<HTMLDivElement>(null);

  // Load from the URL, including when the rail navigates between threads.
  useEffect(() => {
    if (!threadId) {
      setHistory([]);
      setError(null);
      return;
    }
    let cancelled = false;
    void getThread(threadId)
      .then((thread) => {
        if (!cancelled) setHistory(thread.messages);
      })
      .catch(() => {
        if (!cancelled) setError('That conversation did not load.');
      });
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  useEffect(() => {
    foot.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [history.length, busy]);

  async function ask(question: string) {
    if (!question || busy) return;

    const next: Entry[] = [...history, { role: 'user', content: question }];
    setHistory(next);
    setDraft('');
    setError(null);
    setBusy(true);

    try {
      const answer = await askAgent({
        messages: next.map(({ role, content }) => ({ role, content })),
      });
      const updated: Entry[] = [
        ...next,
        { role: 'assistant', content: answer.response, citations: answer.citations },
      ];
      setHistory(updated);

      // Saved once the answer lands — a question with no answer is noise in the rail.
      const saved = await saveThread({ id: threadId, messages: updated }).catch(() => null);
      if (saved && !threadId) navigate(`/chat/${saved._id}`, { replace: true });
      refreshThreads();
    } catch (err) {
      // The question stays on screen so it can be retried without retyping.
      setError(err instanceof ApiError ? err.message : 'That answer did not arrive. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft.trim());
  }

  const composer = (
    <form onSubmit={submit}>
      <div className="composer">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about a filing…"
          aria-label="Your question"
          rows={1}
          className="max-h-40 min-h-[1.5rem]"
          onInput={(e) => {
            const el = e.currentTarget;
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void ask(draft.trim());
            }
          }}
        />
        <button
          type="submit"
          disabled={busy || draft.trim().length === 0}
          aria-label="Send"
          className="hover-elevate grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-35"
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
      <p className="label mt-2 text-center">Enter to send, Shift+Enter for a new line</p>
    </form>
  );

  // Empty thread: the prompt and the composer sit together at the centre of the pane.
  if (history.length === 0 && !busy) {
    return (
      <div className="measure mx-auto flex h-full flex-col justify-center px-4 py-8">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl">Ask the filings</h1>
          <p className="text-muted-foreground">
            Every claim comes back numbered to the 10-K or 10-Q it came from.
          </p>
        </div>

        <div className="mt-8">{composer}</div>

        <div className="mt-8 space-y-1">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => void ask(example)}
              className="hover-elevate block w-full rounded-md px-3 py-2 text-left text-sm text-muted-foreground"
            >
              {example}
            </button>
          ))}
        </div>

        {error && <p className="mt-6 text-center text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="stream">
        <div className="measure mx-auto space-y-8 px-4 py-8">
          {history.map((entry, index) =>
            entry.role === 'user' ? (
              <p key={index} className="bubble whitespace-pre-wrap">
                {entry.content}
              </p>
            ) : (
              <article key={index} className="space-y-5">
                <p className="label">Answer</p>
                <Answer
                  text={entry.content}
                  activeCitation={null}
                  onHoverCitation={() => undefined}
                  // A numeral links straight to that passage in the viewer. The
                  // References button below opens all of them instead.
                  hrefForCitation={(n) => {
                    const citation = entry.citations?.[n - 1];
                    if (!citation?.document_id) return null;
                    return viewerPath(
                      citation.document_id,
                      (citation.snippet ?? '')
                        .replace(/^\[[^\]]*\]\s*/, '')
                        .replace(/\s+/g, ' ')
                        .trim(),
                    );
                  }}
                />
                {entry.citations && entry.citations.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOpenRefs(index)}
                      className="hover-elevate bordered rounded-md border border-border px-3 py-1.5 text-sm"
                    >
                      References
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {entry.citations.length}
                      </span>
                    </button>

                    <ReferencesDialog
                      citations={entry.citations}
                      open={openRefs === index}
                      onClose={() => setOpenRefs(null)}
                    />
                  </>
                )}
              </article>
            ),
          )}

          {busy && <p className="text-sm text-muted-foreground">Searching the filings…</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div ref={foot} />
        </div>
      </div>

      <div className="flex-none border-t border-border px-4 py-3">
        <div className="measure mx-auto">{composer}</div>
      </div>
    </div>
  );
}
