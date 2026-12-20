import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { ArrowUp, FileText, Square, Wand2 } from 'lucide-react';
import {
  ApiError,
  getThread,
  saveThread,
  DEFAULT_DEPTH,
  DEFAULT_REFERENCES,
  MAX_REFERENCES,
  MIN_REFERENCES,
  type ChatTurn,
  type Citation,
  type Depth,
} from '@/lib/api.ts';
import { streamChat, type Metrics, type Step } from '@/lib/stream.ts';
import { nextPinned } from '@/lib/follow.ts';
import { useSession } from '@/lib/auth-client.ts';
import { Answer } from '@/components/Answer.tsx';
import { AskControls } from '@/components/AskControls.tsx';
import { RunSteps } from '@/components/RunSteps.tsx';
import { RunMetrics } from '@/components/RunMetrics.tsx';
import { AnswerActions } from '@/components/AnswerActions.tsx';
import { PromptModal } from '@/components/PromptModal.tsx';
import { ReportDialog } from '@/components/ReportDialog.tsx';
import { ReferencesDialog } from '@/components/ReferencesDialog.tsx';
import { viewerPath } from '@/lib/documents.ts';
import type { ShellContext } from '@/components/AppLayout.tsx';

interface Entry extends ChatTurn {
  citations?: Citation[];
  /** Live progress. Not persisted — a reloaded thread cannot re-derive it. */
  steps?: Step[];
  metrics?: Metrics;
  streaming?: boolean;
  stopped?: boolean;
}

// Ask settings persist in the browser so they survive a reload and do not reset between
// questions. Every read is defensive: a stored value can be stale, hand-edited, or absent
// entirely in a locked-down browser, and none of those should break the composer.
const DEPTH_KEY = 'ask:depth';
const REFERENCES_KEY = 'ask:references';
const FOLLOW_KEY = 'ask:follow';

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode, or storage full. The choice still applies to this session.
  }
}

function readFollow(): boolean {
  try {
    // Absent means "on": following the answer is what you want until you say otherwise.
    return localStorage.getItem(FOLLOW_KEY) !== 'false';
  } catch {
    return true;
  }
}

function readDepth(): Depth {
  try {
    const stored = localStorage.getItem(DEPTH_KEY);
    if (stored === 'brief' || stored === 'standard' || stored === 'deep') return stored;
  } catch {
    // No storage; fall through to the default.
  }
  return DEFAULT_DEPTH;
}

