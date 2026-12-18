import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Model output, rendered.
 *
 * The agent writes markdown — bold, lists, the occasional table — and rendering it as
 * plain text showed the asterisks. `react-markdown` builds a React tree rather than
 * setting innerHTML, so model output cannot inject markup; raw HTML in the source is
 * escaped, which is the behaviour we want for text we did not write.
 *
 * GFM is on for tables and strikethrough, which comparisons across companies produce.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Links in model output go to third parties; open them safely.
          a: ({ ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
