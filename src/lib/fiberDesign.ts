import { fiberOnPort, padPort } from "@/lib/panelTies";
import { sheathFiberForPort } from "@/lib/panelPortFibers";
import { orderedCircuitHops } from "@/lib/pathTrace";
import type { CircuitPlant } from "@/lib/circuitExport";
import type { Splitter } from "@/lib/types";

export type DesignCallout = {
  fiber: string;
  ppp: string;
  connector: string;
};

export type DesignSite = {
  locationId: number;
  name: string;
  equipment: string;
  incoming: DesignCallout | null;
  outgoing: DesignCallout | null;
  through: "" | "PATCH" | "SPLICE";
  cableToNext: string;
};

export type FiberDesign = {
  label: string;
  subtitle: string;
  sites: DesignSite[];
};

export type FiberDesignPlant = CircuitPlant & { splitters?: Splitter[] };

export function connectorLabel(value: string): string {
  return value.trim().replace(/\//g, "-").toUpperCase();
}

export function pppLabel(rack: string, panel: string, port: string): string {
  const clean = (value: string) => value.replace(/\b(panel|port|rack)\b/gi, "").replace(/\s+/g, "").trim();
  const portText = /^\d+$/.test(port.trim()) ? String(Number(port.trim())) : clean(port);
  const parts = [clean(rack), clean(panel), portText].filter(Boolean);
  return parts.length ? `PPP ${parts.join("-")}` : "";
}

export function cableCountLabel(fiberCounts: number[] | null | undefined, fiberCount?: number | null, cableId?: string | null): string {
  const counts = (fiberCounts ?? []).filter((count) => count > 0);
  if (counts.length > 1) return counts.map((count) => `${count}F`).join("+");
  if (counts.length === 1) return `${counts[0]}F`;
  if (fiberCount && fiberCount > 0) return `${fiberCount}F`;
  return cableId?.trim() ?? "";
}

export function designSubtitle(input: {
  circuitType?: string | null;
  circuitSpeed?: string | null;
  services?: string[] | null;
  zLocation?: string | null;
}): string {
  const parts = [input.circuitType, input.circuitSpeed, (input.services ?? []).join(", ")]
    .map((part) => (part ?? "").trim())
    .filter(Boolean);
  if (parts.length) return parts.join(" · ").toUpperCase();
  return (input.zLocation ?? "").trim().toUpperCase();
}

export function wrapSiteName(name: string, width = 16): string[] {
  const words = name.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= width || !current) current = next;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function equipmentFor(splitters: Splitter[], locationId: number): string {
  const hosted = splitters.filter((splitter) => splitter.host_location_id === locationId);
  return hosted.map((splitter) => {
    const calix = [splitter.calix_shelf, splitter.calix_card, splitter.calix_port].filter(Boolean).join("/");
    return [splitter.splitter_id || splitter.name, calix].filter(Boolean).join(" ");
  }).filter(Boolean).join(" · ");
}

function calloutFor(
  plant: FiberDesignPlant,
  hop: { locationId: number; rack: string; panel: string; port: number },
): DesignCallout {
  const panel = plant.panels.find((item) =>
    item.location_id === hop.locationId && item.rack === hop.rack && item.panel === hop.panel,
  ) ?? null;
  const fiber = fiberOnPort(plant.fibers, hop.locationId, hop.rack, hop.panel, String(hop.port));
  const assigned = sheathFiberForPort({
    panel,
    port: String(hop.port),
    fiber,
    maps: plant.maps ?? [],
    ties: plant.ties,
    panels: plant.panels,
  });
  return {
    fiber: assigned.fiberNumber == null ? "" : `FIBER ${assigned.fiberNumber}`,
    ppp: pppLabel(hop.rack, hop.panel, padPort(hop.port)),
    connector: connectorLabel(panel?.connector_type || fiber?.connector_type || ""),
  };
}

function cableAfter(
  plant: FiberDesignPlant,
  hop: { locationId: number; rack: string; panel: string; port: number },
  next: { locationId: number; rack: string; panel: string } | null,
): string {
  const panel = plant.panels.find((item) =>
    item.location_id === hop.locationId && item.rack === hop.rack && item.panel === hop.panel,
  ) ?? null;
  const fiber = fiberOnPort(plant.fibers, hop.locationId, hop.rack, hop.panel, String(hop.port));
  const assigned = sheathFiberForPort({
    panel,
    port: String(hop.port),
    fiber,
    maps: plant.maps ?? [],
    ties: plant.ties,
    panels: plant.panels,
  });
  const sheath = assigned.sheathId ? plant.sheaths.find((item) => item.id === assigned.sheathId) : null;
  if (sheath) return cableCountLabel(sheath.fiber_counts, sheath.fiber_count, sheath.cable_id);
  if (assigned.cableId) return assigned.cableId;
  if (!panel || !next) return "";
  const far = plant.panels.find((item) =>
    item.location_id === next.locationId && item.rack === next.rack && item.panel === next.panel,
  );
  const tie = plant.ties.find((item) =>
    far && ((item.a_panel_id === panel.id && item.b_panel_id === far.id) || (item.b_panel_id === panel.id && item.a_panel_id === far.id)),
  );
  if (!tie) return "";
  const tieSheath = tie.sheath_id ? plant.sheaths.find((item) => item.id === tie.sheath_id) : null;
  return cableCountLabel(tie.fiber_counts?.length ? tie.fiber_counts : tieSheath?.fiber_counts, tie.fiber_count || tieSheath?.fiber_count, tie.cable_id || tieSheath?.cable_id);
}

export function buildFiberDesign(
  plant: FiberDesignPlant,
  query: { fiberId?: number | null; label?: string },
): FiberDesign | null {
  const label = (query.label ?? "").trim().toLowerCase();
  const fiber = query.fiberId
    ? plant.fibers.find((item) => item.id === query.fiberId)
    : plant.fibers.find((item) => label && ((item.path_label || "").toLowerCase() === label || item.circuit_id.toLowerCase() === label));
  if (!fiber) return null;
  const panel = plant.panels.find((item) =>
    item.location_id === fiber.origin_location_id && item.rack === fiber.origin_rack && item.panel === fiber.origin_panel,
  );
  if (!panel || !fiber.origin_patch) return null;
  const hops = orderedCircuitHops({
    panel,
    port: fiber.origin_patch,
    panels: plant.panels,
    fibers: plant.fibers,
    ties: plant.ties,
    jumpers: plant.jumpers,
    sheaths: plant.sheaths,
  });
  if (hops.length === 0) return null;

  const groups: typeof hops[] = [];
  for (const hop of hops) {
    const last = groups[groups.length - 1];
    if (last && last[0].locationId === hop.locationId) last.push(hop);
    else groups.push([hop]);
  }

  const sites: DesignSite[] = groups.map((group, index) => {
    const first = group[0];
    const lastHop = group[group.length - 1];
    const location = plant.locations.find((item) => item.id === first.locationId);
    const isFirst = index === 0;
    const isLast = index === groups.length - 1;
    const spliceSite = location?.site_type === "Splice Case" || location?.site_type === "Splice Closure";
    const jumperThrough = group.some((hop) => hop.via === "Jumper") || group.length > 1;
    return {
      locationId: first.locationId,
      name: location?.name || first.locationName,
      equipment: equipmentFor(plant.splitters ?? [], first.locationId),
      incoming: isFirst ? null : calloutFor(plant, first),
      outgoing: isLast ? null : calloutFor(plant, lastHop),
      through: !isFirst && !isLast ? (spliceSite && !jumperThrough ? "SPLICE" : "PATCH") : "",
      cableToNext: isLast ? "" : cableAfter(plant, lastHop, groups[index + 1]?.[0] ?? null),
    };
  });

  const circuitLabel = fiber.path_label || fiber.circuit_id || query.label || "";
  return {
    label: circuitLabel,
    subtitle: designSubtitle({
      circuitType: fiber.circuit_type,
      circuitSpeed: fiber.circuit_speed,
      services: fiber.services,
      zLocation: sites[sites.length - 1]?.name,
    }),
    sites,
  };
}

export function designRows(siteCount: number, perRow = 5): number[][] {
  const rows: number[][] = [];
  for (let index = 0; index < siteCount; index += perRow) {
    rows.push(Array.from({ length: Math.min(perRow, siteCount - index) }, (_, offset) => index + offset));
  }
  return rows;
}
