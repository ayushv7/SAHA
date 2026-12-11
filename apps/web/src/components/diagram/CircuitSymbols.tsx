import type { DiagramNode } from '@saha/shared';

/** Simple schematic symbols, drawn at the part's position. Decorative: the widget speaks. */
export function CircuitSymbol({ node }: { node: DiagramNode }) {
  const { x, y, kind } = node;
  switch (kind) {
    case 'cell':
      // Long and short plates across a vertical wire.
      return (
        <g className="symbol">
          <rect x={x - 6} y={y - 4} width={12} height={8} className="symbol__gap" />
          <line x1={x - 6} y1={y - 2} x2={x + 6} y2={y - 2} />
          <line x1={x - 3} y1={y + 2} x2={x + 3} y2={y + 2} className="symbol__thick" />
        </g>
      );
    case 'switch':
      return (
        <g className="symbol">
          <rect x={x - 6} y={y - 4} width={12} height={8} className="symbol__gap" />
          <circle cx={x - 5} cy={y} r={1.2} />
          <circle cx={x + 5} cy={y} r={1.2} />
          <line x1={x - 5} y1={y} x2={x + 4} y2={y - 5} />
        </g>
      );
    case 'bulb':
      return (
        <g className="symbol">
          <circle cx={x} cy={y} r={5} className="symbol__fill" />
          <line x1={x - 3.5} y1={y - 3.5} x2={x + 3.5} y2={y + 3.5} />
          <line x1={x - 3.5} y1={y + 3.5} x2={x + 3.5} y2={y - 3.5} />
        </g>
      );
    case 'resistor':
      return (
        <g className="symbol">
          <rect x={x - 3} y={y - 8} width={6} height={16} className="symbol__fill" />
        </g>
      );
    case 'junction':
      return (
        <g className="symbol">
          <circle cx={x} cy={y} r={1.8} className="symbol__dot" />
        </g>
      );
  }
}

/** Where a part's drawn label sits, so it does not cover its wires or other labels. */
export function labelAnchor(node: DiagramNode): {
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
} {
  if (node.x <= 15) return { x: node.x + 8, y: node.y + 1.5, anchor: 'start' };
  if (node.x >= 85) return { x: node.x + 11, y: node.y + 1.5, anchor: 'start' };
  if (node.kind === 'resistor') return { x: node.x - 6, y: node.y + 1.5, anchor: 'end' };
  return { x: node.x, y: node.y + (node.y < 50 ? -8 : 11), anchor: 'middle' };
}
