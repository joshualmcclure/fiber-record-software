export function splitterOutputCount(size: string): number {
  const match = size.trim().match(/^(\d+)\s*x\s*(\d+)$/i);
  if (!match) return 0;
  const outputs = Number(match[2]);
  return Number.isInteger(outputs) && outputs > 0 && outputs <= 128 ? outputs : 0;
}

export function parsePortLabels(value: unknown): string[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => (typeof item === "string" ? item : item == null ? "" : String(item)));
}

export function normalizePortLabels(labels: unknown, size: string): string[] {
  const count = splitterOutputCount(size);
  const source = parsePortLabels(labels);
  return Array.from({ length: count }, (_, index) => (source[index] ?? "").trim().slice(0, 80));
}

export function splitterFeederLabel(splitter: {
  feed_from_location_name?: string | null;
  feed_from_custom?: string | null;
  calix_shelf?: string | null;
  calix_card?: string | null;
  calix_port?: string | null;
}): string {
  const from = splitter.feed_from_location_name || splitter.feed_from_custom || "";
  const calix = [
    splitter.calix_shelf ? `Shelf ${splitter.calix_shelf}` : "",
    splitter.calix_card ? `Card ${splitter.calix_card}` : "",
    splitter.calix_port ? `Port ${splitter.calix_port}` : "",
  ].filter(Boolean);
  const parts = [
    from ? `Feeds from: ${from}` : "",
    calix.length ? `Calix ${calix.join(" / ")}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

export function formatPortLabels(labels: string[]): string {
  return labels
    .map((label, index) => (label ? `${index + 1}: ${label}` : ""))
    .filter(Boolean)
    .join("; ");
}
