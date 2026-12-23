import { useState } from 'react';
import { findSession, isSameSession, type SessionKey } from '@/utils/sessionTalk';

interface Followed<T> {
  list: T[] | undefined;
  // The session in the newest list, and in the last list that had it.
  current: T | null;
  last: T | null;
  // The other sessions the last list with ours had.
  others: SessionKey[];
}

// Keeps to one session through the lists that are read after `opened` was picked, while its
// `since` changes. `elsewhere` is what the other source of sessions tells: the key ours has
// there, and the sessions that are not ours.
export function useFollowedSession<T extends SessionKey>(
  opened: SessionKey,
  list: T[] | undefined,
  elsewhere: { own: SessionKey | null; others: SessionKey[] } = { own: null, others: [] },
): Followed<T> {
  const [followed, setFollowed] = useState<Followed<T>>({
    list: undefined,
    current: null,
    last: null,
    others: [],
  });
  if (!list || list === followed.list) return followed;

  const current = findSession(
    list,
    [followed.last ?? opened, ...(elsewhere.own ? [elsewhere.own] : [])],
    [...followed.others, ...elsewhere.others],
  );
  const next = {
    list,
    current,
    last: current ?? followed.last,
    others: current ? list.filter((each) => !isSameSession(each, current)) : followed.others,
  };
  setFollowed(next);
  return next;
}
