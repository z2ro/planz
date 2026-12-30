import { MENTION_RE } from './rules';

// What an agent's comment says to the person it mentions. The map and the Telegram message both
// read it here, so they agree on what a daily summary is.

const LEADING_MENTIONS_RE = new RegExp(
  `^(?:[\\s*,:—–-]*${MENTION_RE.source})+(?:\\*\\*)?[\\s,:—–-]*`,
);
const MONTH_PT =
  '(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';
const MONTH_EN =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DAY = `(?:\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}º? de ${MONTH_PT}|${MONTH_EN} \\d{1,2})(?!\\w)`;
// "Resumo de custos: qual plano?" is a question, so "Resumo de" and "Summary of" need a date.
const SUMMARY_RE = new RegExp(
  `^(?:(?:Resumo de|Summary of) (?=${DAY})|Resumo diário|Daily summary)`,
);
const QUESTION_RE = /^[^?]*\?/;

// A code span, which keeps its text, or an HTML comment. An unclosed comment matches to the end
// and is kept, so a text of unclosed openers is scanned once.
const HTML_COMMENT_RE = /`[^`\n]*`|<!--[\s\S]*?(?:-->|$)/g;

// A code span, a link or an image, an autolink, a bare URL, an address without http, bold and a
// lone backtick. A label may hold one level of brackets. A URL ends before the punctuation of
// its sentence. An unclosed link stops at the next unclosed [, so a text of unclosed openers is
// scanned once.
const MARKUP_RE =
  /`([^`]*)`|!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:[^()[]|\([^()[]*\))*\)| ?<https?:[^<>\s]*>| ?\bhttps?:\/\/\S*[^\s?!.,:;)*"'”»]|\b((?:www\.|ftp:\/\/)\S*[^\s?!.,:;)*"'”»])|\*{2,}|`/gi;

// Stands for a `?` inside code or a shown address while the end of the question is looked for.
const INNER_QUESTION_MARK = '\uE000';

function withoutMarkup(line: string): string {
  return line.replace(MARKUP_RE, (_match, code?: string, label?: string, address?: string) => {
    const kept = code ?? address;
    if (kept !== undefined) return kept.replaceAll('?', INNER_QUESTION_MARK);
    return label === undefined ? '' : withoutMarkup(label);
  });
}

const shown = (text: string) => text.replaceAll(INNER_QUESTION_MARK, '?').trim();

// The first line, still with its markup, and the lines after it.
function splitFirstLine(text: string): { line: string; rest: string[] } {
  const visible = text.replace(HTML_COMMENT_RE, (match) => (match.endsWith('-->') ? '' : match));
  const [line = '', ...rest] = visible.replace(LEADING_MENTIONS_RE, '').trimStart().split('\n');
  return { line: line.replace(/^(?:#{1,6}|>|[-*]) +/, ''), rest };
}

const firstLine = (text: string) => withoutMarkup(splitFirstLine(text).line).trim();

export const plainFirstLine = (text: string) => shown(firstLine(text));

export function readFirstLine(body: string): { summary: boolean; question: string | null } {
  const line = firstLine(body);
  const summary = SUMMARY_RE.test(line);
  const question = summary ? undefined : QUESTION_RE.exec(line)?.[0];
  return { summary, question: question ? shown(question) : null };
}

const SUMMARY_DATE_RE = new RegExp(
  `${SUMMARY_RE.source}(?:[\\s:,—–-]|de |of |for )*\\d{1,4}(?:[/.-]\\d{1,4}){1,2}`,
);

// A heading, a list, a quote, a table, a code fence or an unclosed HTML comment.
const BLOCK_START_RE = /^ {0,3}(?:#{1,6}(?:\s|$)|(?:[-*+]|\d{1,9}[.)])(?:\s|$)|>|\||```|~~~|<!--)/;
// The line that makes the text above it a heading or the head of a table.
const UNDERLINE_RE = /^[\s|:=-]+$/;

const BOLD_OR_STRIKE_RE = /(`[^`]*`)|\*{2,}|~~/g;
const ITALIC_RE =
  /(`[^`]*`)|(?<![\p{L}\p{N}_])(__|[*_])(?=\S)((?:(?!\2).)+)(?<=\S)\2(?![\p{L}\p{N}_])/gu;

// False for a line of mentions alone, and for a rule.
const hasText = (line: string) => /[^\s*,:=_-]/.test(line.replace(MENTION_RE, ''));

// The paragraph the lines start with, or '' when they start with another block.
function leadingParagraph(lines: string[]): string {
  if (/^(?: {4}|\t)/.test(lines[0]!)) return '';
  const found = lines.findIndex(
    (line) => !line.trim() || BLOCK_START_RE.test(line) || UNDERLINE_RE.test(line),
  );
  const end = found === -1 ? lines.length : found;
  const next = lines[end]?.trim();
  return next && UNDERLINE_RE.test(next) ? '' : lines.slice(0, end).join(' ');
}

function textAfterDate(line: string): string {
  const date = SUMMARY_DATE_RE.exec(withoutMarkup(line));
  if (!date) return '';
  const text = withoutMarkup(line).slice(date[0].length);
  return text.replace(LEADING_MENTIONS_RE, '').replace(/^[\s.,:;—–-]+/, '');
}

// As many whole sentences as there are, over 80 characters.
const SENTENCES_RE = /^.{80,}[.!?…](?= )/u;

// The main sentence of a daily summary, as plain text: its first paragraph, or the text after the
// date when nothing follows the first line. '' when there is none. A text over `max` characters
// ends with its last sentence that fits, and is returned whole when none over 80 characters does.
export function summarySentence(body: string, max: number): string {
  const { line, rest } = splitFirstLine(body);
  const start = rest.findIndex(hasText);
  const marked = start === -1 ? textAfterDate(line) : leadingParagraph(rest.slice(start));
  const unmarked = marked.replace(BOLD_OR_STRIKE_RE, '$1').replace(ITALIC_RE, '$1$3');
  const text = withoutMarkup(unmarked).replace(/\s+/g, ' ').trim();
  const chars = [...text];
  if (chars.length <= max) return shown(text);
  const opening = chars.slice(0, max + 1).join('');
  return shown(SENTENCES_RE.exec(opening)?.[0] ?? text);
}
