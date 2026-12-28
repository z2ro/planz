import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { usePersistedOpenGroups } from '@/hooks/usePersistedOpen';
import type { SessionFront } from '../utils/sessionFronts';
import SessionsFront from './SessionsFront';
import SessionsLimits from './SessionsLimits';

export default function SessionsList({
  fronts,
  openFront,
  openKey,
  named,
  onOpen,
}: {
  fronts: SessionFront[];
  openFront: number | null;
  openKey: string | null;
  // Whether the address names the open session.
  named: boolean;
  onOpen: (frontId: number, key: string) => void;
}) {
  const t = useTranslations('issue.sessions');
  const { isOpen, toggle } = usePersistedOpenGroups('sessions-folded-fronts');
  // Unfolded until its first toggle, over what is stored.
  const [unfolded, setUnfolded] = useState(named ? openFront : null);

  function toggleFront(id: number) {
    if (id === unfolded) setUnfolded(null);
    if (id !== unfolded || isOpen(String(id))) toggle(String(id));
  }

  return (
    <nav aria-label={t('title')} className="flex min-h-0 flex-1 flex-col">
      <h1 className="px-5 pt-3.5 pb-2.5 text-[15px] font-semibold">{t('title')}</h1>
      <SessionsLimits />
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 pb-3">
        {fronts.map((front) => {
          const { id } = front.issue;
          return (
            <SessionsFront
              key={id}
              front={front}
              expanded={id === unfolded || isOpen(String(id))}
              onToggle={() => toggleFront(id)}
              openKey={id === openFront ? openKey : null}
              onOpen={(key) => onOpen(id, key)}
            />
          );
        })}
      </div>
    </nav>
  );
}
