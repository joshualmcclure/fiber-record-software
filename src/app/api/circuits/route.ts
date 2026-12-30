import { badRequest, guard, json, notFound } from "@/lib/guard";
import { saveBuiltCircuit, type CircuitBuildInput } from "@/lib/circuitBuild";
import { deleteCircuitByLabel } from "@/lib/queries";
import { readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  try {
    const saved = await saveBuiltCircuit(body as CircuitBuildInput);
    return json(saved, 201);
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Could not save the circuit");
  }
}

export async function DELETE(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const label = new URL(request.url).searchParams.get("label")?.trim() ?? "";
  if (!label) return badRequest("Path label is required");
  const deleted = await deleteCircuitByLabel(label);
  if (deleted.fibers === 0 && deleted.jumpers === 0) return notFound("Circuit not found");
  return json(deleted);
}
