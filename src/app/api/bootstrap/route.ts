import { guard, json } from "@/lib/guard";
import {
  fillTiedFarEnds,
  listFibers,
  listLocations,
  listPanels,
  listPanelPortFibers,
  listPanelTies,
  listPortJumpers,
  listPoles,
  listSheaths,
  listSplitters,
  samplePresent,
} from "@/lib/queries";
import { listAttachmentCounts } from "@/lib/circuitAttachmentStore";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await guard(request);
  if (denied) return denied;
  await fillTiedFarEnds();
  const [locations, poles, sheaths, fibers, panels, panelTies, panelPortFibers, portJumpers, splitters, attachmentCounts, sample] = await Promise.all([
    listLocations(),
    listPoles(),
    listSheaths(),
    listFibers(),
    listPanels(),
    listPanelTies(),
    listPanelPortFibers(),
    listPortJumpers(),
    listSplitters(),
    listAttachmentCounts(),
    samplePresent(),
  ]);
  return json({ locations, poles, sheaths, fibers, panels, panelTies, panelPortFibers, portJumpers, splitters, attachmentCounts, samplePresent: sample });
}
