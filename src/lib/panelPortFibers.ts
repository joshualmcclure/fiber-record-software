import { padPort, tiedEndForPort } from "./panelTies";
import type { FiberView, PanelPortFiber, PanelTie, PatchPanel } from "./types";

export type PortFiberDisplay = {
  fiberNumber: number | null;
  sheathId: number | null;
  cableId: string | null;
  source: "record" | "map" | "tie" | null;
};

export function portFiberMap(
  maps: PanelPortFiber[],
  panelId: number,
): Map<number, PanelPortFiber> {
  const next = new Map<number, PanelPortFiber>();
  for (const item of maps) {
    if (item.panel_id === panelId) next.set(item.port, item);
  }
  return next;
}

export function sheathFiberForPort(options: {
  panel: PatchPanel | null;
  port: string;
  fiber: FiberView | null;
  maps: PanelPortFiber[];
  ties: PanelTie[];
  panels: PatchPanel[];
}): PortFiberDisplay {
  const portNumber = /^\d+$/.test(options.port) ? Number(options.port) : null;

  if (options.panel && portNumber != null) {
    const mapped = options.maps.find((item) => item.panel_id === options.panel?.id && item.port === portNumber);
    if (mapped) {
      return {
        fiberNumber: mapped.sheath_fiber_number,
        sheathId: mapped.sheath_id,
        cableId: mapped.cable_id,
        source: "map",
      };
    }
    const tied = tiedEndForPort(
      options.ties,
      options.panels,
      options.panel.location_id,
      options.panel.rack,
      options.panel.panel,
      options.port,
    );
    if (tied) {
      return {
        fiberNumber: tied.fiberNumber,
        sheathId: tied.sheathId,
        cableId: tied.cableId,
        source: "tie",
      };
    }
  }

  if (options.fiber) {
    const onOrigin =
      options.panel != null &&
      options.fiber.origin_location_id === options.panel.location_id &&
      options.fiber.origin_rack === options.panel.rack &&
      options.fiber.origin_panel === options.panel.panel &&
      padPort(options.fiber.origin_patch) === padPort(options.port);
    const fiberNumber = onOrigin
      ? options.fiber.sheath_fiber_number
      : options.fiber.term_sheath_fiber_number;
    if (fiberNumber != null) {
      return {
        fiberNumber,
        sheathId: options.fiber.sheath_id,
        cableId: options.fiber.cable_id,
        source: "record",
      };
    }
  }

  return { fiberNumber: null, sheathId: null, cableId: null, source: null };
}

export function mappedPortCount(maps: PanelPortFiber[], panelId: number): number {
  return maps.filter((item) => item.panel_id === panelId).length;
}
