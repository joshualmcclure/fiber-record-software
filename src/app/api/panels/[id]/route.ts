import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { deletePanel, getPanel, maxAssignedPort, updatePanel } from "@/lib/queries";
import { parsePanelBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parsePanelBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid panel");
  const used = await maxAssignedPort(parsed.value.location_id, parsed.value.rack, parsed.value.panel);
  if (used > parsed.value.port_count) {
    return badRequest(`Panel size cannot be smaller than assigned port ${used}`);
  }
  const updated = await updatePanel(id, parsed.value);
  if (!updated) return notFound("Patch panel not found");
  return json(updated);
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel id");
  const existing = await getPanel(id);
  if (!existing) return notFound("Patch panel not found");
  await deletePanel(id);
  return json({ ok: true });
}
