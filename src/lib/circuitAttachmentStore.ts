import { sql } from "@/lib/db";
import type { AttachmentCategory, CircuitAttachment } from "@/lib/circuitAttachments";

function mapAttachment(row: CircuitAttachment): CircuitAttachment {
  return {
    ...row,
    id: Number(row.id),
    file_size: Number(row.file_size),
    category: row.category === "paperwork" ? "paperwork" : "otdr",
    notes: row.notes ?? "",
    created_at: String(row.created_at),
  };
}

export async function listCircuitAttachments(circuitKey: string): Promise<CircuitAttachment[]> {
  const key = circuitKey.trim();
  if (!key) return [];
  const rows = await sql<CircuitAttachment>(
    `select id, circuit_key, category, file_name, mime_type, file_size, notes, created_at
     from circuit_attachments
     where lower(circuit_key) = lower($1)
     order by created_at, id`,
    [key],
  );
  return rows.map(mapAttachment);
}

export async function listAttachmentCounts(): Promise<Record<string, number>> {
  const rows = await sql<{ circuit_key: string; n: string }>(
    "select circuit_key, count(*)::text as n from circuit_attachments group by circuit_key",
  );
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.circuit_key] = Number(row.n);
  return counts;
}

export async function getCircuitAttachment(id: number): Promise<(CircuitAttachment & { data: Buffer }) | null> {
  const rows = await sql<CircuitAttachment & { data: Buffer | Uint8Array }>(
    "select id, circuit_key, category, file_name, mime_type, file_size, notes, created_at, data from circuit_attachments where id = $1",
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return { ...mapAttachment(row), data: Buffer.from(row.data) };
}

export async function createCircuitAttachment(input: {
  circuit_key: string;
  category: AttachmentCategory;
  file_name: string;
  mime_type: string;
  file_size: number;
  notes: string;
  data: Buffer;
}): Promise<CircuitAttachment> {
  const rows = await sql<CircuitAttachment>(
    `insert into circuit_attachments (circuit_key, category, file_name, mime_type, file_size, notes, data)
     values ($1,$2,$3,$4,$5,$6,$7)
     returning id, circuit_key, category, file_name, mime_type, file_size, notes, created_at`,
    [input.circuit_key, input.category, input.file_name, input.mime_type, input.file_size, input.notes, input.data],
  );
  return mapAttachment(rows[0]);
}

export async function deleteCircuitAttachment(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from circuit_attachments where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

export async function renameCircuitAttachments(fromKey: string, toKey: string): Promise<void> {
  const from = fromKey.trim();
  const to = toKey.trim();
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return;
  await sql("update circuit_attachments set circuit_key = $2 where lower(circuit_key) = lower($1)", [from, to]);
}

export async function deleteCircuitAttachments(circuitKey: string): Promise<void> {
  const key = circuitKey.trim();
  if (!key) return;
  await sql("delete from circuit_attachments where lower(circuit_key) = lower($1)", [key]);
}
