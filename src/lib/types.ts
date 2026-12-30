export const SITE_TYPES = [
  "Central Office",
  "POP",
  "Splice Case",
  "Fiber Cabinet",
  "Building",
] as const;

export const LEGACY_SITE_TYPES: Record<string, (typeof SITE_TYPES)[number]> = {
  "Splice Closure": "Splice Case",
  Cabinet: "Fiber Cabinet",
};

export const SPLICE_MOUNTS = ["Aerial/Pole", "Vault/Underground", "Pedestal", "Handhole"] as const;
export const CABINET_MOUNTS = ["Pad", "Pole", "Wall"] as const;

export const CABLE_SIZES = [6, 12, 24, 48, 72, 96, 144, 288, 432] as const;
export const ROUTE_DIRECTIONS = ["North", "South", "East", "West", "NE", "NW", "SE", "SW"] as const;
export const PANEL_SIZES = [6, 12, 24, 48, 72, 96, 144] as const;
export const CABINET_SIZES = [72, 144, 288, 432, 576, 864] as const;
export const SPLITTER_SIZES = [
  "1x2",
  "1x4",
  "1x8",
  "1x16",
  "1x32",
  "1x64",
  "2x4",
  "2x8",
  "2x16",
  "2x32",
  "2x64",
] as const;

export const FIBER_TYPES = ["SMF OS2", "MMF OM3", "MMF OM4"] as const;
export const CIRCUIT_TYPES = [
  "Dark Fiber",
  "Ethernet",
  "DIA (Dedicated Internet)",
  "Transport",
  "Wavelength",
  "PON",
  "Private Line",
  "Voice / SIP",
  "Management",
] as const;
export const CIRCUIT_SPEEDS = ["100M", "1G", "2.5G", "10G", "25G", "40G", "100G", "200G", "400G", "N/A (Dark)"] as const;
export const CUSTOM_CIRCUIT_VALUE = "Custom...";
export const CIRCUIT_SERVICES = ["Phone", "Internet", "Cable TV", "IP TV"] as const;

export function normalizeServices(value: unknown): string[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return [];
    if (text.startsWith("[")) {
      try {
        raw = JSON.parse(text);
      } catch {
        raw = text.split(/[;,]/);
      }
    } else {
      raw = text.split(/[;,]/);
    }
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const services: string[] = [];
  for (const item of raw) {
    const name = String(item ?? "").trim().slice(0, 40);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    services.push(name);
  }
  return services;
}

export function formatServices(services: string[] | null | undefined): string {
  return (services ?? []).join(", ");
}
export const CONNECTOR_GROUPS = [
  { label: "LC", options: ["LC/UPC", "LC/APC", "LC Duplex"] },
  { label: "SC", options: ["SC/UPC", "SC/APC", "SC Duplex"] },
  { label: "ST", options: ["ST/UPC", "ST/APC"] },
  { label: "FC", options: ["FC/UPC", "FC/APC"] },
  { label: "MPO / MTP", options: ["MPO-12", "MPO-24", "MTP-12", "MTP-24"] },
  { label: "E2000", options: ["E2000/UPC", "E2000/APC"] },
  { label: "Compact and specialty", options: ["MU", "MTRJ", "SMA", "DIN", "ESCON", "FDDI", "CS", "SN", "MDC"] },
  { label: "OSP and splice", options: ["OptiTap", "DLX / H-Connector", "Bare Fiber / Splice-Only"] },
  { label: "Legacy", options: ["LC", "SC", "ST", "MPO"] },
] as const;
export const CONNECTOR_TYPES: string[] = CONNECTOR_GROUPS.flatMap((group) => [...group.options]);
export const DEFAULT_CONNECTOR = "LC/UPC";
export const CUSTOM_CONNECTOR = "Custom...";
export const FIBER_STATUSES = ["Active", "Spare", "Reserved", "Fault"] as const;
export const SHEATH_STATUSES = ["Active", "Spare", "Reserved", "Fault", "Planned"] as const;

export type SiteType = (typeof SITE_TYPES)[number];
export type FiberType = (typeof FIBER_TYPES)[number];
export type ConnectorType = string;

export function isPresetConnector(value: string): boolean {
  return CONNECTOR_TYPES.includes(value);
}
export type FiberStatus = (typeof FIBER_STATUSES)[number];
export type SheathStatus = (typeof SHEATH_STATUSES)[number];

export type LatLng = [number, number];

export type PlantLayer = "poles" | "splices" | "cabinets" | "hubs" | "buildings";

