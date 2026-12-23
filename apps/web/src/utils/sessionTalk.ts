import type { Assignee } from '@/lib/api/endpoints/projects';
import { isForeignAgent } from '@/utils/foreignAgent';
import { SESSION_KINDS, type IssueSession } from '@/utils/issueSessions';

// The conversations of an issue's Claude Code sessions, as a script outside this repository
// writes them: one JSON file per issue.
const VERSION = 1;

interface TalkItemBase {
  id: string;
  at: string;
  // Whether the script left a part of the item out.
  cut: boolean;
}

export interface TalkMessage extends TalkItemBase {
  type: 'user' | 'agent';
  text: string;
}

export interface TalkCommand extends TalkItemBase {
  type: 'tool';
  name: string;
  input: string;
  output: string;
  failed: boolean;
}

export type TalkItem = TalkMessage | TalkCommand;

export type SessionKey = Pick<IssueSession, 'kind' | 'branch' | 'since'>;

export interface TalkSession extends SessionKey {
  items: TalkItem[];
}

export interface SessionTalk {
  version: typeof VERSION;
  updatedAt: string;
  sessions: TalkSession[];
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasText = <K extends string>(value: Json, ...keys: K[]): value is Json & Record<K, string> =>
  keys.every((key) => typeof value[key] === 'string');

function parseItem(value: unknown): TalkItem | null {
  if (!isObject(value) || !hasText(value, 'id', 'at', 'type')) return null;
  const { id, at, type } = value;
  const base = { id, at, cut: value.cut === true };
  if (type === 'tool') {
    if (!hasText(value, 'name', 'input', 'output')) return null;
    const { name, input, output } = value;
    return { ...base, type, name, input, output, failed: value.failed === true };
  }
  if ((type !== 'user' && type !== 'agent') || !hasText(value, 'text')) return null;
  return { ...base, type, text: value.text };
}

function parseSession(value: unknown): TalkSession | null {
  if (!isObject(value) || !hasText(value, 'kind', 'branch', 'since')) return null;
  const kind = SESSION_KINDS.find((each) => each === value.kind);
  if (!kind || !Array.isArray(value.items)) return null;
  const items = value.items.flatMap((item) => parseItem(item) ?? []);
  return { kind, branch: value.branch, since: value.since, items };
}

// Null for a text that is not a conversation file of this version. A session or an item in
// another format is left out.
export function parseSessionTalk(text: string): SessionTalk | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || value.version !== VERSION || !Array.isArray(value.sessions)) return null;
  if (!hasText(value, 'updatedAt')) return null;
  return {
    version: VERSION,
    updatedAt: value.updatedAt,
    sessions: value.sessions.flatMap((session) => parseSession(session) ?? []),
  };
}

const alike = (a: SessionKey, b: SessionKey) => a.kind === b.kind && a.branch === b.branch;
export const isSameSession = (a: SessionKey, b: SessionKey) => alike(a, b) && a.since === b.since;

// The session in `list` that one of the `known` keys names. `since` changes with the state of a
// session, and the issue and the file are not written at once: without an exact match it is the
// only session of that kind and branch, `others` aside, which are known to be other sessions.
export function findSession<T extends SessionKey>(
  list: T[],
  known: [SessionKey, ...SessionKey[]],
  others: SessionKey[],
): T | null {
  for (const key of known) {
    const exact = list.find((session) => isSameSession(session, key));
    if (exact) return exact;
  }
  const left = list.filter(
    (session) => alike(session, known[0]) && !others.some((other) => isSameSession(other, session)),
  );
  return left.length === 1 ? left[0] : null;
}

// The agent a message to the main session mentions: the only one of the project that a mention
// by this person starts. Null when there is none, or more than one.
export function talkAgent(assignees: Assignee[], userId: string): Assignee | null {
  const agents = assignees.filter(
    (a) =>
      a.kind === 'agent' &&
      a.respondsToMention === true &&
      a.canAssign &&
      a.username !== null &&
      !isForeignAgent(a, userId),
  );
  return agents.length === 1 ? agents[0] : null;
}
