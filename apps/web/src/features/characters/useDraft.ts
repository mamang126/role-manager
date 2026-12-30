import type { CharacterData } from "@role-manager/system-dnd5e";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiResult } from "../../lib/api";
import { queryClient } from "../../lib/queryClient";
import type { FullCharacter } from "./api";

export type SaveStatus = "saved" | "saving" | "error";

/**
 * The draft being edited, saved on its own. Changes show at once; requests go one after
 * another, each with the revision the previous one returned, so none overwrites another.
 */
export function useDraft(initial: FullCharacter) {
  const { id } = initial;
  const [data, setData] = useState(initial.data);
  const [revision, setRevision] = useState(initial.revision);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [reloaded, setReloaded] = useState(false);
  const latest = useRef(initial.data);
  const current = useRef(initial.revision);
  const chain = useRef(Promise.resolve(true));
  const pending = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const adopt = useCallback((character: FullCharacter) => {
    latest.current = character.data;
    setData(character.data);
  }, []);

  const enqueue = useCallback(
    (request: () => Promise<ApiResult<unknown>>) => {
      pending.current++;
      setStatus("saving");
      chain.current = chain.current.then(async () => {
        const result = await request();
        pending.current--;
        const saved = result.data as FullCharacter | undefined;
        if (result.ok && saved) {
          current.current = saved.revision;
          setRevision(saved.revision);
          queryClient.setQueryData(["character", id], result);
          // Anything typed meanwhile is newer than the answer.
          if (pending.current === 0 && timer.current === undefined) {
            adopt(saved);
            setStatus("saved");
          }
          return true;
        }
        if (result.status === 409) {
          const fresh = await api<FullCharacter>(
            "GET",
            `/api/characters/${id}`,
          );
          if (fresh.data) {
            current.current = fresh.data.revision;
            setRevision(fresh.data.revision);
            queryClient.setQueryData(["character", id], fresh);
            adopt(fresh.data);
            setReloaded(true);
            setStatus("saved");
            return false;
          }
        }
        setStatus("error");
        return false;
      });
      return chain.current;
    },
    [id, adopt],
  );

  const save = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    return enqueue(() => {
      const { name, portrait, notes, step, choices } = latest.current;
      return api("PUT", `/api/characters/${id}`, {
        revision: current.current,
        name,
        portrait,
        notes,
        ...(step ? { step } : {}),
        choices,
      });
    });
  }, [id, enqueue]);

  /** Applies a change. Typing waits a moment before being sent; choices go at once. */
  const update = useCallback(
    (change: (data: CharacterData) => CharacterData, typing = false) => {
      latest.current = change(latest.current);
      setData(latest.current);
      setReloaded(false);
      if (!typing) {
        void save();
        return;
      }
      setStatus("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), 600);
    },
    [save],
  );

  /** A server action on the draft (roll, recommend, finish), after what is pending. */
  const action = useCallback(
    (name: "roll-abilities" | "recommend" | "finish") => {
      if (timer.current !== undefined) void save();
      return enqueue(() =>
        api("POST", `/api/characters/${id}/${name}`, {
          revision: current.current,
        }),
      );
    },
    [id, enqueue, save],
  );

  // Leaving the page sends what was still waiting.
  useEffect(
    () => () => {
      if (timer.current !== undefined) void save();
    },
    [save],
  );

  return { data, revision, status, reloaded, update, action, retry: save };
}
