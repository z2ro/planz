'use client';

import { useEffect, useRef } from 'react';
import { Content as DialogContent } from '@radix-ui/react-dialog';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { Dialog, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import type { IssueSession } from '@/utils/issueSessions';
import SessionPanelBody from './SessionPanelBody';
import SessionPanelClose from './SessionPanelClose';

// The conversation of one session, at the end edge over the page, which stays in use beside it.
// It is a dialog, so Escape closes it before what is behind it. `sessions` are the ones the issue
// has now; `opened` is the one that was picked, which has a key.
export default function SessionPanel({
  project,
  issueId,
  sessions,
  opened,
  onClose,
}: {
  project: ProjectDetail;
  issueId: number;
  sessions: IssueSession[];
  opened: IssueSession;
  onClose: () => void;
}) {
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  function takeFocus() {
    if (!content.current || content.current.contains(document.activeElement)) return;
    opener.current = document.activeElement;
    content.current.focus();
  }
  // For another session picked while the panel is open. The dialog tells when it first opens.
  useEffect(takeFocus, [issueId, opened]);

  return (
    <Dialog open modal={false} onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogContent
          ref={content}
          tabIndex={-1}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            takeFocus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (opener.current instanceof HTMLElement)
              opener.current.focus({ preventScroll: true });
          }}
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-y-0 end-0 z-50 flex w-full flex-col bg-card text-card-foreground shadow-[var(--side-panel-shadow)] outline-none motion-safe:animate-in motion-safe:fade-in-0 md:w-[min(32rem,50vw)]"
        >
          <SessionPanelBody
            key={`${issueId}|${opened.key}`}
            project={project}
            issueId={issueId}
            sessions={sessions}
            opened={opened}
            Title={DialogTitle}
            action={<SessionPanelClose />}
          />
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
