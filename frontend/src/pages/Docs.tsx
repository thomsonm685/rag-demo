import { useEffect, useRef, useState } from 'react';
import { PublicNav } from '@/components/pitch/PublicNav.tsx';
import { useTheme } from '@/lib/theme.ts';

/**
 * The technical companion to /overview, at /docs.
 *
 * Mermaid is imported dynamically and only on this route. It is a large dependency and
 * nobody asking a question about a filing should pay for it — a static import would put
 * it in the main bundle for every page.
 */
export function DocsPage() {
  const { theme } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function draw() {
      try {
        const [{ default: mermaid }, source] = await Promise.all([
          import('mermaid'),
          fetch('/system-flow.mmd').then((r) => {
            if (!r.ok) throw new Error(`${r.status}`);
            return r.text();
          }),
        ]);
        if (cancelled) return;

        // `base` plus explicit variables rather than the stock dark theme, which is
        // indigo and fights the palette. These mirror the tokens in index.css.
        const dark = theme === 'dark';
        mermaid.initialize({
          startOnLoad: false,
          theme: 'base',
          securityLevel: 'strict',
          fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
          themeVariables: {
            background: dark ? '#182e37' : '#f7f8f5',
            primaryColor: dark ? '#1e3741' : '#e8ebe5',
            primaryTextColor: dark ? '#dce4e5' : '#0d1a1f',
            primaryBorderColor: dark ? '#2e4650' : '#b9c2bb',
            lineColor: dark ? '#8fa3a8' : '#5a6b70',
            secondaryColor: dark ? '#13232b' : '#eff1ec',
            tertiaryColor: dark ? '#13232b' : '#eff1ec',
            fontSize: '13px',
          },
        });

        const { svg } = await mermaid.render(`flow-${Date.now()}`, source);
        if (!cancelled && host.current) host.current.innerHTML = svg;
      } catch {
        if (!cancelled) setError('The diagram could not be drawn. The source is linked below.');
      }
    }

    void draw();
    return () => {
      cancelled = true;
    };
    // Re-renders on theme change: mermaid bakes colours into the SVG at render time.
  }, [theme]);

  return (
    <div className="min-h-screen">
      <PublicNav />

      <main className="mx-auto max-w-6xl px-6 py-14">
        <h1>How it is built</h1>
        <p className="measure mt-4 text-muted-foreground">
          Two documents. The diagram below is the whole system in one view; the reference is every
          route, record and rule in it.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="/api-reference.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Open the API reference
          </a>
          <a
            href="/system-flow.mmd"
            download
            className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm transition-colors hover:border-primary hover:text-primary"
          >
            Download the diagram source
          </a>
        </div>

        <section className="mt-14">
          <h2 className="text-xl">The system, end to end</h2>
          <p className="measure mt-2 text-sm text-muted-foreground">
            Getting filings in, and answering a question about them. Red is a path that stops; blue
            is somewhere data comes to rest.
          </p>

          {error && <p className="mt-6 text-sm text-destructive">{error}</p>}

          <div className="mt-6 overflow-x-auto rounded-md border border-border bg-card p-4 sm:p-6">
            <div ref={host} className="min-w-[48rem] [&_svg]:h-auto [&_svg]:max-w-full" />
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-xl">What the reference covers</h2>
          <div className="register mt-4 border-t border-border">
            {[
              [
                'Running it',
                'The three commands, the ports, and the three things the dev script checks before it starts anything.',
              ],
              [
                'Concepts',
                'Filing, chunk, citation, thread — the four nouns everything else is made of.',
              ],
              [
                'API',
                'Chat, conversations, documents and user: bodies, responses, limits and failure codes.',
              ],
              [
                'Agent',
                'The HMAC signing scheme between the two services, and the agent’s own four endpoints.',
              ],
              [
                'Data',
                'Every field on the Document and Conversation records, and which indexes exist.',
              ],
              ['What isn’t built', 'The honest gap list, which is the page worth reading first.'],
            ].map(([t, d]) => (
              <div key={t} className="grid gap-1 py-4 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-8">
                <h3 className="text-sm font-semibold">{t}</h3>
                <p className="text-sm text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
