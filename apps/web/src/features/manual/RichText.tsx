import { Link } from "@tanstack/react-router";
import { parseBlocks } from "./blocks";
import { TermText } from "./TermPanel";

/**
 * Lays out the plain text of an entry. Everything is rendered as React text, never as HTML,
 * so nothing in the content can inject markup. Tables scroll inside their own box on a phone.
 */
export function RichText({
  text,
  refs = [],
}: {
  text: string;
  /** Entries the text names; their quoted names become tappable terms. */
  refs?: readonly string[];
}) {
  const term = (value: string) => (
    <TermText text={value} refs={refs} context={text} />
  );
  return (
    <div className="flex flex-col gap-3">
      {parseBlocks(text).map((block, i) => {
        switch (block.kind) {
          case "heading":
            return (
              <h3 key={i} className="mt-2 text-lg font-semibold">
                {block.text}
              </h3>
            );
          case "list":
            return (
              <ul key={i} className="list-disc space-y-1 pl-6">
                {block.items.map((item, j) => (
                  <li key={j}>{term(item)}</li>
                ))}
              </ul>
            );
          case "table":
            return (
              <div
                key={i}
                role="region"
                tabIndex={0}
                aria-label={block.caption}
                className="overflow-x-auto rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <table className="w-full min-w-max border-collapse text-left text-sm">
                  {block.caption && (
                    <caption className="p-2 text-left font-semibold">
                      {block.caption}
                    </caption>
                  )}
                  <thead className="bg-secondary">
                    <tr>
                      {block.header.map((cell, j) => (
                        <th
                          key={j}
                          scope="col"
                          className="px-3 py-2 font-semibold"
                        >
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r} className="border-t border-border">
                        {row.map((cell, c) => (
                          <td key={c} className="px-3 py-2 align-top">
                            {term(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return <p key={i}>{term(block.text)}</p>;
        }
      })}
    </div>
  );
}

/** A link to an entry of the manual. */
export function EntryLink({
  type,
  id,
  children,
}: {
  type: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      to="/manual/$type/$id"
      params={{ type, id }}
      className="underline underline-offset-2 hover:text-primary"
    >
      {children}
    </Link>
  );
}
