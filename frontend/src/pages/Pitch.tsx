import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicNav } from '@/components/pitch/PublicNav.tsx';
import { SystemDiagram } from '@/components/pitch/SystemDiagram.tsx';
import { getCorpus, type Corpus } from '@/lib/api.ts';

/**
 * The project review at /pitch.
 *
 * What was asked for, what exists, what it is worth, and what is left — in that order.
 * Distinct from /overview, which pitches the product to someone who has not seen it;
 * this one answers "did we build the thing, and is it any good" for the person who
 * commissioned it.
 *
 * Status is stated plainly, including where it is partial. A review that marks everything
 * green is not a review.
 */

type Status = 'met' | 'partial' | 'open';

const CHIP: Record<Status, [string, string]> = {
  met: ['chip', 'Met'],
  partial: ['chip chip-monitor', 'Partly'],
  open: ['chip chip-quiet', 'Open'],
};

const PROBLEM: [string, string][] = [
  [
    'Human attention is the bottleneck, not information',
    'Everything a fund needs about a public company is already written down and free. The constraint is that reading it costs a senior person their day, and there is only so much day. Every filing that goes unread is a decision made on less than what was available.',
  ],
  [
    'Fatigue decides what gets read, and nobody records it',
    'The risk factors and the MD&A get real attention. By the footnotes, the commitments and the segment detail, the reader is three hours in and skimming — and that is precisely where the obligations and the quiet restatements live. The skim leaves no trace, so nobody downstream knows which parts were actually read.',
  ],
  [
    'Opportunities close before the reading finishes',
    'A deal window, an earnings reaction or a distressed seller does not wait for a full diligence read. Slow understanding is indistinguishable from no understanding: the position you could not get conviction on in time is a position someone else took.',
  ],
  [
    'Coverage is traded away for depth',
    'There is no way to ask one question of fifty companies at once, so the list gets cut to what a team can physically read. The cut happens before any analysis — which means the screen itself, the least examined step, decides what the fund ever looks at.',
  ],
  [
    'Work done once cannot be reused',
    'What an analyst learned last quarter lives in their head and a spreadsheet. The next person asking the same question starts from the filing again, and neither answer can be checked by anyone who was not there.',
  ],
  [
    'A general chatbot cannot be trusted with this',
    'It has not read these filings and will write a confident paragraph with nothing behind it. For a document that moves capital, an answer you cannot trace is worse than no answer — it is a wrong answer that reads like a right one.',
  ],
];

const GOALS: [Status, string, string][] = [
  [
    'met',
    'One question, answered across every filing at once',
    'Ask in plain English. The answer comes back written, with every claim numbered to the passage behind it. No search syntax, no picking a document first, no reading order to decide.',
  ],
  [
    'met',
    'A day of reading compressed into a prompt',
    'A question that meant opening six 10-Ks and finding the right section in each returns in about twenty seconds — against the whole corpus, not the six you had time for.',
  ],
  [
    'met',
    'Ingest at the scale the firm actually holds',
    'The corpus loads with one command: it reads each filing’s header, splits it into passages, stamps every passage with the company, form and date, and embeds the lot — resuming where it stopped if it is interrupted.',
  ],
  [
    'partial',
    'Surface what a tired reader would have walked past',
    'Retrieval weights a footnote the same as a summary, so the overlooked passages compete on merit rather than on page number. Demonstrated, not yet proven: retrieval quality is unmeasured, which is the first item on the roadmap below.',
  ],
  [
    'open',
    'Cross-reference company actions against government regulation',
    'Needs a second corpus. The ingest is format-driven, so regulatory text goes down the same pipeline — but nothing has been loaded and nothing has been tested, so it is an intention rather than a feature.',
  ],
];

/** Each benefit as the work it replaces, then what it becomes. */
const BENEFITS: [string, string, string][] = [
  [
    'Screening stops being rationed',
    'Fifty candidates cut to the eight someone has time to read.',
    'Ask all fifty the same question in one pass and let the answers do the cutting. The shortlist becomes an output of analysis rather than a constraint on it.',
  ],
  [
    'Conviction arrives while the window is open',
    'Two days to get comfortable enough to move on a name.',
    'Twenty seconds to the sourced version of the same answer, so the remaining time goes to judgement instead of retrieval.',
  ],
  [
    'A memo a partner can audit without re-reading',
    'Claims in a deck that trace back to one analyst’s notes.',
    'Every sentence carries a reference and one click opens that filing at that passage. Diligence becomes checkable by someone who was not in the room.',
  ],
  [
    'The whole document, not the first twenty pages',
    'Coverage that falls off exactly where the surprises are.',
    'Uniform attention through the footnotes, the commitments and the segment detail — the parts that are disclosed precisely because they have to be, and read least.',
  ],
  [
    'Language drift as an early signal',
    'Year-over-year comparison done by memory, if at all.',
    'Every passage carries its filing date across a decade. In disclosure, the wording changes a year or two before the numbers do.',
  ],
  [
    'Junior work with senior sourcing',
    'Quality that depends on who happened to do the read.',
    'The citation discipline is structural, not a habit someone has to be trained into. The floor on an answer stops depending on the person asking.',
  ],
];

