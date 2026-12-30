import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { getPanel, savePanelPortFibers } from "@/lib/queries";
import { readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel id");
  const panel = await getPanel(id);
  if (!panel) return notFound("Patch panel not found");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const sheathId = body.sheath_id == null || body.sheath_id === "" ? null : asInt(body.sheath_id);
  if (body.sheath_id != null && body.sheath_id !== "" && sheathId == null) return badRequest("Sheath is invalid");
  if (!Array.isArray(body.ports)) return badRequest("Port fiber list is required");

  const ports: { port: number; sheath_fiber_number: number | null }[] = [];
  for (const item of body.ports) {
    if (!item || typeof item !== "object") return badRequest("Port fiber entry is invalid");
    const row = item as Record<string, unknown>;
    const port = asInt(row.port);
    const fiberNumber = row.sheath_fiber_number == null || row.sheath_fiber_number === "" ? null : asInt(row.sheath_fiber_number);
    if (port == null) return badRequest("Port is invalid");
    if (row.sheath_fiber_number != null && row.sheath_fiber_number !== "" && fiberNumber == null) {
      return badRequest("Sheath fiber number is invalid");
    }
    ports.push({ port, sheath_fiber_number: fiberNumber });
  }

  try {
    return json(await savePanelPortFibers(id, sheathId, ports));
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Could not save sheath fiber numbers");
  }
}
