import { badRequest, guard, json } from "@/lib/guard";
import { saveBuiltCircuit, type CircuitBuildInput } from "@/lib/circuitBuild";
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
