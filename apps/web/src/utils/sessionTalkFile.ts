import { open } from 'node:fs/promises';
import path from 'node:path';
import { parseSessionTalk, type SessionTalk } from '@/utils/sessionTalk';

const MAX_BYTES = 32 * 1024 * 1024;

const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

// The conversation file of an issue, or null when it has none. `id` has to come from the api's
// answer about an issue the caller may read, never from the request. The errors name no path and
// no content.
export async function readSessionTalk(folder: string, id: unknown): Promise<SessionTalk | null> {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;
  const file = await open(path.join(/* turbopackIgnore: true */ folder, `${id}.json`), 'r').catch(
    (error: unknown) => {
      if (isMissing(error)) return null;
      throw new Error('Conversation file not readable');
    },
  );
  if (!file) return null;
  try {
    const { size } = await file.stat();
    const talk = size > MAX_BYTES ? null : parseSessionTalk(await file.readFile('utf8'));
    if (!talk) throw new Error('Conversation file not usable');
    return talk;
  } finally {
    await file.close();
  }
}
