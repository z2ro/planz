import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { IssueSession } from '@/utils/issueSessions';
import {
  CARD_WIDTH,
  type MapEdge,
  type MapFrontNode,
  type MapItemNode,
  type MapNode,
  type MapProofNode,
  type MapSessionNode,
  type MapSide,
  type MapWaitingNode,
} from './issueMap';
import { BLOCKS_COLOR, MAP_KINDS } from './mapKinds';

export interface MapAnswerRequest {
  issueId: number;
  // Whether the dialog opens with the caret in the reply box.
  reply: boolean;
}

interface MapNodeActions {
  onToggleClosed: (issueId: number) => void;
  onAnswer: (request: MapAnswerRequest) => void;
  // Absent where a session opens as its link or its issue.
  onOpenSession?: (issueId: number, session: IssueSession) => void;
}

type FlowNode<T> = Node<T & Record<string, unknown>>;
export type MapIssueFlowNode = FlowNode<
  (MapFrontNode | MapItemNode) & Pick<MapNodeActions, 'onToggleClosed'>
>;
export type MapProofFlowNode = FlowNode<MapProofNode>;
export type MapSessionFlowNode = FlowNode<MapSessionNode & Pick<MapNodeActions, 'onOpenSession'>>;
export type MapWaitingFlowNode = FlowNode<MapWaitingNode & Pick<MapNodeActions, 'onAnswer'>>;

export const handleId = (type: 'source' | 'target', side: MapSide) => `${type}-${side}`;

export function toFlowNodes(nodes: MapNode[], actions: MapNodeActions): Node[] {
  return nodes.map((node) => {
    const size = { width: CARD_WIDTH, height: node.height };
    return {
      id: node.id,
      type: node.kind,
      position: { x: node.x, y: node.y },
      ...size,
      // Keeps xyflow's handle positions, and with them the arrows, when the nodes are rebuilt.
      measured: size,
      data: { ...node, ...actions },
    };
  });
}

function edgeColor(kind: MapEdge['kind']): string {
  if (kind === 'contains') return 'var(--muted-foreground)';
  return kind === 'blocks' ? BLOCKS_COLOR : MAP_KINDS[kind].color;
}

export function toFlowEdges(edges: MapEdge[]): Edge[] {
  return edges.map(({ id, kind, source, target, sourceSide, targetSide }) => {
    const color = edgeColor(kind);
    return {
      id,
      source,
      target,
      sourceHandle: handleId('source', sourceSide),
      targetHandle: handleId('target', targetSide),
      // A bezier between two handles of one side and one x is a straight line on the cards' edge.
      ...(sourceSide === targetSide && {
        type: 'smoothstep',
        pathOptions: { offset: 32, borderRadius: 16 },
      }),
      style: { stroke: color },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    };
  });
}
