import { asInt, asText, badRequest, guard, json, notFound } from "@/lib/guard";
import { setPathLabel } from "@/lib/queries";
import { sql } from "@/lib/db";
import { readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid path id");
  const existing = await sql<{ id: number }>("select id from circuit_paths where id = $1", [id]);
  if (!existing[0]) return notFound("Path not found");
  const body = await readJson(request);
  if (!body) return badRequest("Invalid JSON body");
  const label = asText(body.label, 80);
  if (!label) return badRequest("Path label is required");
  await setPathLabel(id, label);
  return json({ id, label });
}
