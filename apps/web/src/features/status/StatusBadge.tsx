import { cn } from "@role-manager/ui";

export type Tone = "ok" | "error" | "pending";

const toneClass: Record<Tone, string> = {
  ok: "bg-success",
  error: "bg-danger",
  pending: "bg-muted-foreground",
};

export function StatusBadge({
  label,
  text,
  tone,
  testId,
}: {
  label: string;
  text: string;
  tone: Tone;
  testId: string;
}) {
  return (
    <li
      data-testid={testId}
      data-tone={tone}
      className="flex items-center justify-between gap-4 rounded-md border border-border px-4 py-3"
    >
      <span className="font-medium">{label}</span>
      <span className="flex items-center gap-2 text-sm">
        <span
          aria-hidden="true"
          className={cn("size-3 rounded-full", toneClass[tone])}
        />
        {text}
      </span>
    </li>
  );
}
