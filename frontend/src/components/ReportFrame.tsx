import { useEffect, useRef, useState } from 'react';

/**
 * Rendering a report the model wrote.
 *
 * Two problems solved here, and they have the same answer.
 *
 * The first is safety: this is the only place in the app that displays HTML it did not
 * author, so it has to assume the HTML is hostile. It goes in a sandboxed iframe — no
 * `allow-scripts`, so nothing in the document can execute.
 *
 * The second is that the model is a bad art director. Asked to produce a styled
 * document, it invents a palette each time: sections that are light inside a dark app,
 * and — worse — dark text on a dark background. It also likes to wrap its answer in a
 * markdown code fence.
 *
 * So the model's styling is discarded rather than corrected. Its `<style>` blocks and
 * inline `style` attributes are stripped and the app supplies the CSS, exactly as it
 * does for chat answers. The model contributes structure and words; the product decides
 * what a report looks like. That also makes reports follow the theme, which they could
 * never do while carrying hard-coded colours.
 */

export interface ReportFrameProps {
  html: string;
  title: string;
  dark?: boolean;
  className?: string;
}

/**
 * Undo the model's presentation layer.
 *
 * Deliberately blunt. Anything that survives here would be a colour we did not choose,
 * and one bad contrast pair is worse than a plain document.
 */
function stripPresentation(raw: string): string {
  return (
    raw
      // ```html … ``` — the model treats its output as a chat message rather than a file.
      .replace(/^\s*```(?:html)?\s*/i, '')
      .replace(/```\s*$/, '')
      // Its own stylesheets, and anything it tries to pull in.
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<link[^>]*rel=["']?stylesheet["']?[^>]*>/gi, '')
      // Inline colours, which is where the dark-on-dark usually came from.
      .replace(/\sstyle=("[^"]*"|'[^']*')/gi, '')
      // Anything outside <body> is chrome we are replacing anyway.
      .replace(/^[\s\S]*?<body[^>]*>/i, '')
      .replace(/<\/body>[\s\S]*$/i, '')
      .trim()
  );
}

/** The app's own report stylesheet, in the theme the reader is using. */
function shell(body: string, dark: boolean): string {
  const ink = dark ? '#f2f3f4' : '#14181c';
  const muted = dark ? '#9aa3ab' : '#5a636b';
  const rule = dark ? '#262d34' : '#dfe3e7';
  const ground = dark ? '#12171c' : '#ffffff';
  const accent = dark ? '#8ab4f8' : '#1a56a8';
  const soft = dark ? '#1a2128' : '#f4f6f8';

  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="color-scheme" content="${dark ? 'dark' : 'light'}">
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: ${ground}; }
  body {
    color: ${ink};
    font: 15px/1.65 'Space Grotesk', ui-sans-serif, system-ui, -apple-system, sans-serif;
    /* Padding lives here, not on the host, so the measured height includes it and the
       frame does not clip its own last line. */
    padding: 4px 2px 24px;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4 { font-family: Oxanium, 'Space Grotesk', ui-sans-serif, sans-serif;
    line-height: 1.2; margin: 1.8em 0 .5em; }
  h1 { font-size: 1.6rem; margin-top: 0; letter-spacing: -.02em; }
  h2 { font-size: 1.2rem; }
  h3 { font-size: 1rem; }
  p, li { margin: 0 0 .75em; }
  ul, ol { padding-left: 1.25rem; margin: 0 0 1em; }
  strong { font-weight: 600; }
  a { color: ${accent}; text-underline-offset: 3px; }
  hr { border: 0; border-top: 1px solid ${rule}; margin: 2em 0; }
  blockquote { margin: 1em 0; padding-left: 1rem; border-left: 2px solid ${rule}; color: ${muted}; }
  code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: .875em;
    background: ${soft}; padding: 1px 4px; border-radius: 3px; }
  pre { background: ${soft}; padding: .75rem 1rem; border-radius: 6px; overflow-x: auto; }
  pre code { background: none; padding: 0; }
  table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: .9375em; }
  th, td { border-bottom: 1px solid ${rule}; padding: .45rem .7rem .45rem 0; text-align: left;
    vertical-align: top; }
  th { font-weight: 600; color: ${muted}; font-size: .8125rem; letter-spacing: .02em;
    text-transform: uppercase; }
  /* Tabular figures: a column of numbers that does not line up reads as careless. */
  td { font-variant-numeric: tabular-nums; }
  img { max-width: 100%; height: auto; }
  small, .muted { color: ${muted}; }
</style></head><body>${body}</body></html>`;
}

export function ReportFrame({ html, title, dark, className }: ReportFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(480);

  // Size to the content so the report reads as part of the page rather than a panel with
  // its own scrollbar. This needs `allow-same-origin` to measure — safe here precisely
  // because `allow-scripts` is withheld: nothing in the document can run, so the access
  // that grants cannot be used for anything.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;

    const measure = () => {
      const doc = element.contentDocument;
      if (!doc?.body) return;
      setHeight(Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight) + 8);
    };

    element.addEventListener('load', measure);
    // Fonts and images land after load and change the height; a ResizeObserver on the
    // inner body catches both without polling.
    let observer: ResizeObserver | undefined;
    const attach = () => {
      const body = element.contentDocument?.body;
      if (!body) return;
      observer = new ResizeObserver(measure);
      observer.observe(body);
      measure();
    };
    element.addEventListener('load', attach);
    attach();

    return () => {
      element.removeEventListener('load', measure);
      element.removeEventListener('load', attach);
      observer?.disconnect();
    };
  }, [html, dark]);

  return (
    <iframe
      ref={frame}
      // No `allow-scripts`. See the note above on why `allow-same-origin` alone is not a
      // meaningful grant — and why the two together would be, since a frame with both
      // can reach out and remove its own sandbox attribute.
      sandbox="allow-same-origin"
      srcDoc={shell(stripPresentation(html), Boolean(dark))}
      title={title}
      style={{ height }}
      // No border and no background of its own: the document should look like the page
      // is showing it, not like it is embedded in something.
      className={className ?? 'w-full border-0 bg-transparent'}
    />
  );
}
