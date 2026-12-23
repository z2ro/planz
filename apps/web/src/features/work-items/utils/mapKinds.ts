import {
  BellRing,
  CornerDownRight,
  Flag,
  Hourglass,
  ListChecks,
  type LucideIcon,
} from 'lucide-react';
import type { MapKind } from './issueMap';

// The name of a kind is a message under `workItems.map.kinds`.
export const MAP_KINDS: Record<MapKind, { icon: LucideIcon; color: string }> = {
  front: { icon: Flag, color: 'var(--map-front)' },
  item: { icon: CornerDownRight, color: 'var(--subtle-foreground)' },
  proof: { icon: ListChecks, color: 'var(--map-proof)' },
  waiting: { icon: Hourglass, color: 'var(--warning)' },
  waitingOnYou: { icon: BellRing, color: 'var(--warning)' },
};

export const BLOCKS_COLOR = 'var(--destructive-text)';
