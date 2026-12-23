import { badRequest, guard, json } from "@/lib/guard";
import { createPole, listPoles } from "@/lib/queries";
import { parsePoleBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listPoles());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parsePoleBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid pole");
  try {
    return json(await createPole(parsed.value), 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return badRequest("That pole number already exists");
    }
    throw error;
  }
}
