import { asInt, asText, badRequest, guard, json, notFound } from "@/lib/guard";
import { deletePanelTie, getPanelTie, joinTiedPathLabels, panelTieLabelConflict, updatePanelTie, validatePanelTie } from "@/lib/queries";
import { parsePanelTieBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel tie id");
  const tie = await getPanelTie(id);
  if (!tie) return notFound("Panel tie not found");
  return json(tie);
}

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel tie id");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parsePanelTieBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid panel tie");
  const problem = await validatePanelTie(parsed.value, id);
  if (problem) return badRequest(problem);
  const keepLabel = asText(body.keep_label, 80) || undefined;
  const labels = await panelTieLabelConflict(parsed.value);
  if (labels && !keepLabel) return json({ conflict: true, labels });
  try {
    const updated = await updatePanelTie(id, parsed.value);
    if (!updated) return notFound("Panel tie not found");
    await joinTiedPathLabels(parsed.value, keepLabel);
    return json(updated);
  } catch {
    return badRequest("Could not update the panel tie");
  }
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel tie id");
  const deleted = await deletePanelTie(id);
  if (!deleted) return notFound("Panel tie not found");
  return json({ ok: true });
}
