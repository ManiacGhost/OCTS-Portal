import React from 'react';
import { Link } from 'react-router-dom';

/**
 * The little markdown the assistant writes: paragraphs, bullet and numbered lists, tables, **bold**, `code` and links.
 * Rendered as React elements (never as HTML). Links only go to the portal's own pages; anything else shows as text.
 */

function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${key}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={k} className="font-semibold text-slate-900">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={k} className="font-mono text-[12px] bg-slate-100 border border-slate-200 rounded px-1 py-px">{tok.slice(1, -1)}</code>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(tok)!;
      // portal paths only: "/..." but not "//host"
      out.push(
        /^\/(?!\/)/.test(href) ? (
          <Link key={k} to={href} className="font-semibold text-navy-700 underline decoration-navy-300 underline-offset-2 hover:decoration-navy-700">
            {label}
          </Link>
        ) : (
          <span key={k}>{label}</span>
        )
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

export const ChatMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let n = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = `b${n++}`;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (isTableRow(line)) {
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        if (!/^\s*\|?\s*:?-{2,}/.test(lines[i])) rows.push(cells(lines[i]));
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={key} className="overflow-x-auto border border-slate-200 rounded-lg my-1">
          <table className="w-full text-[12.5px]">
            <thead className="bg-slate-50">
              <tr>{head.map((c, j) => <th key={j} className="text-left font-semibold text-slate-600 px-2.5 py-1.5 whitespace-nowrap">{inline(c, `${key}h${j}`)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {body.map((r, ri) => (
                <tr key={ri}>{r.map((c, j) => <td key={j} className={`px-2.5 py-1.5 align-top text-slate-700 ${c.length <= 26 ? 'whitespace-nowrap' : ''}`}>{inline(c, `${key}r${ri}c${j}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, ''));
        i++;
      }
      const cls = `${ordered ? 'list-decimal' : 'list-disc'} pl-5 space-y-0.5 marker:text-slate-400`;
      const lis = items.map((t, j) => <li key={j}>{inline(t, `${key}l${j}`)}</li>);
      blocks.push(ordered ? <ol key={key} className={cls}>{lis}</ol> : <ul key={key} className={cls}>{lis}</ul>);
      continue;
    }
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      blocks.push(<p key={key} className="font-semibold text-slate-900">{inline(h[1], key)}</p>);
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^\s*([-*]|\d+[.)])\s+/.test(lines[i]) && !/^#{1,6}\s/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(<p key={key}>{inline(para.join(' '), key)}</p>);
  }
  return <div className="space-y-2 text-[13.5px] leading-relaxed text-slate-700">{blocks}</div>;
};
