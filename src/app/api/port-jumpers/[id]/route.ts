import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { deletePortJumper, getPortJumper, jumperLabelConflict, savePortJumper, validateJumper } from "@/lib/queries";
import { readJson } from "@/lib/validate";
import { parseJumperBody } from "../route";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid jumper id");
  if (!(await getPortJumper(id))) return notFound("Jumper not found");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const parsed = parseJumperBody(body);
  if ("error" in parsed) return badRequest(parsed.error);
  const problem = await validateJumper(parsed.value, id);
  if (problem) return badRequest(problem);
  const conflict = await jumperLabelConflict(parsed.value);
  if (conflict) return json({ conflict: true, labels: conflict.labels });
  return json(await savePortJumper(parsed.value, id));
}

export async function DELETE(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid jumper id");
  const deleted = await deletePortJumper(id);
  if (!deleted) return notFound("Jumper not found");
  return json({ ok: true });
}
