import { useMemo } from 'react';
import { Background, Controls, MiniMap, ReactFlow, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTranslations } from 'next-intl';
import type { IssueSession } from '@/utils/issueSessions';
import type { MapEdge, MapKind, MapNode } from '../../utils/issueMap';
import { toFlowEdges, toFlowNodes, type MapAnswerRequest } from '../../utils/mapFlow';
import { MAP_KINDS } from '../../utils/mapKinds';
import MapAgendaNode from './MapAgendaNode';
import MapArrow from './MapArrow';
import MapIssueNode from './MapIssueNode';
import MapProofNode from './MapProofNode';
import MapSessionNode from './MapSessionNode';
import MapWaitingNode from './MapWaitingNode';

const NODE_TYPES = {
  front: MapIssueNode,
  item: MapIssueNode,
  proof: MapProofNode,
  waiting: MapWaitingNode,
  waitingOnYou: MapWaitingNode,
  session: MapSessionNode,
  agenda: MapAgendaNode,
} satisfies Record<MapKind, unknown>;

const EDGE_TYPES = { arrow: MapArrow };

const minimapColor = (node: Node) => MAP_KINDS[node.type as MapKind].color;

// The canvas is only read: the positions are computed, never stored.
export default function MapCanvas({
  map,
  onToggleClosed,
  onAnswer,
  onOpenSession,
  onOpenIssue,
}: {
  map: { nodes: MapNode[]; edges: MapEdge[] };
  onToggleClosed: (issueId: number) => void;
  onAnswer: (request: MapAnswerRequest) => void;
  onOpenSession?: (issueId: number, session: IssueSession) => void;
  onOpenIssue: (issueId: number) => void;
}) {
  const t = useTranslations('workItems.map');
  const tZoom = useTranslations('common.documentViewer');
  const nodes = useMemo(
    () => toFlowNodes(map.nodes, { onToggleClosed, onAnswer, onOpenSession }),
    [map, onToggleClosed, onAnswer, onOpenSession],
  );
  const edges = useMemo(() => toFlowEdges(map.nodes, map.edges), [map]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      onNodeClick={(_, node) => onOpenIssue(node.data.issueId as number)}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      elementsSelectable={false}
      deleteKeyCode={null}
      selectionKeyCode={null}
      onlyRenderVisibleElements
      // Opens on the first fronts at a readable size.
      defaultViewport={{ x: 24, y: 24, zoom: 1 }}
      minZoom={0.1}
      // globals.css sets the canvas colors (see NoteCanvas).
      colorMode="light"
      proOptions={{ hideAttribution: true }}
      ariaLabelConfig={{
        'controls.zoomIn.ariaLabel': tZoom('zoomIn'),
        'controls.zoomOut.ariaLabel': tZoom('zoomOut'),
        'controls.fitView.ariaLabel': t('fitView'),
        'minimap.ariaLabel': t('minimap'),
      }}
    >
      <Background />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable nodeColor={minimapColor} />
    </ReactFlow>
  );
}
