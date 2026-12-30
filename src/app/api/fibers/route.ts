import { badRequest, guard, json } from "@/lib/guard";
import { applyPanelTieToFiber, createFiber, fiberExceedsSheath, listFibers } from "@/lib/queries";
import { parseFiberBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listFibers());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseFiberBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid fiber record");
  const tied = await applyPanelTieToFiber(parsed.value);
  if ("error" in tied) return badRequest(tied.error);
  const sizeError = await fiberExceedsSheath(tied.sheath_id, tied.sheath_fiber_number);
  if (sizeError) return badRequest(sizeError);
  try {
    return json(await createFiber(tied), 201);
  } catch {
    return badRequest("Could not save the fiber record. Check that the location and sheath still exist.");
  }
}
