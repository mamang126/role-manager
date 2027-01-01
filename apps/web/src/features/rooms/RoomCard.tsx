import { Check, type LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useRoomText } from "../../i18n/room";

/**
 * A block of the room page: a titled region in a card. With `status` it is a step of the
 * preparation; its state is a tick or a number and also a word for screen readers.
 */
export function RoomCard({
  id,
  title,
  description,
  icon: Icon,
  step,
  status,
  children,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  step?: number;
  status?: "done" | "todo";
  children?: ReactNode;
}) {
  const r = useRoomText();
  const titleId = useId();
  const marker =
    status === "done" ? (
      <Check aria-hidden="true" className="size-5" />
    ) : status === "todo" && step ? (
      <span aria-hidden="true" className="font-bold">
        {step}
      </span>
    ) : Icon ? (
      <Icon aria-hidden="true" className="size-5" />
    ) : null;

  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className="flex scroll-mt-4 flex-col gap-4 rounded-xl bg-card p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        {marker && (
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
              status === "done"
                ? "bg-success text-background"
                : "bg-secondary text-secondary-foreground"
            }`}
          >
            {marker}
          </span>
        )}
        <div className="flex min-w-0 flex-col">
          <h2 id={titleId} tabIndex={-1} className="text-lg font-semibold">
            {title}
            {status && (
              <span className="sr-only">
                {" "}
                ({status === "done" ? r("stepDone") : r("stepTodo")})
              </span>
            )}
          </h2>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}
