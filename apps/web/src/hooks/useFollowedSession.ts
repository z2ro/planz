import { useState } from 'react';
import type { IssueSession } from '@/utils/issueSessions';
import { isAlike, isSameSession, type SessionKey, type TalkSession } from '@/utils/sessionTalk';

interface Followed {
  sessions: IssueSession[] | undefined;
  talks: TalkSession[] | undefined;
  // The session as the issue last had it, and the ones of its kind and branch it was among.
  session: IssueSession;
  seen: IssueSession[];
  // `unsure` is for an issue with sessions that may be ours or not.
  state: 'open' | 'unsure' | 'ended';
  // What was last read of it, and whether the newest file still has it.
  talk: TalkSession | null;
  updating: boolean;
  // Whether it was the only one of its kind and branch, in the issue and in the file.
  alone: boolean;
}

const findExact = <T extends SessionKey>(list: T[], ...keys: (SessionKey | null)[]) => {
  for (const key of keys) {
    const exact = key && list.find((each) => isSameSession(each, key));
    if (exact) return exact;
  }
  return null;
};

function follow(
  last: Followed,
  sessions: IssueSession[],
  talks: TalkSession[] | undefined,
): Followed {
  const onIssue = sessions.filter((each) => isAlike(each, last.session));
  const inFile = (talks ?? []).filter((each) => isAlike(each, last.session));
  // A file that lost the session may next have a new one in its place.
  const alone =
    last.alone &&
    onIssue.length === 1 &&
    (inFile.length === 1 || (inFile.length === 0 && !last.talk));

  const hadEnded = last.state === 'ended';
  const found = hadEnded
    ? null
    : (findExact(onIssue, last.session, last.talk) ?? (alone ? onIssue[0] : null));
  const session = found ?? last.session;
  // The issue can show later that the conversation taken for ours is of another session.
  const talkOwner = last.talk && findExact(onIssue, last.talk);
  const known = talkOwner && !isSameSession(talkOwner, session) ? null : last.talk;
  const exact = findExact(inFile, session, known);
  const read = exact ?? (alone ? (inFile[0] ?? null) : null);

  let state: Followed['state'] = 'unsure';
  if (found) state = 'open';
  // What is left are the others it was seen among.
  else if (hadEnded || onIssue.every((each) => findExact(last.seen, each))) state = 'ended';
  return {
    sessions,
    talks,
    session,
    seen: found ? onIssue : last.seen,
    state,
    talk: read ?? known,
    updating: read !== null,
    alone:
      alone || (found !== null && exact !== null && onIssue.length === 1 && inFile.length === 1),
  };
}

// Keeps to the session that was picked while its `since` changes, which happens with its state
// and not in the issue and the file at once. Another `since` is taken for the same session only
// while no other one of its kind and branch is known. An ended session stays ended.
export function useFollowedSession(
  opened: IssueSession,
  sessions: IssueSession[],
  talks: TalkSession[] | undefined,
): Followed {
  const [followed, setFollowed] = useState<Followed>(() => ({
    sessions: undefined,
    talks: undefined,
    session: opened,
    seen: [],
    state: 'open',
    talk: null,
    updating: false,
    alone: findExact(sessions, opened) !== null,
  }));
  if (sessions === followed.sessions && talks === followed.talks) return followed;
  const next = follow(followed, sessions, talks);
  setFollowed(next);
  return next;
}
