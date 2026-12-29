import type { ReactNode } from 'react';
import { Handle, Position } from '@xyflow/react';
import { cn } from '@/lib/utils';
import { handleId } from '../../utils/mapFlow';

const TYPES = ['target', 'source'] as const;
const SIDES = [Position.Left, Position.Right] as const;
const BODY_CLASS =
  'flex min-h-0 w-full flex-1 cursor-pointer flex-col gap-1 rounded-md p-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset';

// The click on the card reaches the canvas, which opens the issue; the button makes that
// work from the keyboard. With `href` the card is a link that opens in a new tab, and its click
// stays off the canvas. With `onOpen` the card is a button that opens a dialog of its own, link
// or not. With `still` a click on the card does nothing. `action` is a control of its own, outside
// the button or the link.
export default function MapNodeShell({
  className,
  href,
  onOpen,
  still,
  action,
  children,
}: {
  className?: string;
  href?: string | null;
  onOpen?: () => void;
  still?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  let body = (
    <button type="button" className={BODY_CLASS}>
      {children}
    </button>
  );
  if (still) {
    body = (
      <div onClick={(e) => e.stopPropagation()} className={cn(BODY_CLASS, 'cursor-default')}>
        {children}
      </div>
    );
  } else if (onOpen) {
    body = (
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        className={BODY_CLASS}
      >
        {children}
      </button>
    );
  } else if (href) {
    body = (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className={BODY_CLASS}
      >
        {children}
      </a>
    );
  }

  return (
    <div
      className={cn(
        'map-node kanban-card flex h-full w-full flex-col overflow-hidden rounded-md text-xs shadow-sm ring-1 ring-border',
        className,
      )}
    >
      {TYPES.map((type) =>
        SIDES.map((side) => (
          <Handle
            key={handleId(type, side)}
            id={handleId(type, side)}
            type={type}
            position={side}
            isConnectable={false}
            className="pointer-events-none !border-0 !bg-transparent"
          />
        )),
      )}
      {body}
      {action}
    </div>
  );
}
