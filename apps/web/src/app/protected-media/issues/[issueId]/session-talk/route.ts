import { serverRuntimeEnv } from '@/utils/runtimeEnv';
import { readSessionTalk } from '@/utils/sessionTalkFile';

const ISSUE_ID = /^[1-9]\d{0,9}$/;
const TIMEOUT_MS = 10_000;
const HEADERS = { 'cache-control': 'private, no-store' };

const refuse = (status: number) => new Response(null, { status, headers: HEADERS });

// The conversations of an issue's Claude Code sessions. The api decides who may read them: it is
// asked for the issue with the caller's own cookie, and its answer names the file. No access, no
// issue and no file give the same 404, and no failure says more than its status.
export async function GET(request: Request, { params }: { params: Promise<{ issueId: string }> }) {
  const folder = process.env.SESSION_TALK_DIR;
  if (!folder) return refuse(404);
  const cookie = request.headers.get('cookie');
  if (!cookie) return refuse(401);
  const { issueId } = await params;
  if (!ISSUE_ID.test(issueId)) return refuse(404);

  let identifier: unknown;
  try {
    const origin = process.env.SERVICE_URL_API || serverRuntimeEnv().apiUrl;
    const issue = await fetch(`${origin}/issues/${issueId}`, {
      headers: { cookie },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (issue.status === 401) return refuse(401);
    if (issue.status === 403 || issue.status === 404) return refuse(404);
    if (!issue.ok) return refuse(502);
    identifier = ((await issue.json()) as { identifier?: unknown } | null)?.identifier;
  } catch {
    return refuse(502);
  }

  try {
    const talk = await readSessionTalk(folder, identifier);
    return talk ? Response.json(talk, { headers: HEADERS }) : refuse(404);
  } catch {
    return refuse(500);
  }
}
