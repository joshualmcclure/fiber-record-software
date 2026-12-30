import {
  CABINET_MOUNTS,
  DEFAULT_CONNECTOR,
  FIBER_STATUSES,
  FIBER_TYPES,
  normalizeServices,
  LEGACY_SITE_TYPES,
  SHEATH_STATUSES,
  SITE_TYPES,
  SPLICE_MOUNTS,
  SPLITTER_SIZES,
  type LatLng,
} from "./types";
import { asInt, asNumber, asOptionalText, asText } from "./guard";
import { normalizeFiberCounts, totalFiberCount } from "./fiberCounts";
import { normalizePortLabels, splitterOutputCount } from "./splitterPorts";
import type { FiberInput, LocationInput, PanelInput, PanelTieInput, PoleInput, SplitterInput } from "./queries";

const HEX = /^#[0-9a-fA-F]{6}$/;

export function parseLocationBody(body: Record<string, unknown>): { error: string } | { value: LocationInput } {
  const name = asText(body.name, 120);
  const rawType = asText(body.site_type, 40);
  const site_type = LEGACY_SITE_TYPES[rawType] ?? rawType;
  const address = asText(body.address, 240);
  const notes = asText(body.notes, 2000);
  const latitude = asNumber(body.latitude);
  const longitude = asNumber(body.longitude);
  const asset_id = asText(body.asset_id, 80) || name;
  const mount_type = asText(body.mount_type, 40);
  const pole_id = body.pole_id == null || body.pole_id === "" ? null : asInt(body.pole_id);
  const capacity = body.capacity == null || body.capacity === "" ? null : asInt(body.capacity);
  const splitter_slots = body.splitter_slots == null || body.splitter_slots === "" ? null : asInt(body.splitter_slots);
  if (!name) return { error: "Location name is required" };
  if (!SITE_TYPES.includes(site_type as (typeof SITE_TYPES)[number])) {
    return { error: "Site type is invalid" };
  }
  if (latitude == null || latitude < -90 || latitude > 90) return { error: "Latitude is invalid" };
  if (longitude == null || longitude < -180 || longitude > 180) return { error: "Longitude is invalid" };
  if (site_type === "Splice Case" && mount_type && !SPLICE_MOUNTS.includes(mount_type as (typeof SPLICE_MOUNTS)[number])) {
    return { error: "Splice case mount type is invalid" };
  }
  if (site_type === "Fiber Cabinet" && mount_type && !CABINET_MOUNTS.includes(mount_type as (typeof CABINET_MOUNTS)[number])) {
    return { error: "Fiber cabinet mount type is invalid" };
  }
  if (capacity != null && (capacity < 1 || capacity > 10000)) return { error: "Capacity is invalid" };
  if (splitter_slots != null && (splitter_slots < 0 || splitter_slots > 256)) return { error: "PON splitter slots are invalid" };
  return {
    value: {
      name,
      site_type,
      address,
      latitude,
      longitude,
      notes,
      asset_id: site_type === "Splice Case" || site_type === "Fiber Cabinet" ? asset_id : asText(body.asset_id, 80),
      mount_type,
      pole_id,
      capacity,
      splitter_slots,
    },
  };
}

export function parsePoleBody(body: Record<string, unknown>): { error: string } | { value: PoleInput } {
  const pole_number = asText(body.pole_number, 40);
  const latitude = asNumber(body.latitude);
  const longitude = asNumber(body.longitude);
  if (!pole_number) return { error: "Pole number is required" };
  if (latitude == null || latitude < -90 || latitude > 90) return { error: "Latitude is invalid" };
  if (longitude == null || longitude < -180 || longitude > 180) return { error: "Longitude is invalid" };
  return {
    value: {
      pole_number,
      latitude,
      longitude,
      address: asText(body.address, 240),
      owner: asText(body.owner, 120),
      pole_class: asText(body.pole_class, 80),
      notes: asText(body.notes, 2000),
    },
  };
}

export function parsePoleIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asInt(item))
    .filter((item): item is number => item != null)
    .slice(0, 200);
}

export function parseRoute(value: unknown): LatLng[] | { error: string } {
  if (!Array.isArray(value)) return { error: "Route must be a list of points" };
  if (value.length > 200) return { error: "Route has too many points" };
  const route: LatLng[] = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length < 2) return { error: "Each route point needs latitude and longitude" };
    const lat = asNumber(point[0]);
    const lng = asNumber(point[1]);
    if (lat == null || lng == null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return { error: "Route contains an invalid coordinate" };
    }
    route.push([lat, lng]);
  }
  return route;
}

