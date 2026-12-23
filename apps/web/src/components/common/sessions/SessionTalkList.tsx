import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { TalkItem } from '@/utils/sessionTalk';
import SessionTalkCommand from './SessionTalkCommand';
import SessionTalkMessage from './SessionTalkMessage';

const END_PX = 24;

// The conversation, oldest first. It follows the end while the reader is there.
export default function SessionTalkList({ items }: { items: TalkItem[] }) {
  const t = useTranslations('issue.sessions.talk');
  const viewport = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());

  function measure() {
    const { scrollHeight, scrollTop, clientHeight } = viewport.current!;
    atEnd.current = scrollHeight - scrollTop - clientHeight <= END_PX;
  }

  useLayoutEffect(() => {
    if (atEnd.current) viewport.current!.scrollTop = viewport.current!.scrollHeight;
  }, [items]);
  // A command that opens moves the end away, and no scroll event tells it.
  useLayoutEffect(measure, [openIds]);

  function toggle(id: string) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <div
      ref={viewport}
      role="region"
      aria-label={t('conversation')}
      tabIndex={0}
      onScroll={measure}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <ol className="flex flex-col gap-3 p-4">
        {items.map((item) => (
          <li key={`${item.type}:${item.id}`} className="min-w-0">
            {item.type === 'tool' ? (
              <SessionTalkCommand
                command={item}
                open={openIds.has(item.id)}
                onToggle={() => toggle(item.id)}
              />
            ) : (
              <SessionTalkMessage message={item} />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
