import { Button } from "@role-manager/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useDisplayText } from "../../i18n/displays";
import { Field, FormError, inputClass } from "../../components/Field";
import { errorText } from "../../lib/errors";
import { roomsQuery } from "../rooms/api";
import { confirmPairing, lookUpCode, type FoundPairing } from "./api";
import { summarizeUserAgent } from "./userAgent";

/** Only the digits: a code pasted with spaces or dashes still works. */
const digitsOf = (text: string) => text.replace(/\D/g, "").slice(0, 6);

/**
 * The game master pairs a screen: the code it shows, the device that asked (to be sure it
 * is the one in front of them), the room, and a name. `initialCode` comes from the QR.
 */
export function PairPage({
  initialCode,
}: {
  initialCode?: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const d = useDisplayText();
  const rooms = useQuery(roomsQuery);
  const masterRooms = (rooms.data ?? []).filter(
    (r) => r.role === "gm" && !r.archived,
  );
  const [code, setCode] = useState(digitsOf(initialCode ?? ""));
  const [found, setFound] = useState<FoundPairing>();
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [doneRoom, setDoneRoom] = useState<{ id: string; name: string }>();
  const autoLooked = useRef(false);

  async function look(value: string) {
    setError(undefined);
    setBusy(true);
    const result = await lookUpCode(value);
    setBusy(false);
    if (!result.ok || !result.data) {
      setFound(undefined);
      setError(
        errorText(t, result, {
          invalid_code: d("pair.invalid"),
          forbidden: d("pair.noRoom"),
        }),
      );
      return;
    }
    setFound(result.data);
    const device = summarizeUserAgent(result.data.userAgent);
    setName(
      device.browser
        ? d("pair.deviceValue", {
            browser: device.browser,
            os: device.os ?? d("pair.deviceUnknown"),
          })
        : d("pair.deviceUnknown"),
    );
  }

  // The QR brings the code: look it up once, without waiting for a click.
  useEffect(() => {
    if (autoLooked.current || code.length !== 6) return;
    autoLooked.current = true;
    void look(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // With only one room there is nothing to choose.
  useEffect(() => {
    if (!roomId && masterRooms.length === 1) setRoomId(masterRooms[0]!.id);
  }, [roomId, masterRooms]);

  function onCheck(e: FormEvent) {
    e.preventDefault();
    if (code.length === 6) void look(code);
  }

  async function onConfirm(e: FormEvent) {
    e.preventDefault();
    if (!found || !roomId) return;
    setError(undefined);
    setBusy(true);
    const result = await confirmPairing({
      pairingId: found.pairingId,
      code,
      roomId,
      label: name.trim(),
    });
    setBusy(false);
    if (result.ok) {
      setDoneRoom({
        id: roomId,
        name: masterRooms.find((r) => r.id === roomId)?.name ?? "",
      });
      return;
    }
    if (result.error === "invalid_code") setFound(undefined);
    setError(
      errorText(t, result, {
        invalid_code: d("pair.invalid"),
        room_archived: d("pair.archived"),
        forbidden: d("pair.notMaster"),
      }),
    );
  }

  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const device = found ? summarizeUserAgent(found.userAgent) : undefined;

  if (doneRoom) {
    return (
      <main
        id="main"
        className="mx-auto flex max-w-xl flex-col gap-4 p-4 sm:p-6"
      >
        <h1 className="text-2xl font-bold">{d("pair.title")}</h1>
        <p role="status">{d("pair.done", { room: doneRoom.name })}</p>
        <Button asChild>
          <Link to="/rooms/$roomId" params={{ roomId: doneRoom.id }}>
            {d("pair.toRoom")}
          </Link>
        </Button>
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto flex max-w-xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-2xl font-bold">{d("pair.title")}</h1>
      <p>{d("pair.intro")}</p>
      {!rooms.isPending && masterRooms.length === 0 && (
        <p role="alert">{d("pair.noRoom")}</p>
      )}

      <form onSubmit={onCheck} className="flex flex-col gap-3">
        <Field
          label={d("pair.codeLabel")}
          hint={d("pair.codeHint")}
          value={code}
          onChange={(e) => {
            setCode(digitsOf(e.target.value));
            setFound(undefined);
          }}
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{6}"
          maxLength={9}
          className="font-mono text-2xl tracking-widest"
          required
        />
        {!found && (
          <Button type="submit" disabled={busy || code.length !== 6}>
            {d("pair.check")}
          </Button>
        )}
      </form>

      {found && device && (
        <form onSubmit={onConfirm} className="flex flex-col gap-3">
          <dl className="flex flex-col gap-1 rounded-md border border-border p-3">
            <dt className="text-sm font-medium">{d("pair.device")}</dt>
            <dd className="text-lg font-semibold">
              {device.browser
                ? d("pair.deviceValue", {
                    browser: device.browser,
                    os: device.os ?? d("pair.deviceUnknown"),
                  })
                : d("pair.deviceUnknown")}
            </dd>
            <dd className="text-sm text-muted-foreground">
              {d("pair.requestedAt", {
                time: time.format(found.requestedAt),
              })}
            </dd>
          </dl>
          <p className="text-sm">{d("pair.sureThisIsIt")}</p>
          <div className="flex flex-col gap-1">
            <label htmlFor="pair-room" className="text-sm font-medium">
              {d("pair.room")}
            </label>
            <select
              id="pair-room"
              className={inputClass}
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              required
            >
              <option value="" disabled>
                —
              </option>
              {masterRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <Field
            label={d("pair.nameLabel")}
            hint={d("pair.nameHint")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
          />
          <Button type="submit" disabled={busy || !roomId || !name.trim()}>
            {d("pair.confirm")}
          </Button>
        </form>
      )}
      <FormError message={error} />
    </main>
  );
}
