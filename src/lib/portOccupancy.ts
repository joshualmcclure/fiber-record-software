import { fiberOnPort, padPort } from "@/lib/panelTies";
import { jumperForPort } from "@/lib/pathTrace";
import type { FiberView, PatchPanel, PortJumper } from "@/lib/types";

export type PortUse = {
  used: boolean;
  label: string;
};

export function racksAtLocation(panels: PatchPanel[], locationId: number): string[] {
  return [...new Set(panels.filter((panel) => panel.location_id === locationId).map((panel) => panel.rack))].sort();
}

export function panelsInRack(panels: PatchPanel[], locationId: number, rack: string): PatchPanel[] {
  return panels
    .filter((panel) => panel.location_id === locationId && panel.rack === rack)
    .sort((a, b) => a.panel.localeCompare(b.panel, undefined, { numeric: true }));
}

export function panelsAtLocation(panels: PatchPanel[], locationId: number): PatchPanel[] {
  return panels
    .filter((panel) => panel.location_id === locationId)
    .sort((a, b) => a.rack.localeCompare(b.rack, undefined, { numeric: true }) || a.panel.localeCompare(b.panel, undefined, { numeric: true }));
}

export function findPanel(panels: PatchPanel[], locationId: number, rack: string, panelName: string): PatchPanel | null {
  return panels.find((panel) => panel.location_id === locationId && panel.rack === rack && panel.panel === panelName) ?? null;
}

export function defaultPatch(panels: PatchPanel[], locationId: number): { rack: string; panel: string; port: string } {
  const atLocation = panelsAtLocation(panels, locationId);
  if (atLocation.length === 1) {
    return { rack: atLocation[0].rack, panel: atLocation[0].panel, port: "" };
  }
  return { rack: "", panel: "", port: "" };
}

export function portUse(
  panel: PatchPanel | null,
  port: number,
  fibers: FiberView[],
  jumpers: PortJumper[],
  ignoreFiberId?: number | null,
  ignoreJumperId?: number | null,
  ignoreLabel?: string | null,
): PortUse {
  if (!panel) return { used: false, label: "Open" };
  const fiber = fiberOnPort(fibers, panel.location_id, panel.rack, panel.panel, String(port));
  const jumper = jumperForPort(jumpers, panel.id, port);
  const label = (ignoreLabel ?? "").trim().toLowerCase();
  const fiberLabel = fiber ? (fiber.path_label || fiber.circuit_id || "").trim().toLowerCase() : "";
  const fiberHere = fiber && fiber.id !== ignoreFiberId && !(label && fiberLabel === label) ? fiber : null;
  const jumperHere = jumper && jumper.id !== ignoreJumperId && !(label && jumper.path_label.trim().toLowerCase() === label) ? jumper : null;
  if (!fiberHere && !jumperHere) return { used: false, label: "Open" };
  const parts = [
    fiberHere ? (fiberHere.path_label || fiberHere.circuit_id || "Assigned fiber") : "",
    jumperHere ? "Jumpered" : "",
  ].filter(Boolean);
  return { used: true, label: parts.join(" · ") };
}

export function portOptionLabel(port: number, use: PortUse): string {
  return `${padPort(port)} · ${use.used ? `In use · ${use.label}` : "Open"}`;
}
