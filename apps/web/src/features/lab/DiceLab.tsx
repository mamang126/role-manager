import { Button } from "@role-manager/ui";
import { useState } from "react";
import { inputClass } from "../../components/Field";
import { DiceStage } from "../dice/DiceStage";
import type { StageDie } from "../dice/stage";

const FACES = [4, 6, 8, 10, 12, 20, 100];

/** Lab page of the 3D dice (F3-15): any die lands on the number asked for. Only in dev. */
export default function DiceLab() {
  const [faces, setFaces] = useState(20);
  const [value, setValue] = useState(20);
  const [count, setCount] = useState(1);
  const [thrown, setThrown] = useState<{ dice: StageDie[]; seed: number }>();
  const [skip, setSkip] = useState(false);
  const [settled, setSettled] = useState(false);

  const number = (
    label: string,
    current: number,
    max: number,
    set: (n: number) => void,
  ) => (
    <label className="flex flex-col text-sm">
      {label}
      <input
        className={inputClass}
        type="number"
        min={1}
        max={max}
        value={current}
        onChange={(e) =>
          set(Math.min(max, Math.max(1, Number(e.target.value))))
        }
      />
    </label>
  );

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-3 p-4">
      <h1 className="text-xl font-bold">Dice lab</h1>
      <label className="flex flex-col text-sm">
        Faces
        <select
          className={inputClass}
          value={faces}
          onChange={(e) => {
            setFaces(Number(e.target.value));
            setValue(1);
          }}
        >
          {FACES.map((f) => (
            <option key={f} value={f}>
              d{f}
            </option>
          ))}
        </select>
      </label>
      {number("Result", value, faces, setValue)}
      {number("Dice", count, 6, setCount)}
      <Button
        onClick={() => {
          setSkip(false);
          setSettled(false);
          setThrown({
            dice: Array.from({ length: count }, () => ({
              faces,
              value,
              kept: true,
            })),
            seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
          });
        }}
      >
        Throw
      </Button>
      <div onClick={() => setSkip(true)}>
        {thrown && (
          <DiceStage
            key={thrown.seed}
            {...thrown}
            color="#1d4ed8"
            skip={skip}
            onSettled={() => setSettled(true)}
          />
        )}
      </div>
      <p role="status">{settled ? "settled" : ""}</p>
    </main>
  );
}