export function parseSheathBody(body: Record<string, unknown>) {
  const cable_id = asText(body.cable_id, 80);
  const name = asText(body.name, 160);
  const fiber_counts = normalizeFiberCounts(body.fiber_counts, asInt(body.fiber_count) ?? 0);
  const fiber_count = totalFiberCount(fiber_counts);
  const cable_type = asText(body.cable_type, 40);
  const status = asText(body.status, 40) || "Active";
  const overlay_color = asText(body.overlay_color, 16) || "#3dd6c6";
  const notes = asText(body.notes, 2000);
  const from_location_id = body.from_location_id == null || body.from_location_id === "" ? null : asInt(body.from_location_id);
  const to_location_id = body.to_location_id == null || body.to_location_id === "" ? null : asInt(body.to_location_id);
  const route = parseRoute(body.route ?? []);
  const pole_ids = parsePoleIds(body.pole_ids ?? []);
  if (!cable_id) return { error: "Cable / sheath ID is required" };
  if (!name) return { error: "Sheath name is required" };
  if (fiber_counts.some((count) => count < 1 || count > 864)) return { error: "Each fiber count must be between 1 and 864" };
  if (fiber_count < 1 || fiber_count > 3456) return { error: "Total fiber count must be between 1 and 3456" };
  if (!SHEATH_STATUSES.includes(status as (typeof SHEATH_STATUSES)[number])) return { error: "Sheath status is invalid" };
  if (!HEX.test(overlay_color)) return { error: "Overlay color must be a hex value" };
  if ("error" in route) return route;
  if (route.length < 2) return { error: "A fiber route needs at least two map points" };
  return {
    value: {
      cable_id,
      name,
      fiber_count,
      fiber_counts,
      cable_type: cable_type || "SMF OS2",
      status,
      overlay_color,
      from_location_id,
      to_location_id,
      route,
      pole_ids,
      notes,
    },
  };
}

export function parseFiberBody(body: Record<string, unknown>): { error: string } | { value: FiberInput } {
  const origin_location_id = asInt(body.origin_location_id);
  const origin_rack = asText(body.origin_rack, 40);
  const origin_panel = asText(body.origin_panel, 40);
  const origin_patch = asText(body.origin_patch, 40);
  const fiber_type = asText(body.fiber_type, 40) || "SMF OS2";
  const connector_type = asText(body.connector_type, 80) || DEFAULT_CONNECTOR;
  const status = asText(body.status, 20) || "Spare";
  if (origin_location_id == null) return { error: "Origin location is required" };
  if (!origin_rack || !origin_panel || !origin_patch) {
    return { error: "Origin rack, panel, and patch position are required" };
  }
  if (!FIBER_TYPES.includes(fiber_type as (typeof FIBER_TYPES)[number])) return { error: "Fiber type is invalid" };
  if (!connector_type) return { error: "Connector type is required" };
  if (!FIBER_STATUSES.includes(status as (typeof FIBER_STATUSES)[number])) return { error: "Status is invalid" };

  const sheath_id = body.sheath_id == null || body.sheath_id === "" ? null : asInt(body.sheath_id);
  const sheath_fiber_number =
    body.sheath_fiber_number == null || body.sheath_fiber_number === "" ? null : asInt(body.sheath_fiber_number);
  if (sheath_fiber_number != null && (sheath_fiber_number < 1 || sheath_fiber_number > 864)) {
    return { error: "Sheath fiber number is invalid" };
  }
  const term_location_id =
    body.term_location_id == null || body.term_location_id === "" ? null : asInt(body.term_location_id);
  const term_sheath_fiber_number =
    body.term_sheath_fiber_number == null || body.term_sheath_fiber_number === ""
      ? null
      : asInt(body.term_sheath_fiber_number);

  return {
    value: {
      circuit_id: asText(body.circuit_id, 80),
      customer_id: asText(body.customer_id, 80),
      fiber_type,
      connector_type,
      status,
      notes: asText(body.notes, 2000),
      origin_location_id,
      origin_rack,
      origin_panel,
      origin_patch,
      sheath_id,
      sheath_fiber_number,
      term_location_id,
      term_rack: asOptionalText(body.term_rack, 40),
      term_panel: asOptionalText(body.term_panel, 40),
      term_patch: asOptionalText(body.term_patch, 40),
      term_sheath_fiber_number,
      path_hops: parsePathHops(body.path_hops),
      circuit_type: asOptionalText(body.circuit_type, 80),
      circuit_speed: asOptionalText(body.circuit_speed, 40),
      services: normalizeServices(body.services),
    },
  };
}

function parsePathHops(value: unknown): { location_id: number; rack: string; panel: string; patch: string }[] {
  if (value == null || value === "") return [];
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const hop = item as Record<string, unknown>;
    const location_id = asInt(hop.location_id);
    const rack = asText(hop.rack, 40);
    const panel = asText(hop.panel, 40);
    const patch = asText(hop.patch, 40);
    if (location_id == null || !rack || !panel || !patch) return [];
    return [{ location_id, rack, panel, patch }];
  });
}

export function parsePanelBody(body: Record<string, unknown>): { error: string } | { value: PanelInput } {
  const location_id = asInt(body.location_id);
  const rack = asText(body.rack, 40);
  const panel = asText(body.panel, 40);
  const port_count = asInt(body.port_count);
  const connector_type = asText(body.connector_type, 80) || DEFAULT_CONNECTOR;
  if (location_id == null) return { error: "Panel location is required" };
  if (!rack || !panel) return { error: "Rack and panel are required" };
  if (port_count == null || port_count < 1 || port_count > 288) return { error: "Panel size must be between 1 and 288 ports" };
  if (!connector_type) return { error: "Connector type is required" };
  return { value: { location_id, rack, panel, port_count, connector_type, notes: asText(body.notes, 2000), fiber_destination: asText(body.fiber_destination, 2000) } };
}

