import { badRequest, guard } from "@/lib/guard";
import { buildCircuitExport, circuitExportCsv, circuitExportSheet, circuitQuery } from "@/lib/circuitExport";
import { listFibers, listLocations, listPanelPortFibers, listPanels, listPanelTies, listPortJumpers, listSheaths } from "@/lib/queries";
import { writeXlsx } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const format = url.searchParams.get("format") || "csv";
  const [locations, panels, fibers, ties, jumpers, sheaths, maps] = await Promise.all([
    listLocations(),
    listPanels(),
    listFibers(),
    listPanelTies(),
    listPortJumpers(),
    listSheaths(),
    listPanelPortFibers(),
  ]);
  const report = buildCircuitExport(
    { locations, panels, fibers, ties, jumpers, sheaths, maps },
    circuitQuery(url.searchParams),
  );
  if (!report) return badRequest("No circuit matched that path label or fiber record");
  const safe = (report.label || "circuit").replace(/[^a-zA-Z0-9_-]+/g, "-");
  if (format === "xlsx") {
    const bytes = writeXlsx([{ name: "Circuit", rows: circuitExportSheet(report) }]);
    return new Response(Buffer.from(bytes), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${safe}.xlsx"`,
        "cache-control": "private, no-store",
      },
    });
  }
  return new Response(circuitExportCsv(report), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${safe}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
