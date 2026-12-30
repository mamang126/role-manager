import { Canvas, useFrame } from "@react-three/fiber";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  BufferGeometry,
  CanvasTexture,
  EdgesGeometry,
  Float32BufferAttribute,
  SRGBColorSpace,
  type Group,
} from "three";
import { textOn } from "../Stage2D";
import type { DiceStageProps, StageDie } from "../stage";
import {
  centroid,
  cross,
  dot,
  faceNormal,
  normalize,
  scale,
  solidOf,
  sub,
  type DieShape,
} from "./geometry";
import {
  FRAME_SECONDS,
  loadPhysics,
  planDice,
  simulate,
  type BodySpec,
  type Recording,
} from "./simulate";

/*
 * The 3D dice: the same stage as the 2D one. The physics has already happened (`simulate`);
 * here the recording is only played back.
 */

const TEXTURE = 256;
/** Height of the writing on each face, as a part of the texture. */
const FONT: Record<DieShape, number> = {
  4: 0.17,
  6: 0.5,
  8: 0.28,
  10: 0.24,
  12: 0.36,
  20: 0.24,
};

/** 6 and 9 get a dot, to tell them apart upside down. */
const written = (label: string) =>
  label === "6" || label === "9" ? `${label}.` : label;

/** One face: its triangles, and the picture with its number. */
function facePicture(body: BodySpec, face: number, color: string) {
  const solid = solidOf(body.shape);
  const corners = solid.faces[face]!.map((i) => solid.vertices[i]!);
  const center = centroid(corners);
  const normal = faceNormal(solid, face);
  const towards = sub(corners[0]!, center);
  const up = normalize(sub(towards, scale(normal, dot(towards, normal))));
  const right = cross(up, normal);
  const radius = Math.max(...corners.map((c) => Math.hypot(...sub(c, center))));
  const uv = corners.map((c): [number, number] => {
    const d = sub(c, center);
    return [
      0.5 + dot(d, right) / (2 * radius),
      0.5 + dot(d, up) / (2 * radius),
    ];
  });

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TEXTURE;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = color;
  pen.fillRect(0, 0, TEXTURE, TEXTURE);
  pen.fillStyle = textOn(color);
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = `bold ${FONT[body.shape] * TEXTURE}px system-ui, sans-serif`;
  if (body.shape === 4) {
    // Each corner of the face shows the number of that corner of the die.
    solid.faces[face]!.forEach((vertex, i) => {
      const x = (uv[i]![0] - 0.5) * TEXTURE;
      const y = (0.5 - uv[i]![1]) * TEXTURE;
      pen.save();
      pen.translate(TEXTURE / 2 + x * 0.55, TEXTURE / 2 + y * 0.55);
      pen.rotate(Math.atan2(x, -y));
      pen.fillText(body.labels[vertex]!, 0, 0);
      pen.restore();
    });
  } else {
    pen.fillText(written(body.labels[face]!), TEXTURE / 2, TEXTURE / 2);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { corners, uv, texture };
}

function buildDie(body: BodySpec, color: string) {
  const solid = solidOf(body.shape);
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const textures = solid.faces.map((_, face) => {
    const { corners, uv, texture } = facePicture(body, face, color);
    const start = positions.length / 3;
    for (let i = 1; i < corners.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        positions.push(...corners[k]!);
        uvs.push(...uv[k]!);
      }
    }
    geometry.addGroup(start, positions.length / 3 - start, face);
    return texture;
  });
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const edges = new EdgesGeometry(geometry, 1);
  return { geometry, edges, textures };
}

function Die({
  body,
  color,
  faded,
  dimmed,
  ref,
}: {
  body: BodySpec;
  color: string;
  /** It will be dimmed at the end: the material has to be transparent from the start. */
  faded: boolean;
  dimmed: boolean;
  ref: (group: Group | null) => void;
}) {
  const built = useMemo(() => buildDie(body, color), [body, color]);
  useEffect(
    () => () => {
      built.geometry.dispose();
      built.edges.dispose();
      for (const texture of built.textures) texture.dispose();
    },
    [built],
  );
  return (
    <group ref={ref}>
      <mesh geometry={built.geometry}>
        {built.textures.map((texture, i) => (
          <meshStandardMaterial
            key={i}
            attach={`material-${i}`}
            map={texture}
            roughness={0.45}
            metalness={0.1}
            transparent={faded}
            opacity={dimmed ? 0.35 : 1}
          />
        ))}
      </mesh>
      <lineSegments geometry={built.edges}>
        <lineBasicMaterial color={textOn(color)} transparent opacity={0.5} />
      </lineSegments>
    </group>
  );
}

