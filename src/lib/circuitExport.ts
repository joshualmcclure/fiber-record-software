import { csvEscape, toCsv } from "@/lib/csv";
import { pathLengthMeters, distanceMeters } from "@/lib/geo";
import { fiberOnPort, padPort, parsePort, tiedEndForPort } from "@/lib/panelTies";
import { sheathFiberForPort } from "@/lib/panelPortFibers";
import { jumperFarEnd, jumperForPort, orderedCircuitHops } from "@/lib/pathTrace";
import { fiberColorInfo } from "@/lib/tia598";
import type { FiberView, LatLng, Location, PanelPortFiber, PanelTie, PatchPanel, PortJumper, Sheath } from "@/lib/types";

export type CircuitHopRow = {
  hop: string;
  location: string;
  panel_name: string;
  rack: string;
  panel: string;
  port: string;
  connector: string;
  splice: string;
  splice_position: string;
  cable_id: string;
  fiber_number: string;
  fiber_color: string;
  tube_color: string;
  color_words: string;
  fiber_hex: string;
  tube_hex: string;
  jumper: string;
  segment_feet: string;
  total_feet: string;
};

export type CircuitExport = {
  label: string;
  a_location: string;
  z_location: string;
  circuit_type: string;
  circuit_speed: string;
  services: string[];
  total_feet: string;
  exported_at: string;
  rows: CircuitHopRow[];
};

export type CircuitPlant = {
  locations: Location[];
  panels: PatchPanel[];
  fibers: FiberView[];
  ties: PanelTie[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
  maps?: PanelPortFiber[];
};

const HOP_HEADERS = [
  "hop",
  "location",
  "rack",
  "panel",
  "port",
  "connector_type",
  "splice_point",
  "splice_tray_position",
  "sheath_cable_id",
  "sheath_fiber_number",
  "fiber_color",
  "buffer_tube_color",
  "colors",
  "jumper",
  "segment_length_ft",
  "total_length_ft",
];

function feet(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "";
  return (meters * 3.280839895).toFixed(1);
}

function nearRoute(point: LatLng, route: LatLng[], maxMeters = 90): boolean {
  if (route.length === 0) return false;
  if (route.some((vertex) => distanceMeters(point, vertex) <= maxMeters)) return true;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const span = distanceMeters(start, end);
    if (span === 0) continue;
    const steps = Math.max(1, Math.ceil(span / 40));
    for (let step = 1; step < steps; step += 1) {
      const t = step / steps;
      const sample: LatLng = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
      if (distanceMeters(point, sample) <= maxMeters) return true;
    }
  }
  return false;
}

function splicePoints(locations: Location[], route: LatLng[], exclude: Set<number>): string {
  return locations
    .filter((location) => {
      const spliceLike = location.site_type === "Splice Case" || location.site_type === "Splice Closure" || location.site_type === "Fiber Cabinet" || location.site_type === "Cabinet";
      return spliceLike && !exclude.has(location.id) && nearRoute([location.latitude, location.longitude], route);
    })
    .map((location) => location.name)
    .join("; ");
}

function aEndFiber(fibers: FiberView[], label: string): FiberView | undefined {
  if (!label) return undefined;
  const terms = new Set(fibers.flatMap((fiber) => {
    if (!fiber.term_location_id || !fiber.term_rack || !fiber.term_panel || !fiber.term_patch) return [];
    return [`${fiber.term_location_id}|${fiber.term_rack}|${fiber.term_panel}|${fiber.term_patch}`];
  }));
  return [...fibers].sort((a, b) => a.id - b.id).find((fiber) => {
    const origin = `${fiber.origin_location_id}|${fiber.origin_rack}|${fiber.origin_panel}|${fiber.origin_patch}`;
    return !terms.has(origin);
  }) ?? fibers[0];
}

