import katex from 'katex';
import { memo } from 'react';

const cache = new Map<string, string>();

function render(tex: string, display: boolean): string {
  const key = (display ? 'D:' : 'I:') + tex;
  let html = cache.get(key);
  if (html === undefined) {
    html = katex.renderToString(tex, { throwOnError: false, displayMode: display, output: 'html', strict: 'ignore', trust: false });
    if (cache.size > 800) cache.clear();
    cache.set(key, html);
  }
  return html;
}

/** One LaTeX expression. */
export const Math = memo(function Math({ tex, display = false, className = '' }: { tex: string; display?: boolean; className?: string }) {
  return <span role="math" aria-label={tex} className={className} dangerouslySetInnerHTML={{ __html: render(tex, display) }} />;
});

const SPLIT = /(\$\$[^$]+\$\$|\$[^$]+\$)/g;

/** Text with inline $math$ and $$display$$; newlines become line breaks. Plain text is never injected as HTML. */
export const Tex = memo(function Tex({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.split('\n');
  return (
    <span className={className}>
      {lines.map((line, li) => (
        <span key={li} className="math-line block">
          {line.split(SPLIT).map((part, i) =>
            part.startsWith('$$') ? <Math key={i} tex={part.slice(2, -2)} display /> : part.startsWith('$') && part.length > 1 ? <Math key={i} tex={part.slice(1, -1)} /> : <span key={i}>{part}</span>,
          )}
        </span>
      ))}
    </span>
  );
});
