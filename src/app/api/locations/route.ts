import { badRequest, guard, json } from "@/lib/guard";
import { createLocation, listLocations } from "@/lib/queries";
import { parseLocationBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listLocations());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseLocationBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid location");
  return json(await createLocation(parsed.value), 201);
}