function findStart(plant: CircuitPlant, query: { fiberId?: number | null; label?: string; panelId?: number | null; port?: string }): { panel: PatchPanel; port: string } | null {
  if (query.panelId && query.port) {
    const panel = plant.panels.find((item) => item.id === query.panelId);
    if (panel) return { panel, port: query.port };
  }
  const label = (query.label ?? "").trim().toLowerCase();
  const labeled = label
    ? plant.fibers.filter((item) => (item.path_label || "").toLowerCase() === label || item.circuit_id.toLowerCase() === label)
    : [];
  const fiber = query.fiberId
    ? plant.fibers.find((item) => item.id === query.fiberId)
    : aEndFiber(labeled.length ? labeled : plant.fibers, label);
  if (!fiber) return null;
  const panel = plant.panels.find((item) =>
    item.location_id === fiber.origin_location_id && item.rack === fiber.origin_rack && item.panel === fiber.origin_panel,
  );
  if (!panel || !fiber.origin_patch) return null;
  return { panel, port: fiber.origin_patch };
}

export function buildCircuitExport(plant: CircuitPlant, query: { fiberId?: number | null; label?: string; panelId?: number | null; port?: string }): CircuitExport | null {
  const start = findStart(plant, query);
  if (!start) return null;
  const hops = orderedCircuitHops({
    panel: start.panel,
    port: start.port,
    panels: plant.panels,
    fibers: plant.fibers,
    ties: plant.ties,
    jumpers: plant.jumpers,
    sheaths: plant.sheaths,
  });
  if (hops.length === 0) return null;

  let runningMeters = 0;
  const rows: CircuitHopRow[] = hops.map((hop, index) => {
    const panel = plant.panels.find((item) => item.id === hop.panelId) ?? null;
    const location = plant.locations.find((item) => item.id === hop.locationId);
    const fiber = fiberOnPort(plant.fibers, hop.locationId, hop.rack, hop.panel, String(hop.port));
    const tied = tiedEndForPort(plant.ties, plant.panels, hop.locationId, hop.rack, hop.panel, String(hop.port));
    const jumper = jumperForPort(plant.jumpers, hop.panelId, hop.port);
    const next = hops[index + 1];
    const previous = hops[index - 1];
    const assigned = sheathFiberForPort({
      panel,
      port: String(hop.port),
      fiber,
      maps: plant.maps ?? [],
      ties: plant.ties,
      panels: plant.panels,
    });
    const sheathId = assigned.sheathId ?? fiber?.sheath_id ?? tied?.sheathId ?? null;
    const sheath = sheathId ? plant.sheaths.find((item) => item.id === sheathId) ?? null : null;
    const fiberNumber = assigned.fiberNumber;
    const colors = fiberColorInfo(fiberNumber);
    let segmentMeters = 0;
    let jumperText = "";
    let splice = "";
    if (previous && hop.via === "Jumper" && jumper) {
      segmentMeters = (jumper.length_feet ?? 0) * 0.3048;
      const far = jumperFarEnd(jumper, hop.panelId, hop.port);
      jumperText = `Jumpered to ${far.rack}/${far.panel} Port ${padPort(far.port)}`;
    } else if (previous && hop.via === "Cable" && sheath) {
      segmentMeters = pathLengthMeters(sheath.route);
      splice = splicePoints(plant.locations, sheath.route, new Set([previous.locationId, hop.locationId]));
    } else if (next?.via === "Jumper" && jumper) {
      const far = jumperFarEnd(jumper, hop.panelId, hop.port);
      jumperText = `Jumper to ${far.rack}/${far.panel} Port ${padPort(far.port)}`;
    }
    runningMeters += segmentMeters;
    const fiberColor = colors?.fiberColor.name ?? "";
    const tubeColor = colors?.tubeColor.name ?? "";
    return {
      hop: String(index + 1),
      location: location?.name ?? "",
      panel_name: hop.zLocation.trim() || hop.panel,
      rack: hop.rack,
      panel: hop.zLocation ? `${hop.zLocation} · ${hop.panel}` : hop.panel,
      port: padPort(hop.port),
      connector: panel?.connector_type || fiber?.connector_type || "",
      splice,
      splice_position: "",
      cable_id: assigned.cableId ?? sheath?.cable_id ?? fiber?.cable_id ?? "",
      fiber_number: fiberNumber == null ? "" : String(fiberNumber),
      fiber_color: fiberColor,
      tube_color: tubeColor,
      color_words: fiberColor && tubeColor ? `${fiberColor} / ${tubeColor}` : "",
      fiber_hex: colors?.fiberColor.hex ?? "",
      tube_hex: colors?.tubeColor.hex ?? "",
      jumper: jumperText,
      segment_feet: feet(segmentMeters),
      total_feet: feet(runningMeters),
    };
  });

  const startFiber = fiberOnPort(plant.fibers, start.panel.location_id, start.panel.rack, start.panel.panel, start.port);
  const label = startFiber?.path_label
    || startFiber?.circuit_id
    || query.label
    || "";
  const circuitType = startFiber?.circuit_type
    || plant.fibers.find((fiber) => (fiber.path_label || fiber.circuit_id) === label && fiber.circuit_type)?.circuit_type
    || "";
  const circuitSpeed = startFiber?.circuit_speed
    || plant.fibers.find((fiber) => (fiber.path_label || fiber.circuit_id) === label && fiber.circuit_speed)?.circuit_speed
    || "";
  const services = (startFiber?.services?.length ? startFiber.services : null)
    || plant.fibers.find((fiber) => (fiber.path_label || fiber.circuit_id) === label && fiber.services?.length)?.services
    || [];
  const exported = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date());

  return {
    label,
    a_location: rows[0]?.location ?? "",
    z_location: rows[rows.length - 1]?.location ?? "",
    circuit_type: circuitType,
    circuit_speed: circuitSpeed,
    services,
    total_feet: rows[rows.length - 1]?.total_feet || "0.0",
    exported_at: `${exported} ET`,
    rows,
  };
}

