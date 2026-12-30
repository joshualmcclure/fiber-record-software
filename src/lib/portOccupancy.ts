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
    .sort((a, b) => a.panel.localeCompare(b.panel));
}

export function findPanel(panels: PatchPanel[], locationId: number, rack: string, panelName: string): PatchPanel | null {
  return panels.find((panel) => panel.location_id === locationId && panel.rack === rack && panel.panel === panelName) ?? null;
}

export function defaultPatch(panels: PatchPanel[], locationId: number): { rack: string; panel: string; port: string } {
  const racks = racksAtLocation(panels, locationId);
  const rack = racks.length === 1 ? racks[0] : "";
  const inRack = rack ? panelsInRack(panels, locationId, rack) : [];
  const panel = inRack.length === 1 ? inRack[0].panel : "";
  return { rack, panel, port: "" };
}

export function portUse(
  panel: PatchPanel | null,
  port: number,
  fibers: FiberView[],
  jumpers: PortJumper[],
  ignoreFiberId?: number | null,
  ignoreJumperId?: number | null,
): PortUse {
  if (!panel) return { used: false, label: "Open" };
  const fiber = fiberOnPort(fibers, panel.location_id, panel.rack, panel.panel, String(port));
  const jumper = jumperForPort(jumpers, panel.id, port);
  const fiberHere = fiber && fiber.id !== ignoreFiberId ? fiber : null;
  const jumperHere = jumper && jumper.id !== ignoreJumperId ? jumper : null;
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
