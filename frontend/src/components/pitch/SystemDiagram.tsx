import { Fragment } from 'react';

/**
 * The system as a ladder: a request falling from the browser to the model, with the
 * stores hanging off the process that owns them.
 *
 * Every row carries one line of why it is built that way, because the shape of the
 * system is the argument — a box diagram with no consequences attached is decoration.
 * The engineering version, with every route and failure path, lives on /docs.
 */

type Store = { name: string; holds: string };
type Row = {
  name: string;
  stack: string;
  owns: string;
  consequence: string;
  edge?: string;
  stores?: Store[];
};

const ROWS: Row[] = [
  {
    name: 'The interface',
    stack: 'React · two screens',
    owns: 'Chat, where citations sit in the margin beside the claim they support, and the filing viewer, which opens at the cited sentence with it highlighted.',
    consequence: 'Reading an answer and auditing it are the same motion.',
    edge: 'HTTPS · cookie session',
  },
  {
    name: 'The API',
    stack: 'Node · Express',
    owns: 'Sessions, saved threads and the filing catalogue. It holds no model SDK and no API key — the one box exposed to the internet is the one with no credentials worth stealing.',
    consequence: 'A captured request header expires in five minutes and works nowhere else.',
    edge: 'HMAC over timestamp + method + path · 300-second window',
    stores: [{ name: 'MongoDB', holds: 'threads, catalogue, accounts' }],
  },
  {
    name: 'The agent',
    stack: 'Python · LangChain',
    owns: 'Every model call and every retrieval. One tool, rag_search, which searches the corpus by meaning and narrows to a single company when you name one.',
    consequence: 'The model and the embedding can be swapped without touching the app.',
    edge: 'model calls, traced end to end',
    stores: [
      { name: 'S3 Vector Bucket', holds: 'embeddings + passage text' },
      { name: 'S3', holds: 'the original filings' },
    ],
  },
  {
    name: 'Anthropic · LangSmith',
    stack: 'external',
    owns: 'The model that writes the answer, and a recorded trace of every run — what was retrieved, what it cost, how long it took.',
    consequence: 'Any answer can be reconstructed months later.',
  },
];

export function SystemDiagram() {
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_17rem]">
      {ROWS.map((row, i) => (
        <Fragment key={row.name}>
          <div>
            <div className="rounded-lg border border-border bg-card p-6">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="font-display text-xl font-semibold">{row.name}</h3>
                <p className="font-mono text-xs text-primary">{row.stack}</p>
              </div>
              <p className="mt-3 max-w-xl text-sm text-muted-foreground">{row.owns}</p>
              <p className="band band-accent mt-4 max-w-xl text-sm">{row.consequence}</p>
            </div>

            {row.edge && (
              <div className="flex items-center gap-3 py-3 pl-6">
                <span aria-hidden="true" className="font-mono text-muted-foreground">
                  ↓
                </span>
                <span className="label">{row.edge}</span>
              </div>
            )}
          </div>

          {/* The stores for this process. Empty cells keep the ladder aligned. */}
          <div className="relative flex flex-col gap-3 pb-3 lg:pb-0 lg:pl-8">
            {row.stores?.map((store, j) => (
              <div key={store.name} className="relative rounded-lg border border-border p-4">
                {/* The tie back to the process that owns it. */}
                <span
                  aria-hidden="true"
                  className={`absolute top-7 right-full hidden w-8 border-t border-dashed border-border lg:block ${
                    j > 0 ? 'lg:hidden' : ''
                  }`}
                />
                <p className="font-mono text-xs">{store.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{store.holds}</p>
              </div>
            ))}
            {i === ROWS.length - 1 && (
              <p className="label mt-1 lg:pt-7">One filing keeps one id in all three stores</p>
            )}
          </div>
        </Fragment>
      ))}
    </div>
  );
}