export function parsePanelTieBody(body: Record<string, unknown>): { error: string } | { value: PanelTieInput } {
  const sheath_id = body.sheath_id == null || body.sheath_id === "" ? null : asInt(body.sheath_id);
  const a_panel_id = asInt(body.a_panel_id);
  const b_panel_id = asInt(body.b_panel_id);
  const a_start_port = asInt(body.a_start_port) ?? 1;
  const b_start_port = asInt(body.b_start_port) ?? 1;
  const sheath_start_fiber = asInt(body.sheath_start_fiber) ?? 1;
  const port_count = asInt(body.port_count);
  const fiber_counts = normalizeFiberCounts(body.fiber_counts, asInt(body.fiber_count) ?? 0);
  const fiber_count = totalFiberCount(fiber_counts);
  const direction = asText(body.direction, 120);
  if (body.sheath_id != null && body.sheath_id !== "" && sheath_id == null) return { error: "Sheath is invalid" };
  if (a_panel_id == null || b_panel_id == null) return { error: "Both patch panels are required" };
  if (a_start_port < 1 || b_start_port < 1) return { error: "Start ports must be 1 or higher" };
  if (sheath_start_fiber < 1) return { error: "Start fiber must be 1 or higher" };
  if (port_count == null || port_count < 1 || port_count > 288) {
    return { error: "Tied port count must be between 1 and 288" };
  }
  if (fiber_counts.some((count) => count < 1 || count > 864)) {
    return { error: "Each fiber count must be between 1 and 864" };
  }
  if (fiber_count < 1 || fiber_count > 3456) {
    return { error: "Total fiber count must be between 1 and 3456" };
  }
  if (!direction) return { error: "Route direction is required" };
  return {
    value: {
      sheath_id,
      a_panel_id,
      b_panel_id,
      a_start_port,
      b_start_port,
      sheath_start_fiber,
      port_count,
      fiber_count,
      fiber_counts,
      direction,
      notes: asText(body.notes, 2000),
    },
  };
}

export function parseSplitterBody(body: Record<string, unknown>): { error: string } | { value: SplitterInput } {
  const splitter_id = asText(body.splitter_id, 80);
  const size = asText(body.size, 20);
  const host_location_id = asInt(body.host_location_id);
  if (!splitter_id) return { error: "PON splitter ID is required" };
  if (!size) return { error: "PON splitter size is required" };
  if (!SPLITTER_SIZES.includes(size as (typeof SPLITTER_SIZES)[number]) && !/^\d+x\d+$/.test(size)) {
    return { error: "PON splitter size must be a ratio such as 1x32" };
  }
  if (splitterOutputCount(size) < 1) return { error: "PON splitter size must include an output port count" };
  if (host_location_id == null) return { error: "Host location is required" };
  const feeder_sheath_id = body.feeder_sheath_id == null || body.feeder_sheath_id === "" ? null : asInt(body.feeder_sheath_id);
  const feeder_fiber_number =
    body.feeder_fiber_number == null || body.feeder_fiber_number === "" ? null : asInt(body.feeder_fiber_number);
  if (feeder_fiber_number != null && (feeder_fiber_number < 1 || feeder_fiber_number > 864)) {
    return { error: "Feeder fiber number is invalid" };
  }
  const feed_from_location_id =
    body.feed_from_location_id == null || body.feed_from_location_id === "" ? null : asInt(body.feed_from_location_id);
  if (body.feed_from_location_id != null && body.feed_from_location_id !== "" && feed_from_location_id == null) {
    return { error: "Feeds-from location is invalid" };
  }
  const calixField = (value: unknown, label: string): string | { error: string } => {
    const text = asText(value, 40);
    if (text && !/^[A-Za-z0-9][A-Za-z0-9 ._\/-]{0,39}$/.test(text)) {
      return { error: `${label} can use letters, numbers, spaces, dots, slashes, or hyphens` };
    }
    return text;
  };
  const calix_shelf = calixField(body.calix_shelf, "Calix shelf");
  if (typeof calix_shelf !== "string") return calix_shelf;
  const calix_card = calixField(body.calix_card, "Calix card");
  if (typeof calix_card !== "string") return calix_card;
  const calix_port = calixField(body.calix_port, "Calix port");
  if (typeof calix_port !== "string") return calix_port;
  return {
    value: {
      splitter_id,
      name: asText(body.name, 160),
      size,
      host_location_id,
      rack: asText(body.rack, 40),
      panel: asText(body.panel, 40),
      slot: asText(body.slot, 40),
      feeder_sheath_id,
      feeder_fiber_number,
      feed_from_location_id,
      feed_from_custom: asText(body.feed_from_custom, 120),
      calix_shelf,
      calix_card,
      calix_port,
      port_labels: normalizePortLabels(body.port_labels, size),
      notes: asText(body.notes, 2000),
    },
  };
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 1_000_000) return null;
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}
