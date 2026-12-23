import { badRequest, guard, json } from "@/lib/guard";
import { createSheath, listSheaths } from "@/lib/queries";
import { parseSheathBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listSheaths());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseSheathBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid sheath");
  try {
    return json(await createSheath(parsed.value), 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return badRequest("That cable / sheath ID already exists");
    }
    throw error;
  }
}
