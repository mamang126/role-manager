import { useTranslation } from "react-i18next";
import type { BoardConnectionStatus } from "./connection";

/**
 * Connection state in words: it never depends on colour alone (NF-6). A display says nothing
 * while all is well; the game master's bar says it in small print and stands out when not.
 */
export function ConnectionStatus({
  status,
  variant,
}: {
  status: BoardConnectionStatus;
  variant: "display" | "bar";
}) {
  const { t } = useTranslation();
  const text = t(`board.status.${status}`);
  const well = status === "connected";
  const className =
    variant === "display"
      ? well
        ? "sr-only"
        : "rounded-md border border-border bg-background px-2 py-1 text-sm font-medium"
      : well
        ? "text-xs text-muted-foreground"
        : "rounded-lg border-2 border-danger bg-card px-2 py-1 text-sm font-semibold";
  return (
    <p role="status" aria-label={t("board.status.label")} className={className}>
      <span aria-hidden="true">{well ? "● " : "○ "}</span>
      {text}
    </p>
  );
}