/** Frames slower than this on average and the device is better off with 2D. */
const SLOW_SECONDS = 1 / 22;

const NATURAL: Record<number, string> = { 20: "#f59e0b", 1: "#dc2626" };

function Playback({
  recording,
  dice,
  color,
  skip,
  onSettled,
  onSlow,
}: {
  recording: Recording;
  dice: readonly StageDie[];
  color: string;
  skip: boolean;
  onSettled: () => void;
  onSlow: () => void;
}) {
  const groups = useRef<(Group | null)[]>([]);
  const time = useRef(0);
  const count = useRef(0);
  const elapsed = useRef(0);
  const judged = useRef(false);
  const finished = useRef(false);
  const [settled, setSettled] = useState(false);
  // Which die each body shows: a d100 is two bodies.
  const owners = useMemo(
    () => dice.flatMap((die) => planDice([die]).map(() => die)),
    [dice],
  );

  useFrame((_, delta) => {
    const last = recording.frames.length - 1;
    // A tab in the background gives one huge step: it must not jump to the end.
    time.current += Math.min(delta, 0.1);
    const frame = skip
      ? last
      : Math.min(last, Math.floor(time.current / FRAME_SECONDS));
    recording.frames[frame]!.forEach((pose, i) => {
      const group = groups.current[i];
      group?.position.set(...pose.position);
      group?.quaternion.set(...pose.rotation);
    });
    // The first frame pays for compiling, and a huge one is a tab that was hidden.
    if (!judged.current && time.current > 0.1 && delta < 1) {
      count.current += 1;
      elapsed.current += delta;
      // Judged by time too: at 5 frames a second, 45 frames are far too long to wait.
      if (
        count.current === 45 ||
        (count.current >= 8 && elapsed.current > 1.5)
      ) {
        judged.current = true;
        if (elapsed.current / count.current > SLOW_SECONDS) onSlow();
      }
    }
    if (frame === last && !finished.current) {
      finished.current = true;
      setSettled(true);
      onSettled();
    }
  });

  return recording.bodies.map((body, i) => {
    const die = owners[i]!;
    // A natural 20 or 1 gets a ring under the die: the die keeps its colour.
    const ring =
      settled && die.kept && die.faces === 20 ? NATURAL[die.value] : undefined;
    const [x, , z] = recording.frames.at(-1)![i]!.position;
    return (
      <Fragment key={i}>
        <Die
          ref={(group) => {
            groups.current[i] = group;
          }}
          body={body}
          color={color}
          faded={!die.kept}
          dimmed={settled && !die.kept}
        />
        {ring && (
          <mesh position={[x, 0.02, z]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[1.15, 1.5, 48]} />
            <meshBasicMaterial color={ring} />
          </mesh>
        )}
      </Fragment>
    );
  });
}

export default function Stage3D({
  dice,
  seed,
  color,
  skip,
  strength = 1,
  onSettled,
  onFail,
}: DiceStageProps & {
  /** The 3D dice cannot be shown here: use the 2D ones. */
  onFail: () => void;
}) {
  // The canvas stays between throws: creating a WebGL context is slow on a phone.
  const [thrown, setThrown] = useState<{
    seed: number;
    recording: Recording;
  }>();
  const [still, setStill] = useState<number>();
  const fail = useRef(onFail);
  fail.current = onFail;
  // Unmounting the canvas loses its context on purpose: that is not a failure.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    loadPhysics()
      .then(() => {
        if (current) {
          setThrown({ seed, recording: simulate(dice, seed, strength) });
        }
      })
      .catch(() => {
        if (current) fail.current();
      });
    return () => {
      current = false;
    };
  }, [dice, seed, strength]);

  return (
    <div aria-hidden="true" className="h-56 w-full" data-testid="stage-3d">
      <Canvas
        frameloop={still === seed ? "demand" : "always"}
        camera={{ position: [0, 11.8, 0.01], fov: 38 }}
        dpr={[1, 2]}
        onCreated={({ camera, gl }) => {
          camera.lookAt(0, 0, 0);
          gl.domElement.addEventListener("webglcontextlost", () => {
            if (mounted.current) fail.current();
          });
        }}
      >
        <ambientLight intensity={1.3} />
        <directionalLight position={[4, 10, 6]} intensity={1.6} />
        {thrown?.seed === seed && (
          <Playback
            key={seed}
            recording={thrown.recording}
            dice={dice}
            color={color}
            skip={skip}
            onSettled={() => {
              setStill(seed);
              onSettled();
            }}
            onSlow={() => fail.current()}
          />
        )}
      </Canvas>
    </div>
  );
}
