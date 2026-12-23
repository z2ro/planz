import type { ReactNode } from 'react';
import { Handle, Position } from '@xyflow/react';
import { cn } from '@/lib/utils';
import { handleId } from '../../utils/mapFlow';

const TYPES = ['target', 'source'] as const;
const SIDES = [Position.Left, Position.Right] as const;

// The click on the card reaches the canvas, which opens the issue; the button makes that
// work from the keyboard. `action` is a control of its own, outside that button.
export default function MapNodeShell({
  className,
  action,
  children,
}: {
  className?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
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
      <button
        type="button"
        className="flex min-h-0 w-full flex-1 cursor-pointer flex-col gap-1 rounded-md p-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {children}
      </button>
      {action}
    </div>
  );
}
