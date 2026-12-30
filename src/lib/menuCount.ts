/** Nouveautés d'une page repliée : les siennes, plus celles de ses sous-pages. */
export function menuCount(item: { id: string; children?: { id: string }[] }, badges: Record<string, number>): number {
  return (item.children ?? []).reduce((n, c) => n + (c.id === item.id ? 0 : badges[c.id] ?? 0), badges[item.id] ?? 0);
}
