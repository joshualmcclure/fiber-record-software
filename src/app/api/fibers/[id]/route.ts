import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { applyPanelTieToFiber, deleteFiber, fiberExceedsSheath, getFiber, updateFiber } from "@/lib/queries";
import { parseFiberBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid fiber id");
  const fiber = await getFiber(id);
  if (!fiber) return notFound("Fiber record not found");
  return json(fiber);
}

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid fiber id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseFiberBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid fiber record");
  const tied = await applyPanelTieToFiber(parsed.value, id);
  if ("error" in tied) return badRequest(tied.error);
  const sizeError = await fiberExceedsSheath(tied.sheath_id, tied.sheath_fiber_number);
  if (sizeError) return badRequest(sizeError);
  try {
    const updated = await updateFiber(id, tied);
    if (!updated) return notFound("Fiber record not found");
    return json(updated);
  } catch {
    return badRequest("Could not update the fiber record. Check that the location and sheath still exist.");
  }
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid fiber id");
  const deleted = await deleteFiber(id);
  if (!deleted) return notFound("Fiber record not found");
  return json({ ok: true });
}