export type Pole = {
  id: number;
  pole_number: string;
  latitude: number;
  longitude: number;
  address: string;
  owner: string;
  pole_class: string;
  notes: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type Location = {
  id: number;
  name: string;
  site_type: string;
  address: string;
  latitude: number;
  longitude: number;
  notes: string;
  asset_id: string;
  mount_type: string;
  pole_id: number | null;
  pole_number: string | null;
  capacity: number | null;
  splitter_slots: number | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type Sheath = {
  id: number;
  cable_id: string;
  name: string;
  fiber_count: number;
  fiber_counts: number[];
  cable_type: string;
  status: string;
  overlay_color: string;
  from_location_id: number | null;
  to_location_id: number | null;
  route: LatLng[];
  pole_ids: number[];
  notes: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type FiberRecord = {
  id: number;
  circuit_id: string;
  customer_id: string;
  fiber_type: string;
  connector_type: string;
  status: string;
  notes: string;
  origin_location_id: number;
  origin_rack: string;
  origin_panel: string;
  origin_patch: string;
  sheath_id: number | null;
  sheath_fiber_number: number | null;
  term_location_id: number | null;
  term_rack: string | null;
  term_panel: string | null;
  term_patch: string | null;
  term_sheath_fiber_number: number | null;
  path_hops: FiberPathHop[];
  path_id: number | null;
  path_label: string;
  circuit_type: string | null;
  circuit_speed: string | null;
  services: string[];
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type FiberPathHop = {
  location_id: number;
  rack: string;
  panel: string;
  patch: string;
};

export type FiberView = FiberRecord & {
  origin_location_name: string;
  term_location_name: string | null;
  cable_id: string | null;
  sheath_name: string | null;
};

export type PatchPanel = {
  id: number;
  location_id: number;
  location_name: string;
  rack: string;
  panel: string;
  port_count: number;
  connector_type: string;
  notes: string;
  fiber_destination: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type PanelPortFiber = {
  id: number;
  panel_id: number;
  port: number;
  sheath_id: number | null;
  cable_id: string | null;
  sheath_fiber_number: number;
};

export type PortJumper = {
  id: number;
  location_id: number;
  location_name: string;
  a_panel_id: number;
  a_port: number;
  a_rack: string;
  a_panel: string;
  b_panel_id: number;
  b_port: number;
  b_rack: string;
  b_panel: string;
  connector_type: string;
  length_feet: number | null;
  notes: string;
  path_id: number | null;
  path_label: string;
  created_at: string;
  updated_at: string;
};

export type PanelTie = {
  id: number;
  sheath_id: number | null;
  cable_id: string | null;
  sheath_name: string | null;
  fiber_count: number;
  fiber_counts: number[];
  direction: string;
  a_panel_id: number;
  b_panel_id: number;
  a_location_id: number;
  b_location_id: number;
  a_location_name: string;
  b_location_name: string;
  a_rack: string;
  b_rack: string;
  a_panel: string;
  b_panel: string;
  a_port_count: number;
  b_port_count: number;
  a_start_port: number;
  b_start_port: number;
  sheath_start_fiber: number;
  port_count: number;
  notes: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type Splitter = {
  id: number;
  splitter_id: string;
  name: string;
  size: string;
  host_location_id: number;
  host_location_name: string;
  host_site_type: string;
  rack: string;
  panel: string;
  slot: string;
  feeder_sheath_id: number | null;
  feeder_cable_id: string | null;
  feeder_fiber_number: number | null;
  feed_from_location_id: number | null;
  feed_from_location_name: string | null;
  feed_from_custom: string;
  calix_shelf: string;
  calix_card: string;
  calix_port: string;
  port_labels: string[];
  notes: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type Bootstrap = {
  locations: Location[];
  poles: Pole[];
  sheaths: Sheath[];
  fibers: FiberView[];
  panels: PatchPanel[];
  panelTies: PanelTie[];
  panelPortFibers: PanelPortFiber[];
  portJumpers: PortJumper[];
  splitters: Splitter[];
  attachmentCounts: Record<string, number>;
  samplePresent: boolean;
};

export type FiberFilters = {
  q: string;
  locationId: string;
  rack: string;
  panel: string;
  patch: string;
  sheathId: string;
  fiberNumber: string;
  status: string;
  circuit: string;
  service: string;
};

export function normalizeSiteType(value: string): string {
  return LEGACY_SITE_TYPES[value] ?? value;
}

export function plantLayerForSite(siteType: string): PlantLayer {
  const type = normalizeSiteType(siteType);
  if (type === "Splice Case") return "splices";
  if (type === "Fiber Cabinet") return "cabinets";
  if (type === "Central Office" || type === "POP") return "hubs";
  return "buildings";
}
