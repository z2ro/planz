import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { useSendToSession } from '@/services/sessionTalk.service';
import { enterToSend } from '@/utils/enterToSend';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

// A message to the main session: a comment on the issue that mentions the project's agent.
export default function SessionTalkForm({ issueId, agent }: { issueId: number; agent: Assignee }) {
  const t = useTranslations('issue.sessions.talk');
  const send = useSendToSession(issueId);
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  // Set at once: `isPending` arrives a render later, after a second send could.
  const sending = useRef(false);

  async function submit() {
    const message = text.trim();
    if (!message || sending.current) return;
    sending.current = true;
    try {
      // On a line of its own, so the message keeps a list or a code block it starts with.
      await send.mutateAsync(`@${agent.username}\n\n${message}`);
      // Rendered before the next send is let through, or that one sends the text again.
      flushSync(() => setText(''));
      box.current?.focus();
    } catch {
      // Toasted by the MutationCache; the text stays.
    } finally {
      sending.current = false;
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex shrink-0 flex-col gap-2 border-t border-divider p-3"
    >
      <Textarea
        ref={box}
        dir="auto"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (send.isSuccess) send.reset();
        }}
        onKeyDown={enterToSend(() => void submit())}
        readOnly={send.isPending}
        aria-label={t('message')}
        placeholder={t('messagePlaceholder', { agent: agent.name })}
        className="max-h-40"
      />
      <div className="flex items-center justify-between gap-2">
        <p role="status" className="text-xs text-muted-foreground">
          {send.isSuccess && t('sent')}
        </p>
        <Button type="submit" size="sm" disabled={!text.trim() || send.isPending}>
          {t('send')}
        </Button>
      </div>
    </form>
  );
}
