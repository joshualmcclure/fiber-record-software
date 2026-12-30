import { asText, badRequest, guard, json } from "@/lib/guard";
import { createPanelTie, joinTiedPathLabels, listPanelTies, panelTieLabelConflict, validatePanelTie } from "@/lib/queries";
import { parsePanelTieBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listPanelTies());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parsePanelTieBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid panel tie");
  const problem = await validatePanelTie(parsed.value);
  if (problem) return badRequest(problem);
  const keepLabel = asText(body.keep_label, 80) || undefined;
  const labels = await panelTieLabelConflict(parsed.value);
  if (labels && !keepLabel) return json({ conflict: true, labels });
  try {
    const created = await createPanelTie(parsed.value);
    await joinTiedPathLabels(parsed.value, keepLabel);
    return json(created, 201);
  } catch {
    return badRequest("Could not save the panel tie. Check that the sheath and panels still exist.");
  }
}
