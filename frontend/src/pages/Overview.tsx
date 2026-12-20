import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicNav } from '@/components/pitch/PublicNav.tsx';
import { CoverageGrid } from '@/components/pitch/CoverageGrid.tsx';
import { FlowDiagram } from '@/components/pitch/FlowDiagram.tsx';
import { NeedleDiagram } from '@/components/pitch/NeedleDiagram.tsx';
import { getCorpus, type Corpus } from '@/lib/api.ts';

/**
 * The public pitch at /overview.
 *
 * A pitch, not a landing page: claims carry a figure or a graphic, prose is cut to the
 * line that states the point, and the only call to action is the one in the nav. Nothing
 * here is shared with the app, and every number was measured from the running system.
 */

const COMPARISON: [string, string, string][] = [
  ['Coverage per question', 'Three companies', 'Every company, every filing'],
  ['Time to an answer', 'An afternoon', 'Under a minute'],
  ['Pages actually read', 'The first twenty', 'All of them'],
  ['Checking the claim', 'Repeat the work', 'Open the cited passage'],
];

const VALUE: [string, string, string][] = [
  [
    'Diligence',
    'Screen a target’s disclosed risk in the time it takes to read one page.',
    'Every claim sourced to a filing an IC can open.',
  ],
  [
    'Monitoring',
    'Ask the same question of the same company across four years of filings.',
    'Language that changed between years is what the change in risk looks like.',
  ],
  [
    'Comparables',
    'Put one question to six companies at once.',
    'Six sourced answers, side by side, in the same pass.',
  ],
];

const SOURCES: [string, string, string][] = [
  [
    '2',
    '0.519',
    'Because the Company currently obtains certain components from single or limited sources, the Company is subject to significant supply and pricing risks.',
  ],
  [
    '5',
    '0.522',
    'Many components, including those available from multiple sources, are at times subject to industry-wide shortages and significant commodity pricing fluctuations.',
  ],
  [
    '7',
    '0.487',
    'Supply disruptions could arise from financial distress, industrial accidents, natural or man-made disasters, trade disputes, or public health issues.',
  ],
];

