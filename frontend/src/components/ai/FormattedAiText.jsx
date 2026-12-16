function renderInlineEmphasis(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={index} className="italic text-ink">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={index}
          className="font-mono text-[12px] bg-sunken border border-border rounded px-1 py-0.5 text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export default function FormattedAiText({
  content,
  emptyMessage = 'No content available.',
}) {
  const normalized = String(content || '').replace(/\r\n/g, '\n').trim();

  if (!normalized) {
    return <p className="text-sm italic text-ink-muted">{emptyMessage}</p>;
  }

  const lines = normalized.split('\n');
  const blocks = [];
  let listBuffer = null;

  const flushList = () => {
    if (listBuffer) {
      blocks.push(listBuffer);
      listBuffer = null;
    }
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList();
      return;
    }

    if (/^-{3,}$/.test(trimmed)) {
      flushList();
      blocks.push({ type: 'divider', key: `hr-${index}` });
      return;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
        key: `h-${index}`,
      });
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listBuffer || listBuffer.ordered) {
        flushList();
        listBuffer = {
          type: 'list',
          ordered: false,
          items: [],
          key: `ul-${index}`,
        };
      }
      listBuffer.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (!listBuffer || !listBuffer.ordered) {
        flushList();
        listBuffer = {
          type: 'list',
          ordered: true,
          items: [],
          key: `ol-${index}`,
        };
      }
      listBuffer.items.push(orderedMatch[1]);
      return;
    }

    flushList();
    blocks.push({
      type: 'paragraph',
      text: rawLine,
      key: `p-${index}`,
    });
  });

  flushList();

  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink">
      {blocks.map((block) => {
        if (block.type === 'divider') {
          return <hr key={block.key} className="border-border my-2" />;
        }

        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'font-serif text-lg font-semibold text-ink pt-1'
              : block.level === 2
              ? 'font-serif text-base font-semibold text-ink pt-1'
              : 'text-sm font-semibold text-ink pt-0.5';
          return (
            <h4 key={block.key} className={sizeClass}>
              {renderInlineEmphasis(block.text)}
            </h4>
          );
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={block.key}
              className={[
                'space-y-1.5 pl-5 text-ink-secondary',
                block.ordered ? 'list-decimal' : 'list-disc',
              ].join(' ')}
            >
              {block.items.map((item, idx) => (
                <li key={idx} className="leading-relaxed break-words">
                  {renderInlineEmphasis(item)}
                </li>
              ))}
            </ListTag>
          );
        }

        return (
          <p
            key={block.key}
            className="text-ink-secondary whitespace-pre-wrap break-words leading-relaxed"
          >
            {renderInlineEmphasis(block.text)}
          </p>
        );
      })}
    </div>
  );
}
