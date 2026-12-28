import { useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSessionTalkQuery } from '@/services/sessionTalk.service';
import { runtimeEnv } from '@/utils/runtimeEnv';
import { endedRows, type FrontRow, type SessionFront } from '../utils/sessionFronts';

interface OpenSession {
  front: SessionFront;
  row: FrontRow | null;
}

// Gives the same object back when nothing is open: a new one on each render would never settle.
const withoutOpen = (front: SessionFront): SessionFront =>
  front.rows.length === 0 ? front : { ...front, rows: [] };

const byKey = (rows: FrontRow[], key: string) => rows.find((row) => row.session.key === key);

// The session in the address (?front=<issue id>&session=<key>). Without one it is the first of the
// front that waits on the viewer, or of the first front, and it then stays while the list changes:
// a message being written must not end up in another session. One that leaves the list stays too,
// as an ended one.
export function useOpenSession(fronts: SessionFront[]) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [kept, setKept] = useState<OpenSession | null>(null);

  const named = params.has('front');
  // On a narrow screen the list stands alone until a session is picked.
  const shown = !useIsMobile() || named;
  const frontId = named ? Number(params.get('front')) : kept?.front.issue.id;
  const keptHere = kept?.front.issue.id === frontId ? kept : null;
  const front =
    frontId === undefined
      ? (fronts.find((each) => each.waiting) ?? fronts[0])
      : (fronts.find((each) => each.issue.id === frontId) ??
        (keptHere && withoutOpen(keptHere.front)));

  const talkOn = runtimeEnv().sessionTalk === true;
  const reads = talkOn && shown && !!front;
  const talk = useSessionTalkQuery(front?.issue.id ?? 0, reads);
  const ended = talk.data?.ended;
  const rows = useMemo(
    () => (front ? [...front.rows, ...endedRows(front, ended)] : []),
    [front, ended],
  );
  const keptRow = keptHere?.row ?? null;
  const key = (named ? params.get('session') : null) ?? keptRow?.session.key;
  const row = key
    ? (byKey(rows, key) ?? (keptRow?.session.key === key ? keptRow : null))
    : (rows.find((each) => each.session.key) ?? null);
  if (front && (front !== kept?.front || row !== kept.row)) setKept({ front, row });

  function show(next: URLSearchParams) {
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return {
    front: front ?? null,
    row,
    shown,
    named,
    // An ended worker is known only once the file of its front is here.
    pending: reads && talk.isPending && row === null,
    tokens: talk.data?.tokens ?? null,
    open: (id: number, session: string) => {
      const next = new URLSearchParams(params);
      next.set('front', String(id));
      next.set('session', session);
      show(next);
    },
    close: () => {
      const next = new URLSearchParams(params);
      next.delete('front');
      next.delete('session');
      show(next);
    },
  };
}