export function OverviewPage() {
  const [corpus, setCorpus] = useState<Corpus | null>(null);

  useEffect(() => {
    document.title = 'Haystack — research with receipts';
    // Read live so the figures follow the corpus. A failure leaves them blank rather
    // than showing a stale number that was true when the page was written.
    void getCorpus()
      .then(setCorpus)
      .catch(() => undefined);
  }, []);

  const figures: [string, string][] = corpus
    ? [
        [corpus.filings.toLocaleString(), corpus.filings === 1 ? 'filing' : 'filings'],
        [corpus.companies.toLocaleString(), corpus.companies === 1 ? 'company' : 'companies'],
        // Approximate on purpose: a filing with no catalogue row has no exact count, so
        // its passages are derived from its size.
        [`~${corpus.passages.toLocaleString()}`, 'passages'],
        // A single-year corpus reads as "2026", not "2026–26".
        [
          !corpus.firstYear || !corpus.lastYear
            ? '—'
            : corpus.firstYear === corpus.lastYear
              ? corpus.firstYear
              : `${corpus.firstYear}–${corpus.lastYear.slice(2)}`,
          corpus.firstYear === corpus.lastYear ? 'year' : 'years',
        ],
      ]
    : [];

  return (
    <div className="min-h-screen">
      <PublicNav />

      <main>
        {/* the claim */}
        <section className="slide mx-auto max-w-6xl px-6">
          <p className="label">Investment research · SEC filings</p>
          <h1 className="headline mt-6 max-w-5xl">
            Every answer arrives with the filing it came from.
          </h1>
          <p className="mt-7 max-w-2xl text-lg text-muted-foreground">
            Ask in plain English. Get a written answer in which every claim is numbered to the
            passage that supports it.
          </p>

          <div className="mt-16 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end">
            <div>
              <p className="label">A 10-K, by the page. One of them holds the answer.</p>
              <div className="mt-4">
                <NeedleDiagram />
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-8 gap-y-8">
              {figures.map(([figure, label]) => (
                <div key={label}>
                  <dt className="font-mono text-3xl tracking-tight">{figure}</dt>
                  <dd className="mt-1 text-sm text-muted-foreground">{label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* what changes, as a table of claims */}
        <section className="edge bg-sidebar">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">What changes</p>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="label">
                    <th className="py-3 pr-8 font-semibold">&nbsp;</th>
                    <th className="py-3 pr-8 font-semibold">Reading by hand</th>
                    <th className="py-3 font-semibold text-primary">With Haystack</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map(([metric, before, after]) => (
                    <tr key={metric} className="border-t border-border">
                      <td className="py-5 pr-8 text-sm text-muted-foreground">{metric}</td>
                      <td className="py-5 pr-8 font-display text-lg text-muted-foreground">
                        {before}
                      </td>
                      <td className="py-5 font-display text-lg font-semibold">{after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* the artefact */}
        <section className="edge">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">A real answer, verbatim from a live run</p>

            <div className="mt-8 grid gap-10 lg:grid-cols-2">
              <div>
                <p className="bubble ml-0 max-w-none">
                  What supply chain risks does Apple disclose?
                </p>
                <p className="label mt-7">Answer</p>
                <div className="apparatus mt-3">
                  <div className="markers flex flex-wrap items-start gap-x-1 pt-px sm:flex-col sm:items-end sm:gap-x-0">
                    {['2', '5', '7'].map((n) => (
                      <span key={n} className="marker" aria-hidden="true">
                        {n}
                      </span>
                    ))}
                  </div>
                  <p>
                    Apple relies on single- or limited-source suppliers and outsourcing partners —
                    many concentrated in single locations in Asia — for custom components and nearly
                    all final assembly, exposing it to supply and pricing risks, industry-wide
                    shortages such as semiconductors, and disruption from trade disputes or public
                    health issues.
                  </p>
                </div>
              </div>

              <div>
                <p className="label">Sources · 10 returned, 3 shown</p>
                <div className="register mt-3 border-t border-border">
                  {SOURCES.map(([n, score, quote]) => (
                    <div key={n} className="apparatus py-4">
                      <div className="pt-0.5 text-right font-mono text-[11px] text-primary">
                        {n}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-x-4 font-mono text-xs">
                          <span>AAPL</span>
                          <span className="text-muted-foreground">10-K</span>
                          <span className="text-muted-foreground">2022-10-28</span>
                          <span className="ml-auto text-muted-foreground">{score}</span>
                        </div>
                        <p className="band mt-2 text-sm text-muted-foreground">{quote}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* the mechanism */}
        <section className="edge bg-sidebar">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">How it works</p>
            <div className="mt-8">
              <FlowDiagram />
            </div>
          </div>
        </section>

        {/* coverage, shown */}
        <section className="edge">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">
              What is indexed
              {corpus ? ` · ${corpus.companies} companies, ${corpus.filings} filings` : ''}
            </p>
            <div className="mt-8">
              <CoverageGrid tickers={corpus?.tickers ?? []} />
            </div>
            <p className="mt-6 max-w-2xl text-sm text-muted-foreground">
              Adding a company is one upload. The corpus is whatever you put in it.
            </p>
          </div>
        </section>

        {/* value, by use */}
        <section className="edge bg-sidebar">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">Where it pays</p>
            <div className="mt-8 grid gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-3">
              {VALUE.map(([title, what, why]) => (
                <div key={title} className="bg-card p-7">
                  <h2 className="font-display text-xl font-semibold">{title}</h2>
                  <p className="mt-3 text-sm">{what}</p>
                  <p className="band mt-4 text-sm text-muted-foreground">{why}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* the one loud moment */}
        <section className="accent-ground edge">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">The point</p>
            <p className="headline-sm mt-6 max-w-4xl">
              The reading is the cost. The missing citation is the risk. This removes both in the
              same step.
            </p>
          </div>
        </section>

        {/* limits */}
        <section className="edge">
          <div className="slide-tight mx-auto max-w-6xl px-6">
            <p className="label">Scope</p>
            <ul className="mt-8 grid gap-8 sm:grid-cols-3">
              {[
                [
                  'Filings only',
                  'No news, no broker research, nothing after the latest filing date.',
                ],
                [
                  'No recommendation',
                  'It reports what was disclosed. The judgement stays with the analyst.',
                ],
                [
                  'It says when it cannot',
                  'An answer with no references is a signal, not a result.',
                ],
              ].map(([title, body]) => (
                <li key={title} className="band">
                  <h2 className="font-display text-base font-semibold">{title}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="edge">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-10">
          <p className="label">
            Sources are SEC EDGAR filings · figures measured from the running system
          </p>
          <Link to="/docs" className="label ml-auto underline-offset-4 hover:underline">
            How it is built
          </Link>
        </div>
      </footer>
    </div>
  );
}
