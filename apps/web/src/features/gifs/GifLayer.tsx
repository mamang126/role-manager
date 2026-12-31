import Konva from "konva";
import { memo, useEffect, useRef } from "react";
import { Group, Image, Layer, Rect, Text } from "react-konva";
import type { BoardDrawing } from "../board/boardState";
import type { Gif } from "./giphy";
import { useGifVideo, useGifs } from "./media";

type GifData = Extract<BoardDrawing["data"], { kind: "gif" }>;

const GifNode = memo(function GifNode({
  data,
  hidden,
  gif,
}: {
  data: GifData;
  hidden: boolean;
  gif: Gif | undefined;
}) {
  const video = useGifVideo(gif?.video);
  return (
    <Group x={data.x} y={data.y} opacity={hidden ? 0.5 : 1}>
      {video ? (
        <Image
          image={video}
          width={data.width}
          height={data.height}
          perfectDrawEnabled={false}
        />
      ) : (
        <>
          <Rect width={data.width} height={data.height} fill="#334155" />
          <Text
            width={data.width}
            height={data.height}
            text="GIF"
            align="center"
            verticalAlign="middle"
            fontSize={Math.min(data.width, data.height) * 0.3}
            fill="#ffffff"
          />
        </>
      )}
    </Group>
  );
});

/**
 * The GIFs of a scene, on their own layer under the other drawings: it is redrawn on every
 * frame while there is one, and nothing else has to be.
 */
export function GifLayer({
  drawings,
  apiKey,
}: {
  drawings: readonly BoardDrawing[];
  apiKey: string | null;
}) {
  const layer = useRef<Konva.Layer>(null);
  const items = drawings.flatMap((d) =>
    d.data.kind === "gif"
      ? [{ id: d.id, data: d.data, hidden: d.hidden === true }]
      : [],
  );
  const gifs = useGifs(
    items.map((item) => item.data.gifId),
    apiKey,
  );
  const animated = items.length > 0;
  useEffect(() => {
    if (!animated || !layer.current) return;
    const animation = new Konva.Animation(() => {}, layer.current);
    animation.start();
    return () => {
      animation.stop();
    };
  }, [animated]);
  return (
    <Layer ref={layer} listening={false}>
      {items.map((item) => (
        <GifNode
          key={item.id}
          data={item.data}
          hidden={item.hidden}
          gif={gifs.get(item.data.gifId)}
        />
      ))}
    </Layer>
  );
}
