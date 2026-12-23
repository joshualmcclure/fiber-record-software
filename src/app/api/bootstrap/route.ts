import { guard, json } from "@/lib/guard";
import {
  listFibers,
  listLocations,
  listPanels,
  listPanelTies,
  listPoles,
  listSheaths,
  listSplitters,
  samplePresent,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  const [locations, poles, sheaths, fibers, panels, panelTies, splitters, sample] = await Promise.all([
    listLocations(),
    listPoles(),
    listSheaths(),
    listFibers(),
    listPanels(),
    listPanelTies(),
    listSplitters(),
    samplePresent(),
  ]);
  return json({ locations, poles, sheaths, fibers, panels, panelTies, splitters, samplePresent: sample });
}
