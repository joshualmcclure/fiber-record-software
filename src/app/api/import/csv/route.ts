import { badRequest, guard, json } from "@/lib/guard";
import { parseCsv } from "@/lib/csv";
import { applyPanelTieToFiber, createFiber, fiberExceedsSheath, findLocationByName, findSheathByCableId } from "@/lib/queries";
import { parseFiberBody } from "@/lib/validate";

export const dynamic = "force-dynamic";

const MAX_ROWS = 500;

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 1_000_000) return badRequest("CSV file is too large");
  const text = await request.text();
  if (text.length > 1_000_000) return badRequest("CSV file is too large");
  const rows = parseCsv(text);
  if (rows.length < 2) return badRequest("CSV needs a header row and at least one record");
  if (rows.length - 1 > MAX_ROWS) return badRequest(`CSV import is limited to ${MAX_ROWS} records`);

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const index = (name: string) => headers.indexOf(name);
  const required = ["origin_location", "origin_rack", "origin_panel", "origin_patch"];
  for (const name of required) {
    if (index(name) < 0) return badRequest(`CSV is missing column ${name}`);
  }

  const created: number[] = [];
  const errors: string[] = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const cell = (name: string) => {
      const at = index(name);
      return at < 0 ? "" : (row[at] ?? "").trim();
    };
    const origin = await findLocationByName(cell("origin_location"));
    if (!origin) {
      errors.push(`Row ${i + 1}: origin location "${cell("origin_location")}" was not found`);
      continue;
    }
    const termName = cell("term_location");
    const term = termName ? await findLocationByName(termName) : null;
    if (termName && !term) {
      errors.push(`Row ${i + 1}: termination location "${termName}" was not found`);
      continue;
    }
    const cable = cell("sheath_id") || cell("cable_id");
    const sheath = cable ? await findSheathByCableId(cable) : null;
    if (cable && !sheath) {
      errors.push(`Row ${i + 1}: sheath "${cable}" was not found`);
      continue;
    }
    const parsed = parseFiberBody({
      circuit_id: cell("circuit_id"),
      customer_id: cell("customer_id"),
      fiber_type: cell("fiber_type") || "SMF OS2",
      connector_type: cell("connector_type") || "LC/UPC",
      status: cell("status") || "Spare",
      notes: cell("notes"),
      origin_location_id: origin.id,
      origin_rack: cell("origin_rack"),
      origin_panel: cell("origin_panel"),
      origin_patch: cell("origin_patch"),
      sheath_id: sheath?.id ?? null,
      sheath_fiber_number: cell("sheath_fiber_number"),
      term_location_id: term?.id ?? null,
      term_rack: cell("term_rack"),
      term_panel: cell("term_panel"),
      term_patch: cell("term_patch"),
      term_sheath_fiber_number: cell("term_sheath_fiber_number"),
    });
    if ("error" in parsed) {
      errors.push(`Row ${i + 1}: ${parsed.error}`);
      continue;
    }
    const tied = await applyPanelTieToFiber(parsed.value);
    if ("error" in tied) {
      errors.push(`Row ${i + 1}: ${tied.error}`);
      continue;
    }
    const sizeError = await fiberExceedsSheath(tied.sheath_id, tied.sheath_fiber_number);
    if (sizeError) {
      errors.push(`Row ${i + 1}: ${sizeError}`);
      continue;
    }
    try {
      const fiber = await createFiber(tied);
      created.push(fiber.id);
    } catch {
      errors.push(`Row ${i + 1}: could not save the record`);
    }
  }

  return json({ created: created.length, errors });
}
