import { badRequest, guard, json } from "@/lib/guard";
import { createSplitter, fiberExceedsSheath, listSplitters } from "@/lib/queries";
import { parseSplitterBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listSplitters());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseSplitterBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid PON splitter");
  const sizeError = await fiberExceedsSheath(parsed.value.feeder_sheath_id, parsed.value.feeder_fiber_number);
  if (sizeError) return badRequest(sizeError);
  try {
    return json(await createSplitter(parsed.value), 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return badRequest("That PON splitter ID already exists");
    }
    return badRequest("Could not save the PON splitter. Check that the host location still exists.");
  }
}
