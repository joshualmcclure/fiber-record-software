import type { FiberView, PanelTie, PatchPanel } from "./types";

export function padPort(value: number | string): string {
  const text = String(value);
  return /^\d+$/.test(text) ? text.padStart(2, "0") : text;
}

export function parsePort(value: string | number | null | undefined): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function tiesForPanel(ties: PanelTie[], panelId: number): PanelTie[] {
  return ties.filter((tie) => tie.a_panel_id === panelId || tie.b_panel_id === panelId);
}

export function tiesAtLocation(ties: PanelTie[], locationId: number): PanelTie[] {
  return ties.filter((tie) => tie.a_location_id === locationId || tie.b_location_id === locationId);
}

export function panelTieLabel(tie: PanelTie): string {
  return `${tie.a_location_name} ${tie.a_rack}/${tie.a_panel} ↔ ${tie.b_location_name} ${tie.b_rack}/${tie.b_panel}`;
}

export type TiedEnd = {
  tie: PanelTie;
  nearPanelId: number;
  farPanelId: number;
  farLocationId: number;
  farLocationName: string;
  farRack: string;
  farPanel: string;
  farPatch: string;
  sheathId: number;
  cableId: string;
  fiberNumber: number;
};

export function tiedEndForPort(
  ties: PanelTie[],
  panels: PatchPanel[],
  locationId: number,
  rack: string,
  panelName: string,
  patch: string,
): TiedEnd | null {
  const panel = panels.find(
    (item) => item.location_id === locationId && item.rack === rack && item.panel === panelName,
  );
  const port = parsePort(patch);
  if (!panel || port == null) return null;

  for (const tie of tiesForPanel(ties, panel.id)) {
    const nearIsA = tie.a_panel_id === panel.id;
    const nearStart = nearIsA ? tie.a_start_port : tie.b_start_port;
    const farStart = nearIsA ? tie.b_start_port : tie.a_start_port;
    const offset = port - nearStart;
    if (offset < 0 || offset >= tie.port_count) continue;
    return {
      tie,
      nearPanelId: panel.id,
      farPanelId: nearIsA ? tie.b_panel_id : tie.a_panel_id,
      farLocationId: nearIsA ? tie.b_location_id : tie.a_location_id,
      farLocationName: nearIsA ? tie.b_location_name : tie.a_location_name,
      farRack: nearIsA ? tie.b_rack : tie.a_rack,
      farPanel: nearIsA ? tie.b_panel : tie.a_panel,
      farPatch: padPort(farStart + offset),
      sheathId: tie.sheath_id,
      cableId: tie.cable_id,
      fiberNumber: tie.sheath_start_fiber + offset,
    };
  }
  return null;
}

export function fiberOnPort(
  fibers: FiberView[],
  locationId: number,
  rack: string,
  panel: string,
  patch: string,
): FiberView | null {
  const pos = padPort(patch);
  return (
    fibers.find((fiber) => {
      if (
        fiber.origin_location_id === locationId &&
        fiber.origin_rack === rack &&
        fiber.origin_panel === panel &&
        padPort(fiber.origin_patch) === pos
      ) {
        return true;
      }
      return (
        fiber.term_location_id === locationId &&
        fiber.term_rack === rack &&
        fiber.term_panel === panel &&
        fiber.term_patch != null &&
        padPort(fiber.term_patch) === pos
      );
    }) ?? null
  );
}

export function sheathConnectsLocations(
  fromLocationId: number | null,
  toLocationId: number | null,
  aLocationId: number,
  bLocationId: number,
): boolean {
  if (fromLocationId == null || toLocationId == null) return true;
  const ends = new Set([fromLocationId, toLocationId]);
  return ends.has(aLocationId) && ends.has(bLocationId);
}
