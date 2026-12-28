import { useEffect, useState } from 'react';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';
import type { SessionLimits, SessionTalk } from '@/utils/sessionTalk';

const newer = (a: SessionLimits | null, b: SessionLimits | null) =>
  a && (!b || Date.parse(a.at) >= Date.parse(b.at)) ? a : b;

// The newest limits among the conversation files the page has read. It reads none itself, and
// keeps the last ones when the front whose file had them is folded.
export function useNewestLimits(): SessionLimits | null {
  const client = useQueryClient();
  const [limits, setLimits] = useState<SessionLimits | null>(null);
  useEffect(() => {
    const collect = () => {
      const found = client
        .getQueriesData<SessionTalk>({ queryKey: qk.sessionTalks })
        .map(([, talk]) => talk?.limits ?? null);
      setLimits((kept) => found.reduce(newer, kept));
    };
    collect();
    return client.getQueryCache().subscribe(notifyManager.batchCalls(collect));
  }, [client]);
  return limits;
}
