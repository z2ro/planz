import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';
import type { TalkItem } from '@/utils/sessionTalk';

// The line that wakes a main session names a card and nothing else: what the person wrote is a
// comment on that card.
const CARD_LINE = /^\[card\] ([A-Z]+-\d+)$/;
// The line comes seconds after its comment, and the two clocks may be this far apart.
const CLOCK_MS = 5_000;
// The first line of the file has no line before it to say where its comments start.
const FIRST_MS = 60 * 60 * 1000;

const cardOf = (item: TalkItem) =>
  item.type === 'user' ? (CARD_LINE.exec(item.text.trim())?.[1] ?? null) : null;

export const cardLines = (items: TalkItem[]) => items.filter((item) => cardOf(item) !== null);
export const cardsOf = (items: TalkItem[]) =>
  [...new Set(items.map(cardOf))].filter((card) => card !== null);

// The conversation with the comments in the place of the lines they caused: those that mention an
// agent, by someone who is none, written since the line before of the same card. A line with no
// such comment (an assignment, an older page of comments) stays as it is.
export function withComments(
  items: TalkItem[],
  comments: ReadonlyMap<string, FeedItem[]>,
  assignees: Assignee[],
): TalkItem[] {
  const agents = assignees.filter((each) => each.kind === 'agent');
  const ids = new Set(agents.map((each) => each.userId));
  const names = new Set(agents.map((each) => each.username?.toLowerCase()));
  const calls = (body: string) =>
    [...body.matchAll(/@([\w.-]*\w)/g)].some(([, name]) => names.has(name.toLowerCase()));
  // The mention the text opens with only says who it is for.
  const said = (body: string) =>
    body.replace(/^\s*@([\w.-]*\w)[ \t]*\n?/, (all, name: string) =>
      names.has(name.toLowerCase()) ? '' : all,
    );

  const last = new Map<string, number>();
  return items.map((item) => {
    const card = cardOf(item);
    if (card === null || item.type !== 'user') return item;
    const until = Date.parse(item.at) + CLOCK_MS;
    const after = last.get(card) ?? until - FIRST_MS;
    last.set(card, until);
    const texts = (comments.get(card) ?? [])
      .filter(({ kind, body, actorUserId, createdAt }) => {
        const at = Date.parse(createdAt);
        return (
          kind === 'comment' &&
          body !== null &&
          !(actorUserId && ids.has(actorUserId)) &&
          at > after &&
          at <= until &&
          calls(body)
        );
      })
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id)
      .map(({ body }) => said(body!).trim())
      .filter(Boolean);
    return texts.length > 0 ? { ...item, text: texts.join('\n\n') } : item;
  });
}
