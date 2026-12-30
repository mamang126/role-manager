import { Component, lazy, Suspense, useState } from "react";
import { useDicePreferences } from "./preferences";
import type { DiceStageProps } from "./stage";
import { Stage2D } from "./Stage2D";

// three.js and the physics are downloaded only when the first 3D die is thrown.
const Stage3D = lazy(() => import("./three/Stage3D"));

/** Once a device has proved unable, it is not asked again until the page is reloaded. */
let unable = false;
let webgl: boolean | undefined;

function hasWebgl(): boolean {
  webgl ??= Boolean(document.createElement("canvas").getContext("webgl2"));
  return webgl;
}

/** Twelve ten-sided dice at most in the tray; a d100 counts as two. */
const fits = (dice: DiceStageProps["dice"]) =>
  dice.reduce((n, die) => n + (die.faces === 100 ? 2 : 1), 0) <= 12;

class Fallback extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    unable = true;
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The 3D stage where it can be, the 2D one everywhere else, with the same interface. */
export function DiceStage(props: DiceStageProps) {
  const preferences = useDicePreferences();
  const [failed, setFailed] = useState(unable);
  const flat = <Stage2D {...props} />;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (
    failed ||
    still ||
    !preferences.threeD ||
    !preferences.animation ||
    !fits(props.dice) ||
    !hasWebgl()
  ) {
    return flat;
  }
  return (
    <Fallback fallback={flat}>
      <Suspense fallback={<div className="h-56" />}>
        <Stage3D
          {...props}
          onFail={() => {
            unable = true;
            setFailed(true);
          }}
        />
      </Suspense>
    </Fallback>
  );
}
