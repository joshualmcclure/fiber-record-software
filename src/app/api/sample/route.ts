import { badRequest, guard, json } from "@/lib/guard";
import { clearSampleData, reseedSampleData, samplePresent } from "@/lib/queries";
import { readJson } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const body = await readJson(request);
  const action = typeof body?.action === "string" ? body.action : "";
  if (action === "clear") {
    await clearSampleData();
    return json({ ok: true, samplePresent: false });
  }
  if (action === "reseed") {
    if (await samplePresent()) return badRequest("Sample data is already loaded");
    await reseedSampleData();
    return json({ ok: true, samplePresent: true });
  }
  return badRequest("Unknown sample-data action");
}
