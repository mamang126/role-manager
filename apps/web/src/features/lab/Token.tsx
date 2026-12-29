import { Circle, Group, Text } from "react-konva";
import { LAB_MAP } from "./messages";
import { TOKEN_RADIUS, initialPosition } from "./constants";

export interface TokenProps {
  id: number;
  /** Called on every drag step and at the end. Positions are not kept in React state. */
  onMove?: (id: number, x: number, y: number) => void;
  draggable: boolean;
  /** Position set by the server (display). Ignored when the token is draggable. */
  position?: { x: number; y: number };
}

export function Token({ id, onMove, draggable, position }: TokenProps) {
  const start = position ?? initialPosition(id);
  return (
    <Group
      x={start.x}
      y={start.y}
      draggable={draggable}
      dragBoundFunc={(pos) => ({
        x: Math.min(LAB_MAP.width, Math.max(0, pos.x)),
        y: Math.min(LAB_MAP.height, Math.max(0, pos.y)),
      })}
      onDragMove={(e) => onMove?.(id, e.target.x(), e.target.y())}
      onDragEnd={(e) => onMove?.(id, e.target.x(), e.target.y())}
    >
      <Circle
        radius={TOKEN_RADIUS}
        fill="#c2410c"
        stroke="#ffffff"
        strokeWidth={6}
        shadowBlur={10}
        shadowOpacity={0.3}
      />
      <Text
        x={-TOKEN_RADIUS}
        y={-TOKEN_RADIUS}
        width={TOKEN_RADIUS * 2}
        height={TOKEN_RADIUS * 2}
        text={String(id + 1)}
        fontSize={56}
        fontStyle="bold"
        fill="#ffffff"
        align="center"
        verticalAlign="middle"
        listening={false}
      />
    </Group>
  );
}
