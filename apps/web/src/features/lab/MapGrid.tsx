import { Layer, Line, Rect } from "react-konva";
import { GRID_STEP, LAB_MAP } from "./constants";

/** Static grid and map border. Not listening: it never takes pointer events from tokens. */
export function MapGrid() {
  const lines = [];
  for (let x = 0; x <= LAB_MAP.width; x += GRID_STEP) {
    lines.push(
      <Line
        key={`v${x}`}
        points={[x, 0, x, LAB_MAP.height]}
        stroke="#94a3b8"
        strokeWidth={2}
      />,
    );
  }
  for (let y = 0; y <= LAB_MAP.height; y += GRID_STEP) {
    lines.push(
      <Line
        key={`h${y}`}
        points={[0, y, LAB_MAP.width, y]}
        stroke="#94a3b8"
        strokeWidth={2}
      />,
    );
  }
  return (
    <Layer listening={false}>
      <Rect
        x={0}
        y={0}
        width={LAB_MAP.width}
        height={LAB_MAP.height}
        fill="#f1f5f9"
        stroke="#334155"
        strokeWidth={8}
      />
      {lines}
    </Layer>
  );
}
