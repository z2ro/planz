import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSetFieldValue } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';

// Writes a yes/no field that a script reads from a front.
export function useSetFrontField(
  issueId: number,
  { projectRef, fieldId }: { projectRef: string; fieldId: number },
) {
  const qc = useQueryClient();
  const setFieldValue = useSetFieldValue(projectRef);
  const [busy, setBusy] = useState(false);

  async function write(value: boolean, done: string) {
    setBusy(true);
    try {
      await setFieldValue.mutateAsync({ issueId, fieldId, value: { value } });
      // An open detail has the old value until the read the mutation started ends.
      await qc.refetchQueries(
        { queryKey: qk.issue(issueId), type: 'active' },
        { cancelRefetch: false },
      );
      // Also tells a screen reader, which the new label and badge do not.
      toast.success(done);
    } finally {
      setBusy(false);
    }
  }

  return { busy, write };
}
