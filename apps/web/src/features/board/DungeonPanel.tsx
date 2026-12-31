import type {
  DungeonArea,
  DungeonChange,
  DungeonDoor,
  GmDungeon,
} from "@role-manager/protocol";
import { Button } from "@role-manager/ui";
import { useMapgenText } from "../../i18n/mapgen";
import { doorsOf } from "../mapgen/dungeon/view";

interface DungeonPanelProps {
  dungeon: GmDungeon;
  selected: number | null;
  onSelect(areaId: number | null): void;
  onChange(change: DungeonChange): void;
}

/** Which wall of an area a door is on, seen from the middle of it. */
function sideOf(area: DungeonArea, door: DungeonDoor): "n" | "s" | "e" | "w" {
  const left = Math.min(...area.rects.map((r) => r[0]));
  const top = Math.min(...area.rects.map((r) => r[1]));
  const width = Math.max(...area.rects.map((r) => r[0] + r[2])) - left;
  const height = Math.max(...area.rects.map((r) => r[1] + r[3])) - top;
  const dx = door.x + 0.5 - (left + width / 2);
  const dy = door.y + 0.5 - (top + height / 2);
  if (Math.abs(dx) / width > Math.abs(dy) / height) return dx > 0 ? "e" : "w";
  return dy > 0 ? "s" : "n";
}

/**
 * The game master's dungeon: the notes of a room and everything that can be uncovered, also
 * without the pointer.
 */
export function DungeonPanel({
  dungeon,
  selected,
  onSelect,
  onChange,
}: DungeonPanelProps) {
  const text = useMapgenText();
  const { data, state } = dungeon;
  const area = data.areas.find((a) => a.id === selected);
  const rooms = data.areas
    .filter((a) => a.number !== undefined)
    .sort((a, b) => a.number! - b.number!);

  const roomName = (room: DungeonArea) =>
    room.number === undefined
      ? text("panel.corridor")
      : room.title
        ? text("panel.roomTitled", {
            number: String(room.number),
            title: room.title,
          })
        : text("panel.room", { number: String(room.number) });
  const status = (id: number) =>
    text(state.revealed.includes(id) ? "panel.revealed" : "panel.covered");

  /** The doors of the chosen area, each with a name of its own. */
  const doors = () => {
    if (!area) return [];
    const list = doorsOf(data, area.id).map((door) => ({
      door,
      name: text(`panel.door.${sideOf(area, door)}`),
    }));
    return list.map(({ door, name }, i) => {
      const twins = list.filter((other) => other.name === name);
      const numbered =
        twins.length > 1
          ? text("panel.doorNumbered", {
              door: name,
              number: String(
                list.slice(0, i + 1).filter((o) => o.name === name).length,
              ),
            })
          : name;
      const label =
        door.kind === "locked"
          ? text("panel.doorLocked", { door: numbered })
          : door.kind === "secret"
            ? text("panel.doorSecret", { door: numbered })
            : numbered;
      return { door, label };
    });
  };

  const traps = area
    ? data.traps.filter((trap) =>
        area.rects.some(
          ([x, y, w, h]) =>
            trap.x >= x && trap.y >= y && trap.x < x + w && trap.y < y + h,
        ),
      )
    : [];

  return (
    <section
      aria-labelledby="dungeon-panel-title"
      className="flex flex-col gap-3"
    >
      <h2 id="dungeon-panel-title" className="text-lg font-semibold">
        {data.name}
      </h2>
      <p className="text-sm text-muted-foreground">{text("panel.help")}</p>
      <p className="text-sm text-muted-foreground">{text("dungeon.legend")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange({ kind: "all", revealed: true })}
        >
          {text("panel.all")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (window.confirm(text("panel.noneConfirm")))
              onChange({ kind: "all", revealed: false });
          }}
        >
          {text("panel.none")}
        </Button>
      </div>

      <div
        data-testid="dungeon-area"
        className="flex flex-col gap-2 rounded-md border border-border p-3"
      >
        {area ? (
          <>
            <h3 className="font-semibold">{roomName(area)}</h3>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm">{status(area.id)}</p>
              <Button
                type="button"
                onClick={() =>
                  onChange({
                    kind: "area",
                    areaId: area.id,
                    revealed: !state.revealed.includes(area.id),
                  })
                }
              >
                {text(
                  state.revealed.includes(area.id)
                    ? "panel.cover"
                    : "panel.reveal",
                )}
              </Button>
            </div>
            {area.note && (
              <p className="whitespace-pre-line text-sm">{area.note}</p>
            )}
            {doors().length > 0 && (
              <>
                <h4 className="text-sm font-semibold">{text("panel.doors")}</h4>
                <ul className="flex flex-col gap-2">
                  {doors().map(({ door, label }) => {
                    const open = state.open.includes(door.id);
                    return (
                      <li
                        key={door.id}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <span>{label}</span>
                        <Button
                          type="button"
                          variant="outline"
                          aria-label={text(
                            open ? "panel.closeDoor" : "panel.openDoor",
                            { door: label },
                          )}
                          onClick={() =>
                            onChange({
                              kind: "door",
                              doorId: door.id,
                              open: !open,
                            })
                          }
                        >
                          {text(open ? "panel.close" : "panel.open")}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {traps.map((trap) => {
              const shown = state.traps.includes(trap.id);
              return (
                <Button
                  key={trap.id}
                  type="button"
                  variant="outline"
                  onClick={() =>
                    onChange({
                      kind: "trap",
                      trapId: trap.id,
                      revealed: !shown,
                    })
                  }
                >
                  {text(shown ? "panel.trapHide" : "panel.trapShow")}
                </Button>
              );
            })}
          </>
        ) : (
          <p className="text-sm">{text("panel.nothing")}</p>
        )}
      </div>

      <h3 className="text-sm font-semibold">{text("panel.rooms")}</h3>
      <ul className="flex flex-col gap-1">
        {rooms.map((room) => (
          <li key={room.id}>
            <button
              type="button"
              aria-pressed={selected === room.id}
              onClick={() => onSelect(room.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-2 text-left text-sm ${
                selected === room.id
                  ? "border-2 border-foreground font-semibold"
                  : "border-border"
              }`}
            >
              <span>{roomName(room)}</span>
              <span className="text-muted-foreground">{status(room.id)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
