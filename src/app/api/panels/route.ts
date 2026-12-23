import { badRequest, guard, json } from "@/lib/guard";
import { listPanels, maxAssignedPort, upsertPanel } from "@/lib/queries";
import { parsePanelBody, readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listPanels());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parsePanelBody(body);
  if ("error" in parsed) return badRequest(parsed.error ?? "Invalid panel");
  const used = await maxAssignedPort(parsed.value.location_id, parsed.value.rack, parsed.value.panel);
  if (used > parsed.value.port_count) {
    return badRequest(`Panel size cannot be smaller than assigned port ${used}`);
  }
  try {
    return json(await upsertPanel(parsed.value), 201);
  } catch {
    return badRequest("Could not save the patch panel. Check that the location still exists.");
  }
}
