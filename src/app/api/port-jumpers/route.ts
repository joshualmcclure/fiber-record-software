import { badRequest, guard, json } from "@/lib/guard";
import { jumperLabelConflict, listPortJumpers, savePortJumper, validateJumper, type JumperInput } from "@/lib/queries";
import { asInt, asNumber, asText } from "@/lib/guard";
import { readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export function parseJumperBody(body: Record<string, unknown>): { error: string } | { value: JumperInput } {
  const a_panel_id = asInt(body.a_panel_id);
  const b_panel_id = asInt(body.b_panel_id);
  const a_port = asInt(body.a_port);
  const b_port = asInt(body.b_port);
  if (a_panel_id == null || b_panel_id == null || a_port == null || b_port == null) {
    return { error: "Both jumper ports are required" };
  }
  const length = body.length_feet == null || body.length_feet === "" ? null : asNumber(body.length_feet);
  if (length != null && (length < 0 || length > 100000)) return { error: "Jumper length is invalid" };
  return {
    value: {
      a_panel_id,
      b_panel_id,
      a_port,
      b_port,
      connector_type: asText(body.connector_type, 80),
      length_feet: length,
      notes: asText(body.notes, 2000),
      keep_label: asText(body.keep_label, 80) || undefined,
      replace: body.replace === true,
    },
  };
}

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  return json(await listPortJumpers());
}

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseJumperBody(body);
  if ("error" in parsed) return badRequest(parsed.error);
  const problem = await validateJumper(parsed.value);
  if (problem) return badRequest(problem);
  const conflict = await jumperLabelConflict(parsed.value);
  if (conflict) return json({ conflict: true, labels: conflict.labels });
  try {
    return json(await savePortJumper(parsed.value), 201);
  } catch {
    return badRequest("Could not save the jumper");
  }
}
