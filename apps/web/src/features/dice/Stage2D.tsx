import { useEffect, useRef, useState } from "react";
import type { DiceStageProps } from "./stage";

const DURATION_MS = 1100;

/** Outline of each die seen from above, as points of a 100×100 box. */
const SHAPES: Record<number, string> = {
  4: "50,6 96,88 4,88",
  6: "10,10 90,10 90,90 10,90",
  8: "50,3 95,50 50,97 5,50",
  10: "50,3 95,40 78,92 22,92 5,40",
  12: "50,3 93,28 93,72 50,97 7,72 7,28",
  20: "50,2 92,26 92,74 50,98 8,74 8,26",
  100: "50,3 95,40 78,92 22,92 5,40",
};

/** Text that reads well on the chosen colour. */
export function textOn(color: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05
    ? "#ffffff"
    : "#000000";
}

/** Flat dice that shake through numbers and stop on the server's result. */
export function Stage2D({
  dice,
  seed,
  color,
  skip,
  onSettled,
}: DiceStageProps) {
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState(false);
  const done = useRef(onSettled);
  done.current = onSettled;

  useEffect(() => {
    setSettled(false);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finish = () => {
      setSettled(true);
      done.current();
    };
    if (skip || still) {
      finish();
      return;
    }
    const spin = setInterval(() => setTick((n) => n + 1), 80);
    const stop = setTimeout(() => {
      clearInterval(spin);
      finish();
    }, DURATION_MS);
    return () => {
      clearInterval(spin);
      clearTimeout(stop);
    };
  }, [dice, skip]);

  return (
    <div
      aria-hidden="true"
      className="flex min-h-24 flex-wrap items-center justify-center gap-3"
    >
      {dice.map((die, i) => {
        // A made-up face while spinning; the real one once stopped.
        const shown = settled
          ? die.value
          : (((seed >>> (i % 16)) + tick * 7 + i * 3) % die.faces) + 1;
        const turn = settled ? 0 : ((tick * 47 + i * 90 + seed) % 40) - 20;
        return (
          <svg
            key={i}
            viewBox="0 0 100 100"
            className={`size-20 transition-transform ${settled && !die.kept ? "opacity-40" : ""}`}
            style={{ transform: `rotate(${turn}deg)` }}
          >
            <polygon
              points={SHAPES[die.faces] ?? SHAPES[6]}
              fill={color}
              stroke="currentColor"
              strokeWidth="3"
            />
            <text
              x="50"
              y={die.faces === 4 ? 70 : 52}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={die.faces === 100 ? 26 : 34}
              fontWeight="bold"
              fill={textOn(color)}
            >
              {shown}
            </text>
          </svg>
        );
      })}
    </div>
  );
}
