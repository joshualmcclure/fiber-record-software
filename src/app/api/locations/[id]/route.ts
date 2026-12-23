import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { deleteLocation, getLocation, updateLocation } from "@/lib/queries";
import { parseLocationBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid location id");
  const location = await getLocation(id);
  if (!location) return notFound("Location not found");
  return json(location);
}

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid location id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseLocationBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid location");
  const updated = await updateLocation(id, parsed.value);
  if (!updated) return notFound("Location not found");
  return json(updated);
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid location id");
  const result = await deleteLocation(id);
  if (result === "missing") return notFound("Location not found");
  if (result === "in_use") return badRequest("Location still has fiber records. Reassign or delete those first.");
  return json({ ok: true });
}
