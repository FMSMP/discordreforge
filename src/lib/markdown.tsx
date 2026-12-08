import React from 'react';

export interface RenderCtx {
  usersById: Record<string, { display_name: string; username: string }>;
  emojisByName: Record<string, string>; // "name:id" -> url
  mentionMe?: boolean;
}

function inline(text: string, ctx: RenderCtx, keyPrefix = ''): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // split by tokens: ``` handled outside; here handle inline
  const pattern = /(`[^`\n]+`)|(\*\*\*[^*]+\*\*\*)|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*]+\*)|(_[^_]+_)|(~~[^~]+~~)|(https?:\/\/[^\s<]+)|(<@!?\d{17,25}>)|(@everyone|@here)|(<:[a-z0-9_]+:\d{17,25}>)/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = pattern.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyPrefix}-${i++}`;
    if (m[1]) {
      nodes.push(<code key={key}>{tok.slice(1, -1)}</code>);
    } else if (m[2] || m[3]) {
      nodes.push(<strong key={key}>{inline(tok.replace(/^\*\*\*|\*\*\*$/g, ''), ctx, key)}</strong>);
    } else if (m[4]) {
      nodes.push(<strong key={key}><u>{tok.slice(2, -2)}</u></strong>);
    } else if (m[5]) {
      nodes.push(<em key={key}>{inline(tok.slice(1, -1), ctx, key)}</em>);
    } else if (m[6]) {
      nodes.push(<em key={key}>{tok.slice(1, -1)}</em>);
    } else if (m[7]) {
      nodes.push(<s key={key}>{tok.slice(2, -2)}</s>);
    } else if (m[8]) {
      const url = tok;
      nodes.push(<a key={key} href={url} target="_blank" rel="noreferrer" className="hover:underline">{url}</a>);
    } else if (m[9]) {
      const id = tok.replace(/<@!?/, '').replace('>', '');
      const u = ctx.usersById[id];
      const isMe = ctx.mentionMe && ctx.usersById[id];
      nodes.push(
        <span
          key={key}
          className="cursor-pointer rounded-[3px] px-0.5 font-medium transition-colors"
          style={{ background: 'var(--mention-bg)', color: '#c9cdfb' }}
          title={u ? `@${u.username}` : undefined}
        >
          @{u ? u.display_name : 'unknown-user'}
        </span>,
      );
      void isMe;
    } else if (m[10]) {
      nodes.push(
        <span key={key} className="rounded-[3px] bg-[#5865f2]/20 px-1 font-medium text-[#c9cdfb]" title={tok}>
          {tok}
        </span>,
      );
    } else if (m[11]) {
      const [, name, id] = tok.match(/<:([a-z0-9_]+):(\d+)>/i) || [];
      const url = ctx.emojisByName[`${name}:${id}`];
      if (url) nodes.push(<img key={key} src={url} alt={`:${name}:`} title={`:${name}:`} className="inline-block h-[1.6em] max-w-[2em] align-text-bottom" />);
      else nodes.push(tok);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** Render Discord-ish message content (markdown subset, mentions, custom emoji). */
export function renderContent(content: string, ctx: RenderCtx): React.ReactNode {
  if (!content) return null;
  const blocks: React.ReactNode[] = [];
  // code blocks
  const parts = content.split(/```/);
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) {
      const lines = part.replace(/^[a-z]*\n/i, '');
      blocks.push(
        <pre key={`pre-${pi}`}><code>{lines.replace(/\n$/, '')}</code></pre>,
      );
      return;
    }
    // paragraphs / quotes
    const lines = part.split('\n');
    let quote: string[] = [];
    const flushQuote = (qi: number) => {
      if (quote.length) {
        blocks.push(
          <blockquote key={`q-${pi}-${qi}`}>
            {quote.map((l, li) => <div key={li}>{inline(l, ctx, `${pi}-${qi}-${li}`)}</div>)}
          </blockquote>,
        );
        quote = [];
      }
    };
    lines.forEach((line, li) => {
      if (line.startsWith('> ')) { quote.push(line.slice(2)); return; }
      if (line.startsWith('>')) { quote.push(line.slice(1)); return; }
      flushQuote(li);
      if (line.length === 0) {
        if (blocks.length && pi < parts.length - 1) return;
        blocks.push(<br key={`br-${pi}-${li}`} />);
        return;
      }
      blocks.push(<div key={`l-${pi}-${li}`}>{inline(line, ctx, `${pi}-${li}`)}</div>);
    });
    flushQuote(9999);
  });
  return <span className="content-mt whitespace-pre-wrap break-words">{blocks}</span>;
}
