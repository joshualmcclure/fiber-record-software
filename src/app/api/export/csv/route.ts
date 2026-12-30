import { guard } from "@/lib/guard";
import { toCsv } from "@/lib/csv";
import { listFibers } from "@/lib/queries";
import { fiberColorLabel } from "@/lib/tia598";
import { formatServices } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const fibers = await listFibers();
  const csv = toCsv(
    [
      "id",
      "circuit_id",
      "customer_id",
      "fiber_type",
      "connector_type",
      "status",
      "origin_location",
      "origin_rack",
      "origin_panel",
      "origin_patch",
      "sheath_id",
      "sheath_fiber_number",
      "fiber_color",
      "term_location",
      "term_rack",
      "term_panel",
      "term_patch",
      "term_sheath_fiber_number",
      "path_hops",
      "path_label",
      "circuit_type",
      "circuit_speed",
      "services",
      "notes",
    ],
    fibers.map((fiber) => [
      fiber.id,
      fiber.circuit_id,
      fiber.customer_id,
      fiber.fiber_type,
      fiber.connector_type,
      fiber.status,
      fiber.origin_location_name,
      fiber.origin_rack,
      fiber.origin_panel,
      fiber.origin_patch,
      fiber.cable_id ?? "",
      fiber.sheath_fiber_number ?? "",
      fiberColorLabel(fiber.sheath_fiber_number),
      fiber.term_location_name ?? "",
      fiber.term_rack ?? "",
      fiber.term_panel ?? "",
      fiber.term_patch ?? "",
      fiber.term_sheath_fiber_number ?? "",
      JSON.stringify(fiber.path_hops ?? []),
      fiber.path_label || fiber.circuit_id,
      fiber.circuit_type ?? "",
      fiber.circuit_speed ?? "",
      formatServices(fiber.services),
      fiber.notes,
    ]),
  );
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="fiber-records.csv"',
      "cache-control": "private, no-store",
    },
  });
}
