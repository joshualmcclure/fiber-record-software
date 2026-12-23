import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { deleteSheath, getSheath, maxAssignedFiber, updateSheath } from "@/lib/queries";
import { parseSheathBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid sheath id");
  const sheath = await getSheath(id);
  if (!sheath) return notFound("Sheath not found");
  return json(sheath);
}

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid sheath id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseSheathBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid sheath");
  const used = await maxAssignedFiber(id);
  if (used > parsed.value.fiber_count) {
    return badRequest(`Cable size cannot be smaller than assigned fiber ${used}`);
  }
  try {
    const updated = await updateSheath(id, parsed.value);
    if (!updated) return notFound("Sheath not found");
    return json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return badRequest("That cable / sheath ID already exists");
    }
    throw error;
  }
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid sheath id");
  const deleted = await deleteSheath(id);
  if (!deleted) return notFound("Sheath not found");
  return json({ ok: true });
}
