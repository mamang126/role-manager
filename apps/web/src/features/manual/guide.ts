/** A paragraph of the guide cut into plain text and links to entries: `[text](type/id)`. */
export type GuidePart = { text: string; type?: string; id?: string };

export function parseGuideLinks(paragraph: string): GuidePart[] {
  const parts: GuidePart[] = [];
  let last = 0;
  for (const m of paragraph.matchAll(
    /\[([^\]]+)\]\(([a-z]+)\/([a-z0-9-]+)\)/g,
  )) {
    if (m.index > last) parts.push({ text: paragraph.slice(last, m.index) });
    parts.push({ text: m[1] ?? "", type: m[2], id: m[3] });
    last = m.index + m[0].length;
  }
  if (last < paragraph.length) parts.push({ text: paragraph.slice(last) });
  return parts;
}
