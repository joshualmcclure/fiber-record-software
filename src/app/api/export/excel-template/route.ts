import { guard } from "@/lib/guard";
import { excelTemplateSheets } from "@/lib/excelImport";
import { writeXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const bytes = writeXlsx(excelTemplateSheets());
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="fiber-record-template.xlsx"',
      "cache-control": "private, no-store",
    },
  });
}
