import type { Assignee } from '@/lib/api/endpoints/projects';
import { isForeignAgent } from '@/utils/foreignAgent';
import { isUtcTime, SESSION_KEY, SESSION_KINDS, type IssueSession } from '@/utils/issueSessions';

// The conversations of an issue's Claude Code sessions, as a script outside this repository
// writes them: one JSON file per issue.
const VERSION = 1;
const RESULTS = ['done', 'failed', 'timeout', 'stopped'] as const;
const VERDICTS = ['APPROVED', 'REJECTED'] as const;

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

export interface TalkSession extends Pick<IssueSession, 'kind' | 'branch' | 'since'> {
  key: string;
  items: TalkItem[];
}

// A worker of a front that ended.
export interface EndedSession extends TalkSession {
  until: string;
  // The key of its card, such as DEMO-12.
  card: string;
  result: (typeof RESULTS)[number];
  // Null when it is no review, or a review without one.
  verdict: (typeof VERDICTS)[number] | null;
}

// Of the main session and the workers of a front. `cache` is what was read from the cache, `input`
// all else that was read.
export interface SessionTokens {
  input: number;
  cache: number;
  output: number;
}

export interface LimitWindow {
  // A whole number from 0 to 100.
  percent: number;
  resetsAt: string;
}

// How much of the limits of the subscription is used, for the whole account: the window of 5 hours
// and that of 7 days. At least one of them is there.
export interface SessionLimits {
  // When Claude Code last told it.
  at: string;
  session?: LimitWindow;
  week?: LimitWindow;
}

export interface SessionTalk {
  version: typeof VERSION;
  updatedAt: string;
  sessions: TalkSession[];
  // Only in the file of a front, and not in every one.
  ended?: EndedSession[];
  tokens?: SessionTokens;
  limits?: SessionLimits;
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
  if (!isObject(value) || !hasText(value, 'key', 'kind', 'branch', 'since')) return null;
  if (!SESSION_KEY.test(value.key)) return null;
  const kind = SESSION_KINDS.find((each) => each === value.kind);
  if (!kind || !Array.isArray(value.items)) return null;
  const items = value.items.flatMap((item) => parseItem(item) ?? []);
  return { key: value.key, kind, branch: value.branch, since: value.since, items };
}

function parseEnded(value: unknown): EndedSession | null {
  const session = parseSession(value);
  if (!session || session.kind === 'main') return null;
  if (!isObject(value) || !hasText(value, 'until', 'card') || !value.card) return null;
  if (!isUtcTime(session.since) || !isUtcTime(value.until)) return null;
  const result = RESULTS.find((each) => each === value.result);
  const verdict = VERDICTS.find((each) => each === value.verdict) ?? null;
  if (!result || (value.verdict ?? null) !== verdict) return null;
  if (verdict && session.kind !== 'review') return null;
  return { ...session, until: value.until, card: value.card, result, verdict };
}

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

function parseTokens(value: unknown): SessionTokens | undefined {
  if (!isObject(value)) return undefined;
  const { input, cache, output } = value;
  return isCount(input) && isCount(cache) && isCount(output) ? { input, cache, output } : undefined;
}

function parseWindow(value: unknown): LimitWindow | undefined {
  if (!isObject(value) || !hasText(value, 'resetsAt') || !isUtcTime(value.resetsAt)) return;
  const { percent, resetsAt } = value;
  return isCount(percent) && percent <= 100 ? { percent, resetsAt } : undefined;
}

function parseLimits(value: unknown): SessionLimits | undefined {
  if (!isObject(value) || !hasText(value, 'at') || !isUtcTime(value.at)) return;
  const session = parseWindow(value.session);
  const week = parseWindow(value.week);
  return session || week ? { at: value.at, session, week } : undefined;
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
    ended: Array.isArray(value.ended)
      ? value.ended.flatMap((session) => parseEnded(session) ?? [])
      : undefined,
    tokens: parseTokens(value.tokens),
    limits: parseLimits(value.limits),
  };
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
