import { asInt, badRequest, guard, json, notFound } from "@/lib/guard";
import { assignTiedPorts, getPanelTie } from "@/lib/queries";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Ctx) {
  const denied = await guard(request);
  if (denied) return denied;
  const id = asInt((await context.params).id);
  if (id == null) return badRequest("Invalid panel tie id");
  const tie = await getPanelTie(id);
  if (!tie) return notFound("Panel tie not found");
  try {
    return json(await assignTiedPorts(id));
  } catch {
    return badRequest("Could not assign the tied panel ports");
  }
}