export function circuitExportCsv(report: CircuitExport): string {
  const header = [
    ["Path label", report.label],
    ["A location", report.a_location],
    ["Z location", report.z_location],
    ["Circuit type", report.circuit_type],
    ["Speed", report.circuit_speed],
    ["Services", report.services.join(", ")],
    ["Total length ft", report.total_feet],
    ["Export date", report.exported_at],
    [],
  ];
  const table = toCsv(HOP_HEADERS, report.rows.map((row) => [
    row.hop, row.location, row.rack, row.panel, row.port, row.connector, row.splice, row.splice_position,
    row.cable_id, row.fiber_number, row.fiber_color, row.tube_color, row.color_words, row.jumper, row.segment_feet, row.total_feet,
  ]));
  return header.map((line) => line.map(csvEscape).join(",")).join("\n") + "\n" + table;
}

export function circuitExportSheet(report: CircuitExport): string[][] {
  return [
    ["Path label", report.label],
    ["A location", report.a_location],
    ["Z location", report.z_location],
    ["Circuit type", report.circuit_type],
    ["Speed", report.circuit_speed],
    ["Services", report.services.join(", ")],
    ["Total length ft", report.total_feet],
    ["Export date", report.exported_at],
    [],
    HOP_HEADERS,
    ...report.rows.map((row) => [
      row.hop, row.location, row.rack, row.panel, row.port, row.connector, row.splice, row.splice_position,
      row.cable_id, row.fiber_number, row.fiber_color, row.tube_color, row.color_words, row.jumper, row.segment_feet, row.total_feet,
    ]),
  ];
}

export function circuitQuery(params: URLSearchParams): { fiberId?: number | null; label?: string; panelId?: number | null; port?: string } {
  const fiberId = Number(params.get("fiber"));
  const panelId = Number(params.get("panel"));
  return {
    fiberId: Number.isInteger(fiberId) && fiberId > 0 ? fiberId : null,
    panelId: Number.isInteger(panelId) && panelId > 0 ? panelId : null,
    port: params.get("port") ?? "",
    label: params.get("label") ?? "",
  };
}

export function parsePortParam(value: string): string {
  const port = parsePort(value);
  return port ? padPort(port) : value;
}