/**
 * The roadmap as given by the client, ordered by what unblocks the most. Each item
 * carries what it is worth, not just what it is.
 */
const NEXT: [string, string, string][] = [
  [
    'Now',
    'Benchmark the embedding models',
    'Relevance on correct passages currently sits around 0.46–0.52, which is mediocre for cosine similarity. An evaluation set plus a bake-off between finance-tuned models is the single largest unknown in the system — every other improvement is built on what retrieval returns.',
  ],
  [
    'Now',
    'Optimise from telemetry and monitoring',
    'Every run is already traced in LangSmith: what was retrieved, what it cost, how long it took. Reading those traces tells you which questions retrieve badly, where the latency is, and what the real per-answer cost is — tuning on evidence rather than intuition.',
  ],
  [
    'Now',
    'Stronger authentication',
    'Today it is email and password with sign-up closed. Before anything non-public goes in, that needs SSO against the firm’s identity provider, enforced MFA, and per-document access rules — the gate has to be real before the contents are sensitive.',
  ],
  [
    'Next',
    'An LLM in the middle to extract metadata reliably',
    'Filing identity is currently parsed from a header block, which works for a clean SEC export and nothing else. A model that reads the first page and returns company, form, period and jurisdiction makes the ingest accept anything — and that is what opens the door to non-SEC documents.',
  ],
  [
    'Next',
    'More sources, with a real upload and management screen',
    '8-Ks, proxies, S-1s, transcripts, broker research and eventually CIMs and data-room documents. Plus a page to see what is loaded, re-index it, correct its metadata and delete it — document management is the difference between a demo corpus and a library the firm runs on.',
  ],
  [
    'Next',
    'Multiple agents with a routing layer',
    'One agent answering everything is a ceiling. A router that sends a comparison question, a single-document question and a numbers question to specialists — each with its own tools and prompt — raises answer quality without making any one prompt longer.',
  ],
  [
    'Next',
    'Export an answer as a PDF or a report',
    'An answer with its citations is already most of a memo. Exporting it — references intact and resolvable — is what moves this from a research tool into the document the investment committee actually reads.',
  ],
  [
    'Later',
    'A live feed for incoming data',
    'Watch EDGAR and ingest filings as they are published, rather than loading them by hand. This is the step that turns the corpus from a snapshot into something that is current by default.',
  ],
  [
    'Later',
    'A standing opportunity report, daily or on a news webhook',
    'The highest-value item on this list. Saved questions re-run themselves against new filings and news, and what changed arrives before anyone thought to ask — the system moves from answering questions to raising them.',
  ],
  [
    'Later',
    'Wiki-style retrieval',
    'Let the corpus build and maintain its own linked entries per company and theme, so repeat questions read a maintained page instead of re-deriving the answer. Worth exploring once retrieval quality is measured and the corpus is large enough to repeat itself.',
  ],
];

const OPEN_QUESTIONS: [string, string][] = [
  ['Government regulation corpus?', 'Not loaded. Changes what cross-referencing is possible.'],
  [
    'Web search for recent events?',
    'Not wired. Today it knows nothing after the latest filing date.',
  ],
  [
    'Direct SEC ingest pipeline?',
    'Filings are loaded by hand or by script. Pulling from EDGAR directly is a day’s work.',
  ],
  [
    'How should the firm access it?',
    'Currently a signed-in web app. Decides hosting, tenancy and whether documents stay private per user.',
  ],
];

