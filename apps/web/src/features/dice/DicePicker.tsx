import { Button } from "@role-manager/ui";
import { useDicePickerText } from "../../i18n/dicePicker";
import { POOL_FACES, addBonus, addDie, diceCount, type Pool } from "./pool";

/** Choosing the dice by tapping them, without having to know the notation. */
export function DicePicker({
  pool,
  onChange,
}: {
  pool: Pool;
  onChange(pool: Pool): void;
}) {
  const p = useDicePickerText();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{p("pick")}</p>
      <ul className="grid grid-cols-4 gap-2">
        {POOL_FACES.map((faces) => {
          const die = `d${faces}`;
          const count = pool.dice[faces] ?? 0;
          return (
            <li key={faces} className="flex flex-col gap-1">
              <Button
                type="button"
                variant={count ? "default" : "outline"}
                className="h-12"
                aria-label={p("addDie", { die })}
                onClick={() => onChange(addDie(pool, faces, 1))}
              >
                {count ? `${count}${die}` : die}
              </Button>
              {count > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={p("removeDie", { die })}
                  onClick={() => onChange(addDie(pool, faces, -1))}
                >
                  −
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <div
        role="group"
        aria-label={p("bonus")}
        className="flex items-center gap-2"
      >
        <span className="text-sm font-medium">{p("bonus")}</span>
        <Button
          type="button"
          variant="outline"
          aria-label={p("bonusDown")}
          onClick={() => onChange(addBonus(pool, -1))}
        >
          −
        </Button>
        <output className="min-w-10 text-center text-lg font-bold">
          {pool.bonus > 0 ? `+${pool.bonus}` : pool.bonus}
        </output>
        <Button
          type="button"
          variant="outline"
          aria-label={p("bonusUp")}
          onClick={() => onChange(addBonus(pool, 1))}
        >
          +
        </Button>
      </div>
      {diceCount(pool) === 0 && (
        <p className="text-sm text-muted-foreground">{p("pickHelp")}</p>
      )}
    </div>
  );
}
