import changelog from '../../CHANGELOG.md?raw';

/** Renders the small Markdown subset used by CHANGELOG.md: headings, bullets and paragraphs. */
export default function Changelog() {
  return (
    <article lang="en">
      {changelog.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h3 key={i}>{line.slice(4)}</h3>;
        if (line.startsWith('## ')) return <h2 key={i}>{line.slice(3)}</h2>;
        if (line.startsWith('# ')) return <h1 key={i}>{line.slice(2)}</h1>;
        if (line.startsWith('- ')) return <p key={i} className="bullet">• {line.slice(2)}</p>;
        return line.trim() ? <p key={i}>{line}</p> : null;
      })}
    </article>
  );
}
