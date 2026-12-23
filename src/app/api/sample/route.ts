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
    try {
      await clearSampleData();
      return json({ ok: true, samplePresent: await samplePresent() });
    } catch {
      return json({ error: "Could not clear the sample plant. Try again, or delete remaining records first." }, 500);
    }
  }
  if (action === "reseed") {
    if (await samplePresent()) return badRequest("Sample data is already loaded");
    try {
      await reseedSampleData();
      return json({ ok: true, samplePresent: true });
    } catch {
      return json({ error: "Could not reload the sample plant." }, 500);
    }
  }
  return badRequest("Unknown sample-data action");
}
