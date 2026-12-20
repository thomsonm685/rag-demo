import { useEffect, useRef, useState } from 'react';
import { getCorpus } from '@/lib/api.ts';

/**
 * Guided questions.
 *
 * A blank box is the hardest thing to answer. These are the questions worth asking,
 * with the parts that change — which company, which form, which year — left as slots.
 *
 * Built on a native `<dialog>` rather than a library: the browser already supplies the
 * focus trap, the backdrop, Escape, and returning focus to whatever opened it. The same
 * choice `ReferencesDialog` makes, for the same reason.
 */

type SlotKind = 'ticker' | 'ticker2' | 'form' | 'year' | 'text';

interface Template {
  id: string;
  label: string;
  /** `{slot}` markers are replaced by what the reader chooses. */
  pattern: string;
  slots: SlotKind[];
  hint: string;
}

const TEMPLATES: Template[] = [
  {
    id: 'risk',
    label: 'What a company discloses as a risk',
    pattern: 'What does {ticker} disclose about {text} in its {form} filings?',
    slots: ['ticker', 'form', 'text'],
    hint: 'One company, one topic, straight from the risk factors.',
  },
  {
    id: 'compare',
    label: 'Compare two companies on the same topic',
    pattern: 'Compare how {ticker} and {ticker2} describe {text}. Note where they differ.',
    slots: ['ticker', 'ticker2', 'text'],
    hint: 'The question that would otherwise mean reading two filings end to end.',
  },
  {
    id: 'change',
    label: 'What changed since a given year',
    pattern:
      'How has {ticker} changed the way it describes {text} since {year}? Quote the language from each period.',
    slots: ['ticker', 'year', 'text'],
    hint: 'In disclosure, the wording usually changes before the numbers do.',
  },
  {
    id: 'across',
    label: 'One question, every company',
    pattern:
      'Which companies in the corpus identify {text} as a material risk, and how do they frame it?',
    slots: ['text'],
    hint: 'Screens the whole corpus rather than a shortlist someone picked first.',
  },
];

const FORMS = ['10-K', '10-Q', 'any'];

const TEXT_LABEL: Record<string, string> = {
  risk: 'Topic',
  compare: 'Topic',
  change: 'Topic',
  across: 'Risk or theme',
};

export function PromptModal({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (question: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tickers, setTickers] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Template>(TEMPLATES[0]!);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  // The live ticker list, so the options are what is actually indexed rather than a
  // hard-coded list that drifts the moment a filing is added.
  useEffect(() => {
    if (!open || tickers.length) return;
    void getCorpus()
      .then((corpus) => setTickers(corpus.tickers))
      .catch(() => undefined);
  }, [open, tickers.length]);

  const value = (slot: string) => values[`${chosen.id}:${slot}`] ?? '';
  const set = (slot: string, next: string) =>
    setValues((all) => ({ ...all, [`${chosen.id}:${slot}`]: next }));

  const ready = chosen.slots.every((slot) => value(slot).trim());

  const compose = () =>
    chosen.pattern.replace(/\{(\w+)\}/g, (_, slot: string) => {
      const raw = value(slot).trim();
      // `any` is the opt-out on the form select: leaving the word in would ask the agent
      // to look for a filing type called "any".
      if (slot === 'form' && raw === 'any') return '10-K and 10-Q';
      return raw;
    });

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => {
        // Clicking the backdrop closes. The dialog itself is the only child, so a click
        // whose target is the dialog element landed outside the content.
        if (event.target === dialog.current) onClose();
      }}
      // `m-auto` is load-bearing: a native dialog centres itself with `margin: auto`,
      // and Tailwind's reset zeroes it, so without this it pins to the top-left corner.
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-0 text-foreground backdrop:bg-black/50"
    >
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-base">Build a question</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick a shape, fill in the parts that change.
        </p>
      </div>

      <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
        <div className="register border-t border-border">
          {TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => setChosen(template)}
              data-selected={template.id === chosen.id}
              className="hover-elevate block w-full px-2 py-2.5 text-left"
            >
              <span className="text-sm font-medium">{template.label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{template.hint}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-3">
          {chosen.slots.map((slot) => (
            <label key={slot} className="block">
              <span className="label">
                {slot === 'ticker' && 'Company'}
                {slot === 'ticker2' && 'Compared with'}
                {slot === 'form' && 'Filing type'}
                {slot === 'year' && 'Since'}
                {slot === 'text' && (TEXT_LABEL[chosen.id] ?? 'Topic')}
              </span>

              {slot === 'ticker' || slot === 'ticker2' ? (
                <select
                  value={value(slot)}
                  onChange={(event) => set(slot, event.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  <option value="">Choose…</option>
                  {tickers.map((ticker) => (
                    <option key={ticker} value={ticker}>
                      {ticker}
                    </option>
                  ))}
                </select>
              ) : slot === 'form' ? (
                <select
                  value={value(slot)}
                  onChange={(event) => set(slot, event.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  <option value="">Choose…</option>
                  {FORMS.map((form) => (
                    <option key={form} value={form}>
                      {form}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={slot === 'year' ? 'number' : 'text'}
                  value={value(slot)}
                  onChange={(event) => set(slot, event.target.value)}
                  placeholder={
                    slot === 'year' ? '2023' : 'supply concentration, regulatory exposure…'
                  }
                  className="mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm placeholder:text-muted-foreground"
                />
              )}
            </label>
          ))}
        </div>

        {/* The composed question, shown before it is sent. The point of the modal is to
            make the question better, which is hard to judge without seeing it. */}
        <div className="band band-accent mt-5">
          <p className="label">Your question</p>
          <p className="mt-1 text-sm">
            {ready ? (
              compose()
            ) : (
              <span className="text-muted-foreground">Fill in the fields above.</span>
            )}
          </p>
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={onClose}
          className="hover-elevate rounded-md px-3 py-1.5 text-sm text-muted-foreground"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            onSubmit(compose());
            onClose();
          }}
          className="hover-elevate rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-40"
        >
          Ask
        </button>
      </div>
    </dialog>
  );
}
