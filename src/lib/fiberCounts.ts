export function parseFiberCountList(value: unknown): number[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item >= 1 && item <= 864);
}

export function normalizeFiberCounts(counts: unknown, fallback: number): number[] {
  const parsed = parseFiberCountList(counts);
  if (parsed.length > 0) return parsed;
  if (Number.isInteger(fallback) && fallback >= 1) return [fallback];
  return [24];
}

export function totalFiberCount(counts: number[]): number {
  return counts.reduce((sum, count) => sum + count, 0);
}

export function formatFiberCounts(counts: number[], total = totalFiberCount(counts)): string {
  if (counts.length <= 1) return `${total}F`;
  return `${counts.map((count) => `${count}F`).join(" + ")} (${total}F total)`;
}
