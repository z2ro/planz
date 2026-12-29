import type { Edge, Node } from '@xyflow/react';
import type { IssueSession } from '@/utils/issueSessions';
import {
  CARD_WIDTH,
  type MapAgendaNode,
  type MapEdge,
  type MapFrontNode,
  type MapItemNode,
  type MapNode,
  type MapProofNode,
  type MapSessionNode,
  type MapSide,
  type MapWaitingNode,
} from './issueMap';
import { placeArrows, type MapArrow } from './mapArrows';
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
export type MapAgendaFlowNode = FlowNode<MapAgendaNode>;
export type MapWaitingFlowNode = FlowNode<MapWaitingNode & Pick<MapNodeActions, 'onAnswer'>>;

export type MapArrowFlowEdge = Edge<MapArrow & Pick<MapEdge, 'kind'> & Record<string, unknown>>;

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
  if (kind === 'contains') return MAP_KINDS.front.color;
  return kind === 'blocks' ? BLOCKS_COLOR : MAP_KINDS[kind].color;
}

export function toFlowEdges(nodes: MapNode[], edges: MapEdge[]): MapArrowFlowEdge[] {
  const arrows = placeArrows(nodes, edges);
  return edges.flatMap(({ id, kind, source, target, sourceSide, targetSide }, index) => {
    const arrow = arrows[index];
    if (!arrow) return [];
    return {
      id,
      type: 'arrow',
      source,
      target,
      sourceHandle: handleId('source', sourceSide),
      targetHandle: handleId('target', targetSide),
      data: { kind, ...arrow },
      style: {
        stroke: edgeColor(kind),
        strokeWidth: 2,
        strokeDasharray: kind === 'contains' || kind === 'blocks' ? undefined : '6 5',
      },
    };
  });
}
