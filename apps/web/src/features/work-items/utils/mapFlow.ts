import { MarkerType, type Edge, type Node } from '@xyflow/react';
import {
  CARD_WIDTH,
  type MapEdge,
  type MapFrontNode,
  type MapItemNode,
  type MapNode,
  type MapProofNode,
  type MapSide,
  type MapWaitingNode,
} from './issueMap';
import { BLOCKS_COLOR, MAP_KINDS } from './mapKinds';

type FlowNode<T> = Node<T & Record<string, unknown>>;
export type MapIssueFlowNode = FlowNode<
  (MapFrontNode | MapItemNode) & { onToggleClosed: (issueId: number) => void }
>;
export type MapProofFlowNode = FlowNode<MapProofNode>;
export type MapWaitingFlowNode = FlowNode<MapWaitingNode>;

export const handleId = (type: 'source' | 'target', side: MapSide) => `${type}-${side}`;

export function toFlowNodes(nodes: MapNode[], onToggleClosed: (issueId: number) => void): Node[] {
  return nodes.map((node) => {
    const size = { width: CARD_WIDTH, height: node.height };
    return {
      id: node.id,
      type: node.kind,
      position: { x: node.x, y: node.y },
      ...size,
      // Keeps xyflow's handle positions, and with them the arrows, when the nodes are rebuilt.
      measured: size,
      data: { ...node, onToggleClosed },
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
