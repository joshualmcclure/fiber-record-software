import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { deletePole, getPole, updatePole } from "@/lib/queries";
import { parsePoleBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid pole id");
  const pole = await getPole(id);
  if (!pole) return notFound("Pole not found");
  return json(pole);
}

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid pole id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parsePoleBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid pole");
  try {
    const updated = await updatePole(id, parsed.value);
    if (!updated) return notFound("Pole not found");
    return json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return badRequest("That pole number already exists");
    }
    throw error;
  }
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid pole id");
  const deleted = await deletePole(id);
  if (!deleted) return notFound("Pole not found");
  return json({ ok: true });
}