export function PitchPage() {
  const [corpus, setCorpus] = useState<Corpus | null>(null);

  useEffect(() => {
    document.title = 'Haystack — the project';
    void getCorpus()
      .then(setCorpus)
      .catch(() => undefined);
  }, []);

  return (
    <div className="min-h-screen">
      <PublicNav />

      <main className="mx-auto max-w-6xl px-6">
        <section className="slide-tight">
          <p className="label">Project review</p>
          <h1 className="headline mt-6 max-w-4xl">What we set out to build, and what exists.</h1>
          <p className="mt-7 max-w-2xl text-lg text-muted-foreground">
            A system that reads SEC filings and answers questions about them with the evidence
            attached.
          </p>
        </section>

        {/* 0 — The problem */}
        <section className="edge slide-tight">
          <p className="label">00 · The problem</p>
          <h2 className="headline-sm mt-5">
            The reading is the bottleneck, and the bottleneck is a person.
          </h2>
          <p className="mt-6 max-w-2xl text-muted-foreground">
            Every company a fund looks at has already written down its risks, its obligations and
            its own account of the year. Nobody disputes the value of reading it. The friction is
            entirely in the retrieval.
          </p>

          <div className="register mt-12 border-t border-border">
            {PROBLEM.map(([pain, body], i) => (
              <div
                key={pain}
                className="grid gap-3 py-6 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-8"
              >
                <p className="label pt-1.5">{String(i + 1).padStart(2, '0')}</p>
                <div>
                  <h3 className="font-display text-lg font-semibold">{pain}</h3>
                  <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{body}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="accent-ground mt-12 max-w-3xl rounded-lg p-7 font-display text-xl leading-snug">
            The cost is not the reading. It is the opportunities that close while the reading is
            still happening — and the fact that what was read leaves no trace anyone else can check.
          </p>
        </section>

        {/* 1 — Goals */}
        <section className="edge slide-tight">
          <p className="label">01 · Goals</p>
          <h2 className="headline-sm mt-5">Every goal, and where it honestly stands.</h2>
          <p className="mt-6 max-w-2xl text-muted-foreground">
            Five goals came out of the original brief. Three are working today, one is demonstrated
            but unproven, and one has not been started. Marked as they are rather than as they were
            hoped.
          </p>

          <div className="register mt-10 border-t border-border">
            {GOALS.map(([status, goal, note]) => {
              const [chipClass, chipLabel] = CHIP[status];
              return (
                <div
                  key={goal}
                  className="grid gap-3 py-6 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-8"
                >
                  <div>
                    <span className={chipClass}>{chipLabel}</span>
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold">{goal}</h3>
                    <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{note}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2 — What we built */}
        <section className="edge slide-tight">
          <p className="label">02 · What we built</p>
          <h2 className="headline-sm mt-5">
            Three processes, three stores, one path through them.
          </h2>
          <p className="mt-6 max-w-2xl text-muted-foreground">
            A question falls down this ladder and the answer comes back up it. The split is not
            architectural taste: it is what lets the firm change models, keep keys off the public
            box, and reconstruct any answer after the fact.
          </p>

          <div className="mt-12">
            <SystemDiagram />
          </div>

          {corpus && (
            <dl className="mt-14 grid grid-cols-2 gap-x-8 gap-y-8 border-t border-border pt-10 sm:grid-cols-4">
              {[
                [corpus.filings.toLocaleString(), 'filings indexed'],
                [corpus.companies.toLocaleString(), 'companies'],
                [`~${corpus.passages.toLocaleString()}`, 'retrievable passages'],
                [`${corpus.firstYear}–${String(corpus.lastYear).slice(-2)}`, 'years covered'],
              ].map(([figure, label]) => (
                <div key={label}>
                  <dt className="font-mono text-2xl tracking-tight">{figure}</dt>
                  <dd className="mt-1 text-sm text-muted-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        {/* 3 — Benefits */}
        <section className="edge slide-tight">
          <p className="label">03 · Benefits</p>
          <h2 className="headline-sm mt-5">What changes about the work.</h2>
          <p className="mt-6 max-w-2xl text-muted-foreground">
            Left is what the task costs today. Right is what it becomes.
          </p>

          <div className="register mt-12 border-t border-border">
            {BENEFITS.map(([title, today, now]) => (
              <div key={title} className="py-7">
                <h3 className="font-display text-lg font-semibold">{title}</h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-10">
                  <p className="band text-sm text-muted-foreground line-through decoration-border">
                    {today}
                  </p>
                  <p className="band band-accent text-sm">{now}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4 — Where to go next */}
        <section className="edge slide-tight">
          <p className="label">04 · Where to go next</p>
          <h2 className="headline-sm mt-5">Your list, ordered by what unblocks the most.</h2>
          <p className="mt-6 max-w-2xl text-muted-foreground">
            Measuring retrieval comes first because everything else compounds on top of what it
            returns. The standing opportunity report is the item that changes what the system is
            for.
          </p>

          <div className="register mt-10 border-t border-border">
            {NEXT.map(([when, title, body]) => (
              <div
                key={title}
                className="grid gap-3 py-6 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-8"
              >
                <p className="label pt-1">{when}</p>
                <div>
                  <h3 className="font-display text-lg font-semibold">{title}</h3>
                  <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{body}</p>
                </div>
              </div>
            ))}
          </div>

          <h3 className="headline-sm mt-16 !text-2xl">Still your call</h3>
          <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
            Four questions from the original brief that are still open. Each one changes what gets
            built next.
          </p>
          <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
            {OPEN_QUESTIONS.map(([question, note]) => (
              <div key={question} className="bg-card p-6">
                <h4 className="font-display text-base font-semibold">{question}</h4>
                <p className="mt-2 text-sm text-muted-foreground">{note}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="edge">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-10">
          <p className="label">Figures measured from the running system</p>
          <Link to="/docs" className="label ml-auto underline-offset-4 hover:underline">
            Technical reference
          </Link>
        </div>
      </footer>
    </div>
  );
}
