import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useSetFieldValue } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import type { FrontPause } from '@/utils/frontPause';

export function usePauseFront(
  issue: { id: number; identifier: string },
  { projectRef, fieldId }: FrontPause,
) {
  const t = useTranslations('issue.pause');
  const qc = useQueryClient();
  const setFieldValue = useSetFieldValue(projectRef);
  const [busy, setBusy] = useState(false);

  async function setPaused(paused: boolean) {
    setBusy(true);
    try {
      await setFieldValue.mutateAsync({ issueId: issue.id, fieldId, value: { value: paused } });
      // An open detail has the old value until the read the mutation started ends.
      await qc.refetchQueries(
        { queryKey: qk.issue(issue.id), type: 'active' },
        { cancelRefetch: false },
      );
      // Also tells a screen reader, which the new label and badge do not.
      toast.success(t(paused ? 'pausedDone' : 'resumedDone', { front: issue.identifier }));
    } finally {
      setBusy(false);
    }
  }

  return { busy, setPaused };
}
