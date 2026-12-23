import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { deleteSplitter, fiberExceedsSheath, getSplitter, updateSplitter } from "@/lib/queries";
import { parseSplitterBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid PON splitter id");
  const splitter = await getSplitter(id);
  if (!splitter) return notFound("PON splitter not found");
  return json(splitter);
}

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid PON splitter id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseSplitterBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid PON splitter");
  const sizeError = await fiberExceedsSheath(parsed.value.feeder_sheath_id, parsed.value.feeder_fiber_number);
  if (sizeError) return badRequest(sizeError);
  try {
    const updated = await updateSplitter(id, parsed.value);
    if (!updated) return notFound("PON splitter not found");
    return json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return badRequest("That PON splitter ID already exists");
    }
    return badRequest("Could not update the PON splitter");
  }
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid PON splitter id");
  const deleted = await deleteSplitter(id);
  if (!deleted) return notFound("PON splitter not found");
  return json({ ok: true });
}
