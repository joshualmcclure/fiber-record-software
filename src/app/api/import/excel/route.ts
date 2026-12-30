import { badRequest, guard, json } from "@/lib/guard";
import { importSpreadsheet } from "@/lib/excelImport";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2_000_000;

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES + 50_000) return badRequest("Spreadsheet is too large");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return badRequest("Choose an Excel .xlsx file");
  if (file.size > MAX_BYTES) return badRequest("Spreadsheet is too large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const result = await importSpreadsheet(file.name || "upload.xlsx", bytes);
    return json(result);
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Could not read that spreadsheet");
  }
}