function readReferences(): number {
  try {
    const stored = Number(localStorage.getItem(REFERENCES_KEY));
    // Clamped on read, not just on write: the bounds can tighten in a later release and
    // a value stored under the old ones would otherwise be sent and rejected.
    if (Number.isInteger(stored) && stored >= MIN_REFERENCES && stored <= MAX_REFERENCES) {
      return stored;
    }
  } catch {
    // No storage; fall through to the default.
  }
  return DEFAULT_REFERENCES;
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
  // Remembered across turns and reloads. Phase 5 moves the default onto the account so it
  // follows the person rather than the browser; this is the same value either way.
  const [depth, setDepth] = useState<Depth>(readDepth);
  const [references, setReferences] = useState<number>(readReferences);
  const [follow, setFollow] = useState<boolean>(readFollow);

  // The account's defaults, adopted only when this browser has no stored choice of its
  // own. Same precedence rule the theme uses: an explicit local choice wins, because
  // overriding what someone just set on this machine is the more surprising behaviour.
  const { data: session } = useSession();
  const accountDefaults = session?.user as
    | { defaultDepth?: string; defaultReferences?: number }
    | undefined;

  useEffect(() => {
    if (!accountDefaults) return;
    try {
      if (!localStorage.getItem(DEPTH_KEY)) {
        const stored = accountDefaults.defaultDepth;
        if (stored === 'brief' || stored === 'standard' || stored === 'deep') setDepth(stored);
      }
      if (!localStorage.getItem(REFERENCES_KEY)) {
        const stored = accountDefaults.defaultReferences;
        if (typeof stored === 'number') setReferences(stored);
      }
    } catch {
      // No storage: the account's value is the only one there is, so take it.
      if (typeof accountDefaults.defaultReferences === 'number') {
        setReferences(accountDefaults.defaultReferences);
      }
    }
    // Keyed on the two values rather than the object: the session hook returns a new
    // object identity on every render, which would re-run this forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountDefaults?.defaultDepth, accountDefaults?.defaultReferences]);
  // Which answer's references are open. A single numeral no longer opens this — it links
  // straight to the passage — so there is nothing to scroll to.
  const [openRefs, setOpenRefs] = useState<number | null>(null);
  const [guided, setGuided] = useState(false);
  const [reporting, setReporting] = useState(false);
  const foot = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  /* Whether the view is still riding the bottom of the stream.
     A ref, not state: it changes on every scroll event and nothing renders from it. */
  const pinned = useRef(true);
  const lastY = useRef(0);
  // Tokens buffer here between animation frames; the controller lets Stop cut the run.
  const pending = useRef('');
  const abortRef = useRef<AbortController | null>(null);
  // The id this page just wrote. Navigating to a new thread re-runs the load effect, and
  // the saved copy carries no steps or metrics — so refetching what we already have on
  // screen would silently wipe the run's own history the moment it finished.
  const justSaved = useRef<string | null>(null);

  // Load from the URL, including when the rail navigates between threads.
  useEffect(() => {
    if (!threadId) {
      setHistory([]);
      setError(null);
      return;
    }
    if (justSaved.current === threadId) {
      justSaved.current = null;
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

  // Every filing cited anywhere in this thread, deduplicated. These are the documents
  // the report agent may pull in full, and they come from the citations rather than from
  // a picker — the reader already chose them by asking the questions.
  const citedDocumentIds = [
    ...new Set(
      history.flatMap((entry) =>
        (entry.citations ?? []).map((citation) => citation.document_id).filter(Boolean),
      ),
    ),
  ] as string[];

  /* Scrolling up while an answer streams releases the pin; arriving back at the bottom
     restores it. The rule itself lives in lib/follow.ts, where it is tested — the case
     that breaks naive versions is the page's own smooth scroll, every frame of which is
     far from the bottom. */
  function onScroll(): void {
    const el = scroller.current;
    if (!el) return;
    pinned.current = nextPinned(pinned.current, {
      y: el.scrollTop,
      lastY: lastY.current,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    });
    lastY.current = el.scrollTop;
  }

  // Keyed on the streaming entry's length too: during a stream the array length never
  // changes, so following the answer needs the growing text as a signal.
  const tail = history[history.length - 1];
  useEffect(() => {
    if (!follow || !pinned.current) return;
    foot.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [history.length, busy, tail?.content.length, follow]);

  /* Turning following back on means going to the bottom, whatever happened before —
     otherwise the checkbox appears to do nothing until the next token lands. */
  useEffect(() => {
    if (!follow) return;
    pinned.current = true;
    foot.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [follow]);

  async function ask(question: string) {
    if (!question || busy) return;

    const next: Entry[] = [...history, { role: 'user', content: question }];
    setHistory(next);
    setDraft('');
    setError(null);
    setBusy(true);

    // The assistant turn exists from the outset and fills in. The alternative — append it
    // once the answer is whole — is what makes a spinner the only thing to look at.
    const streamingIndex = next.length;
    setHistory([...next, { role: 'assistant', content: '', steps: [], streaming: true }]);

    const controller = new AbortController();
    abortRef.current = controller;

    // Tokens land in a ref and flush on an animation frame. Setting state per token re-runs
    // Answer's parse() over the whole answer on every one, which is quadratic and visible
    // as jank well before the answer is long.
    pending.current = '';
    let frame = 0;
    const flush = () => {
      frame = 0;
      const text = pending.current;
      if (!text) return;
      pending.current = '';
      setHistory((entries) =>
        entries.map((entry, i) =>
          i === streamingIndex ? { ...entry, content: entry.content + text } : entry,
        ),
      );
    };
    const patch = (change: (entry: Entry) => Entry) =>
      setHistory((entries) =>
        entries.map((entry, i) => (i === streamingIndex ? change(entry) : entry)),
      );

    try {
      let finalEntry: Entry | null = null;

      await streamChat(
        {
          // Empty turns are dropped rather than sent. Stopping a stream the instant it
          // starts leaves an assistant turn with no text, and the server rejects an
          // empty message — so the next question would fail for a reason that has
          // nothing to do with the next question.
          messages: next
            .filter(({ content }) => content.trim())
            .map(({ role, content }) => ({ role, content })),
          depth,
          references,
        },
        {
          onStep: (step) =>
            patch((entry) => {
              // Upsert by id: a finish replaces its start in place rather than adding a
              // second line saying the same search happened.
              const steps = [...(entry.steps ?? [])];
              const at = steps.findIndex((s) => s.id === step.id);
              if (at === -1) steps.push(step);
              else steps[at] = { ...steps[at], ...step };
              return { ...entry, steps };
            }),
          onToken: (text) => {
            pending.current += text;
            frame ||= requestAnimationFrame(flush);
          },
          onCitations: ({ from, citations }) =>
            // Written at the given offset rather than appended, so a repeated frame cannot
            // duplicate passages and break the positional [n] mapping.
            patch((entry) => {
              const merged = [...(entry.citations ?? [])];
              citations.forEach((citation, i) => (merged[from + i] = citation));
              return { ...entry, citations: merged };
            }),
          onMetrics: (metrics) => patch((entry) => ({ ...entry, metrics })),
          onDone: ({ response, citations }) => {
            if (frame) cancelAnimationFrame(frame);
            pending.current = '';
            // The agent's own text, not the accumulated one: what gets saved is then
            // exactly what it produced.
            finalEntry = { role: 'assistant', content: response, citations };
            // Merged, not replaced: steps and metrics arrived earlier in the stream and
            // are not part of the saved turn, so overwriting the entry wholesale erases
            // the run's own history right as it finishes.
            patch((entry) => ({ ...entry, ...finalEntry!, streaming: false }));
          },
        },
        controller.signal,
      );

      if (finalEntry) {
        const updated: Entry[] = [...next, finalEntry];
        // Saved once the answer lands — a question with no answer is noise in the rail.
        const saved = await saveThread({ id: threadId, messages: updated }).catch(() => null);
        if (saved && !threadId) {
          justSaved.current = saved._id;
          navigate(`/chat/${saved._id}`, { replace: true });
        }
        refreshThreads();
      }
    } catch (err) {
      if (frame) cancelAnimationFrame(frame);
      // A deliberate stop is not a failure; the partial answer stays on screen.
      if (controller.signal.aborted) {
        patch((entry) => ({ ...entry, streaming: false, stopped: true }));
      } else {
        // Drop the empty assistant turn — the question stays, so it can be retried
        // without retyping.
        setHistory(next);
        setError(err instanceof ApiError ? err.message : 'That answer did not arrive. Try again.');
      }
    } finally {
      abortRef.current = null;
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
        {busy ? (
          // Stop rather than a disabled send: a deep answer can run for a minute, and
          // leaving no way out means the only option is reloading the page.
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            aria-label="Stop generating"
            className="hover-elevate grid size-8 shrink-0 place-items-center rounded-md border border-border"
          >
            <Square className="size-3 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={draft.trim().length === 0}
            aria-label="Send"
            className="hover-elevate grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-35"
          >
            <ArrowUp className="size-4" />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => setGuided(true)}
        className="hover-elevate mt-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground"
      >
        <Wand2 className="size-3" />
        Build a question
      </button>

      <AskControls
        depth={depth}
        onDepth={(value) => {
          setDepth(value);
          write(DEPTH_KEY, value);
        }}
        follow={follow}
        onFollow={(value) => {
          setFollow(value);
          write(FOLLOW_KEY, String(value));
        }}
        disabled={busy}
      />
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
          <button
            type="button"
            onClick={() => setGuided(true)}
            className="hover-elevate flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-primary"
          >
            <Wand2 className="size-3.5" />
            Build a question
          </button>
        </div>

        <PromptModal open={guided} onClose={() => setGuided(false)} onSubmit={(q) => void ask(q)} />

        {error && <p className="mt-6 text-center text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Writing a report is about the conversation as a whole, so it sits above the
          thread rather than beside the composer, which is about the next question. */}
      {history.length > 0 && (
        <div className="flex justify-end border-b border-border px-4 py-2">
          <button
            type="button"
            onClick={() => setReporting(true)}
            disabled={busy}
            className="hover-elevate bordered flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm disabled:opacity-40"
          >
            <FileText className="size-3.5" />
            Write a report
          </button>
        </div>
      )}

      <div className="stream" ref={scroller} onScroll={onScroll}>
        <div className="measure mx-auto space-y-8 px-4 py-8">
          {history.map((entry, index) =>
            entry.role === 'user' ? (
              <p key={index} className="bubble whitespace-pre-wrap">
                {entry.content}
              </p>
            ) : (
              <article key={index} className="space-y-5">
                <RunSteps steps={entry.steps ?? []} streaming={entry.streaming} />
                <p className="label">Answer</p>
                <Answer
                  streaming={entry.streaming}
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
                {entry.stopped && <p className="label">Stopped</p>}

                {!entry.streaming && entry.content && (
                  <AnswerActions
                    question={history[index - 1]?.content ?? ''}
                    answer={entry.content}
                    citations={entry.citations ?? []}
                    threadId={threadId}
                    index={index}
                  />
                )}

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

                {entry.metrics && <RunMetrics metrics={entry.metrics} />}
              </article>
            ),
          )}

          <PromptModal
            open={guided}
            onClose={() => setGuided(false)}
            onSubmit={(q) => void ask(q)}
          />

          <ReportDialog
            open={reporting}
            onClose={() => setReporting(false)}
            messages={history.map(({ role, content }) => ({ role, content }))}
            documentIds={citedDocumentIds}
            threadId={threadId}
          />

          {/* Only until the first step lands — after that RunSteps says something real,
              and two progress indicators at once read as one of them being stuck. */}
          {busy && (tail?.steps?.length ?? 0) === 0 && (
            <p className="text-sm text-muted-foreground">Thinking…</p>
          )}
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
