import { CARD_WIDTH, COLUMN_GAP, type MapEdge, type MapNode, type MapSide } from './issueMap';

const HEAD_LENGTH = 18;
// The room a name takes on the canvas, outline included.
const NAME_HEIGHT = 18;
// A block enters a card above the middle and leaves below it, clear of the other arrows.
const BLOCK_SHIFT = 20;

interface Point {
  x: number;
  y: number;
}

export interface MapArrow {
  // The line, which ends at the base of the head.
  line: string;
  head: string;
  // The center of the name.
  name: Point;
}

type Curve = [Point, Point, Point, Point];

const middle = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

// The point of the curve at `t` and the two control points beside it (De Casteljau), which
// together split the curve in two.
function split([start, c1, c2, end]: Curve, t: number) {
  const a = middle(start, c1, t);
  const b = middle(c1, c2, t);
  const c = middle(c2, end, t);
  const before = middle(a, b, t);
  const after = middle(b, c, t);
  return { first: a, before, point: middle(before, after, t), after, last: c };
}

const outward = (side: MapSide) => (side === 'right' ? 1 : -1);

function anchor(node: MapNode, side: MapSide, shift: number): Point {
  return { x: node.x + (side === 'right' ? CARD_WIDTH : 0), y: node.y + node.height / 2 + shift };
}

// The curve, and where on it the name goes: the middle of the gap the arrow enters its target
// from, which is the one place every arrow has clear of the cards.
function curveOf(edge: MapEdge, source: MapNode, target: MapNode) {
  const shift = edge.kind === 'blocks' ? BLOCK_SHIFT : 0;
  const start = anchor(source, edge.sourceSide, shift);
  const tip = anchor(target, edge.targetSide, -shift);
  const end = { x: tip.x + outward(edge.targetSide) * HEAD_LENGTH, y: tip.y };
  const gapX = tip.x + (outward(edge.targetSide) * COLUMN_GAP) / 2;

  if (edge.sourceSide === edge.targetSide) {
    // Controls that put the middle of the curve on `gapX`.
    const x = (gapX - (start.x + end.x) / 8) / 0.75;
    return { curve: [start, { x, y: start.y }, { x, y: end.y }, end] as Curve, t: 0.5, tip, gapX };
  }
  const x = (start.x + end.x) / 2;
  const curve: Curve = [start, { x, y: start.y }, { x, y: end.y }, end];
  // x moves one way along this curve, so halving finds the point on `gapX`.
  let low = 0;
  let high = 1;
  for (let i = 0; i < 20; i++) {
    const t = (low + high) / 2;
    if (split(curve, t).point.x < gapX === start.x < end.x) low = t;
    else high = t;
  }
  return { curve, t: low, tip, gapX };
}

// The free height nearest to `wanted`, with `taken` in ascending order. Whole numbers, so that a
// step of NAME_HEIGHT is exact.
function freeHeight(taken: number[], wanted: number): number {
  const past = (step: number) => (y: number, other: number) =>
    Math.abs(other - y) < NAME_HEIGHT ? other + step : y;
  const above = taken.reduceRight(past(-NAME_HEIGHT), Math.round(wanted));
  const below = taken.reduce(past(NAME_HEIGHT), Math.round(wanted));
  return wanted - above < below - wanted ? above : below;
}

const at = ({ x, y }: Point) => `${x},${y}`;

// The arrows, in the order of `edges`. The names of one gap are stacked in one column, each at a
// height of its own, and a name that has to leave its line takes the line along. An edge whose card
// is missing gets null.
export function placeArrows(nodes: MapNode[], edges: MapEdge[]): (MapArrow | null)[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const takenByGap = new Map<number, number[]>();
  // The blocks come last in `edges`, so they are the ones that make room.
  return edges.map((edge) => {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) return null;
    const { curve, t, tip, gapX } = curveOf(edge, source, target);
    const [start, , , end] = curve;
    const { first, before, point, after, last } = split(curve, t);

    const taken = takenByGap.get(gapX) ?? [];
    takenByGap.set(gapX, taken);
    const name = { x: gapX, y: freeHeight(taken, point.y) };
    taken.push(name.y);
    taken.sort((a, b) => a - b);
    const moved = ({ x, y }: Point) => at({ x, y: y + name.y - point.y });

    return {
      line: `M${at(start)} C${at(first)} ${moved(before)} ${at(name)} C${moved(after)} ${at(last)} ${at(end)}`,
      head: `M${at(tip)} L${end.x},${tip.y - HEAD_LENGTH / 2} V${tip.y + HEAD_LENGTH / 2} Z`,
      name,
    };
  });
}
