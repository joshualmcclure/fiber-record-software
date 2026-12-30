import { readFile } from "node:fs/promises";
import { execSql, sql } from "./db";
import type { FiberRecord, FiberView, LatLng, Location, PanelPortFiber, PanelTie, PatchPanel, Pole, PortJumper, Sheath, Splitter } from "./types";
import { fiberOnPort, padPort, sheathConnectsLocations, tiedEndForPort } from "./panelTies";
import { normalizeFiberCounts } from "./fiberCounts";
import { normalizePortLabels } from "./splitterPorts";
import { normalizeServices, normalizeSiteType } from "./types";
import { deleteCircuitAttachments, renameCircuitAttachments } from "./circuitAttachmentStore";

function parseRoute(value: unknown): LatLng[] {
  if (Array.isArray(value)) {
    return value
      .filter((point): point is [number, number] => Array.isArray(point) && point.length >= 2)
      .map((point) => [Number(point[0]), Number(point[1])] as LatLng)
      .filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]));
  }
  if (typeof value === "string") {
    try {
      return parseRoute(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return [];
}

function parseIdList(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map((item) => Number(item)).filter((item) => Number.isInteger(item));
  }
  if (typeof value === "string") {
    try {
      return parseIdList(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return [];
}

function mapPole(row: Pole): Pole {
  return {
    ...row,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  };
}

function mapLocation(row: Location): Location {
  return {
    ...row,
    site_type: normalizeSiteType(row.site_type),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    asset_id: row.asset_id ?? "",
    mount_type: row.mount_type ?? "",
    pole_id: row.pole_id == null ? null : Number(row.pole_id),
    pole_number: row.pole_number ?? null,
    capacity: row.capacity == null ? null : Number(row.capacity),
    splitter_slots: row.splitter_slots == null ? null : Number(row.splitter_slots),
  };
}

function mapSheath(row: Sheath): Sheath {
  return {
    ...row,
    fiber_count: Number(row.fiber_count),
    fiber_counts: normalizeFiberCounts(row.fiber_counts, Number(row.fiber_count)),
    from_location_id: row.from_location_id == null ? null : Number(row.from_location_id),
    to_location_id: row.to_location_id == null ? null : Number(row.to_location_id),
    route: parseRoute(row.route),
    pole_ids: parseIdList(row.pole_ids),
  };
}

const LOCATION_SELECT = `
  select l.*, p.pole_number
  from locations l
  left join poles p on p.id = l.pole_id
`;

function mapFiber(row: FiberView): FiberView {
  return {
    ...row,
    origin_location_id: Number(row.origin_location_id),
    sheath_id: row.sheath_id == null ? null : Number(row.sheath_id),
    sheath_fiber_number: row.sheath_fiber_number == null ? null : Number(row.sheath_fiber_number),
    term_location_id: row.term_location_id == null ? null : Number(row.term_location_id),
    term_sheath_fiber_number:
      row.term_sheath_fiber_number == null ? null : Number(row.term_sheath_fiber_number),
    path_hops: parsePathHops(row.path_hops),
    path_id: row.path_id == null ? null : Number(row.path_id),
    path_label: row.path_label || row.circuit_id || "",
    circuit_type: row.circuit_type?.trim() || null,
    circuit_speed: row.circuit_speed?.trim() || null,
    services: normalizeServices(row.services),
  };
}

function parsePathHops(value: unknown): FiberView["path_hops"] {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const hop = item as { location_id?: unknown; rack?: unknown; panel?: unknown; patch?: unknown };
    const location_id = Number(hop.location_id);
    const rack = String(hop.rack ?? "").trim();
    const panel = String(hop.panel ?? "").trim();
    const patch = String(hop.patch ?? "").trim();
    if (!Number.isInteger(location_id) || !rack || !panel || !patch) return [];
    return [{ location_id, rack, panel, patch }];
  });
}

const FIBER_SELECT = `
  select f.*,
    ol.name as origin_location_name,
    tl.name as term_location_name,
    s.cable_id,
    s.name as sheath_name,
    cp.label as path_label,
    coalesce(nullif(cp.circuit_type, ''), f.circuit_type) as circuit_type,
    coalesce(nullif(cp.circuit_speed, ''), f.circuit_speed) as circuit_speed,
    case
      when cp.id is not null and cp.services is not null and cp.services <> '[]'::jsonb then cp.services
      else coalesce(f.services, '[]'::jsonb)
    end as services
  from fiber_records f
  left join circuit_paths cp on cp.id = f.path_id
  join locations ol on ol.id = f.origin_location_id
  left join locations tl on tl.id = f.term_location_id
  left join sheaths s on s.id = f.sheath_id
`;

export type LocationInput = {
  name: string;
  site_type: string;
  address: string;
  latitude: number;
  longitude: number;
  notes: string;
  asset_id: string;
  mount_type: string;
  pole_id: number | null;
  capacity: number | null;
  splitter_slots: number | null;
};

export async function listLocations(): Promise<Location[]> {
  const rows = await sql<Location>(`${LOCATION_SELECT} order by l.name`);
  return rows.map(mapLocation);
}

export async function getLocation(id: number): Promise<Location | null> {
  const rows = await sql<Location>(`${LOCATION_SELECT} where l.id = $1`, [id]);
  return rows[0] ? mapLocation(rows[0]) : null;
}

export async function createLocation(input: LocationInput): Promise<Location> {
  const rows = await sql<{ id: number }>(
    `insert into locations
      (name, site_type, address, latitude, longitude, notes, asset_id, mount_type, pole_id, capacity, splitter_slots)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [
      input.name,
      input.site_type,
      input.address,
      input.latitude,
      input.longitude,
      input.notes,
      input.asset_id,
      input.mount_type,
      input.pole_id,
      input.capacity,
      input.splitter_slots,
    ],
  );
  const created = await getLocation(Number(rows[0].id));
  if (!created) throw new Error("Location was not created");
  return created;
}

export async function updateLocation(id: number, input: LocationInput): Promise<Location | null> {
  const rows = await sql<{ id: number }>(
    `update locations
     set name = $2, site_type = $3, address = $4, latitude = $5, longitude = $6, notes = $7,
         asset_id = $8, mount_type = $9, pole_id = $10, capacity = $11, splitter_slots = $12, updated_at = now()
     where id = $1 returning id`,
    [
      id,
      input.name,
      input.site_type,
      input.address,
      input.latitude,
      input.longitude,
      input.notes,
      input.asset_id,
      input.mount_type,
      input.pole_id,
      input.capacity,
      input.splitter_slots,
    ],
  );
  if (!rows[0]) return null;
  return getLocation(id);
}

export async function deleteLocation(id: number): Promise<"deleted" | "in_use" | "missing"> {
  const location = await getLocation(id);
  if (!location) return "missing";
  if (location.is_sample) {
    await sql(
      `delete from fiber_records
       where is_sample = true and (origin_location_id = $1 or term_location_id = $1)`,
      [id],
    );
    await sql("delete from splitters where is_sample = true and host_location_id = $1", [id]);
    await sql("delete from patch_panels where is_sample = true and location_id = $1", [id]);
  }
  const used = await sql<{ n: string }>(
    `select count(*)::text as n from fiber_records
     where origin_location_id = $1 or term_location_id = $1`,
    [id],
  );
  if (Number(used[0]?.n ?? 0) > 0) return "in_use";
  const rows = await sql<{ id: number }>("delete from locations where id = $1 returning id", [id]);
  return rows[0] ? "deleted" : "missing";
}

export async function listSheaths(): Promise<Sheath[]> {
  const rows = await sql<Sheath>("select * from sheaths order by cable_id");
  return rows.map(mapSheath);
}

export async function getSheath(id: number): Promise<Sheath | null> {
  const rows = await sql<Sheath>("select * from sheaths where id = $1", [id]);
  return rows[0] ? mapSheath(rows[0]) : null;
}

export async function createSheath(input: {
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
}): Promise<Sheath> {
  const rows = await sql<Sheath>(
    `insert into sheaths
      (cable_id, name, fiber_count, fiber_counts, cable_type, status, overlay_color, from_location_id, to_location_id, route, pole_ids, notes)
     values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12)
     returning *`,
    [
      input.cable_id,
      input.name,
      input.fiber_count,
      JSON.stringify(input.fiber_counts),
      input.cable_type,
      input.status,
      input.overlay_color,
      input.from_location_id,
      input.to_location_id,
      JSON.stringify(input.route),
      JSON.stringify(input.pole_ids),
      input.notes,
    ],
  );
  return mapSheath(rows[0]);
}

export async function updateSheath(
  id: number,
  input: {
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
  },
): Promise<Sheath | null> {
  const rows = await sql<Sheath>(
    `update sheaths set
      cable_id = $2, name = $3, fiber_count = $4, fiber_counts = $5::jsonb, cable_type = $6, status = $7, overlay_color = $8,
      from_location_id = $9, to_location_id = $10, route = $11::jsonb, pole_ids = $12::jsonb, notes = $13, updated_at = now()
     where id = $1 returning *`,
    [
      id,
      input.cable_id,
      input.name,
      input.fiber_count,
      JSON.stringify(input.fiber_counts),
      input.cable_type,
      input.status,
      input.overlay_color,
      input.from_location_id,
      input.to_location_id,
      JSON.stringify(input.route),
      JSON.stringify(input.pole_ids),
      input.notes,
    ],
  );
  return rows[0] ? mapSheath(rows[0]) : null;
}

export async function deleteSheath(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from sheaths where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

export async function listFibers(): Promise<FiberView[]> {
  const rows = await sql<FiberView>(`${FIBER_SELECT} order by f.id`);
  return rows.map(mapFiber);
}

export async function getFiber(id: number): Promise<FiberView | null> {
  const rows = await sql<FiberView>(`${FIBER_SELECT} where f.id = $1`, [id]);
  return rows[0] ? mapFiber(rows[0]) : null;
}

export type FiberInput = {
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
  path_hops?: { location_id: number; rack: string; panel: string; patch: string }[];
  circuit_type?: string | null;
  circuit_speed?: string | null;
  services?: string[];
};

export async function createFiber(input: FiberInput): Promise<FiberView> {
  const rows = await sql<FiberRecord>(
    `insert into fiber_records (
      circuit_id, customer_id, fiber_type, connector_type, status, notes,
      origin_location_id, origin_rack, origin_panel, origin_patch,
      sheath_id, sheath_fiber_number,
      term_location_id, term_rack, term_panel, term_patch, term_sheath_fiber_number, path_hops,
      circuit_type, circuit_speed, services
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20,$21::jsonb)
    returning id`,
    [
      input.circuit_id,
      input.customer_id,
      input.fiber_type,
      input.connector_type,
      input.status,
      input.notes,
      input.origin_location_id,
      input.origin_rack,
      input.origin_panel,
      input.origin_patch,
      input.sheath_id,
      input.sheath_fiber_number,
      input.term_location_id,
      input.term_rack,
      input.term_panel,
      input.term_patch,
      input.term_sheath_fiber_number,
      JSON.stringify(input.path_hops ?? []),
      input.circuit_type?.trim() || null,
      input.circuit_speed?.trim() || null,
      JSON.stringify(normalizeServices(input.services)),
    ],
  );
  const created = await getFiber(Number(rows[0].id));
  if (!created) throw new Error("Fiber record was not created");
  await syncPortFibersFromFiber(created);
  const pathId = await ensureFiberPath(created.id, input.circuit_id);
  await setPathDetails(pathId, { circuit_type: input.circuit_type ?? null, circuit_speed: input.circuit_speed ?? null, services: input.services ?? [] });
  return (await getFiber(created.id)) ?? created;
}

export async function updateFiber(id: number, input: FiberInput): Promise<FiberView | null> {
  const rows = await sql<{ id: number }>(
    `update fiber_records set
      circuit_id = $2, customer_id = $3, fiber_type = $4, connector_type = $5, status = $6, notes = $7,
      origin_location_id = $8, origin_rack = $9, origin_panel = $10, origin_patch = $11,
      sheath_id = $12, sheath_fiber_number = $13,
      term_location_id = $14, term_rack = $15, term_panel = $16, term_patch = $17,
      term_sheath_fiber_number = $18, path_hops = $19::jsonb,
      circuit_type = $20, circuit_speed = $21, services = $22::jsonb, updated_at = now()
     where id = $1 returning id`,
    [
      id,
      input.circuit_id,
      input.customer_id,
      input.fiber_type,
      input.connector_type,
      input.status,
      input.notes,
      input.origin_location_id,
      input.origin_rack,
      input.origin_panel,
      input.origin_patch,
      input.sheath_id,
      input.sheath_fiber_number,
      input.term_location_id,
      input.term_rack,
      input.term_panel,
      input.term_patch,
      input.term_sheath_fiber_number,
      JSON.stringify(input.path_hops ?? []),
      input.circuit_type?.trim() || null,
      input.circuit_speed?.trim() || null,
      JSON.stringify(normalizeServices(input.services)),
    ],
  );
  if (!rows[0]) return null;
  const updated = await getFiber(id);
  if (updated) {
    await syncPortFibersFromFiber(updated);
    const pathId = await ensureFiberPath(updated.id, input.circuit_id);
    await setPathDetails(pathId, { circuit_type: input.circuit_type ?? null, circuit_speed: input.circuit_speed ?? null, services: input.services ?? [] });
    return (await getFiber(id)) ?? updated;
  }
  return updated;
}

async function syncPortFibersFromFiber(fiber: FiberView): Promise<void> {
  const panels = await listPanels();
  const ends = [
    {
      locationId: fiber.origin_location_id,
      rack: fiber.origin_rack,
      panel: fiber.origin_panel,
      patch: fiber.origin_patch,
      fiberNumber: fiber.sheath_fiber_number,
    },
    {
      locationId: fiber.term_location_id,
      rack: fiber.term_rack,
      panel: fiber.term_panel,
      patch: fiber.term_patch,
      fiberNumber: fiber.term_sheath_fiber_number ?? fiber.sheath_fiber_number,
    },
  ];
  for (const end of ends) {
    if (end.locationId == null || !end.rack || !end.panel || !end.patch || end.fiberNumber == null) continue;
    if (!/^\d+$/.test(end.patch)) continue;
    const panel = panels.find(
      (item) => item.location_id === end.locationId && item.rack === end.rack && item.panel === end.panel,
    );
    if (!panel) continue;
    await sql(
      `insert into panel_port_fibers (panel_id, port, sheath_id, sheath_fiber_number)
       values ($1, $2, $3, $4)
       on conflict (panel_id, port)
       do update set sheath_id = excluded.sheath_id, sheath_fiber_number = excluded.sheath_fiber_number, updated_at = now()`,
      [panel.id, Number(end.patch), fiber.sheath_id, end.fiberNumber],
    );
  }
}

export async function deleteFiber(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from fiber_records where id = $1 returning id", [id]);
  if (rows[0]) await deleteCircuitAttachments(`id:${id}`);
  return Boolean(rows[0]);
}

export async function deleteCircuitByLabel(label: string): Promise<{ fibers: number; jumpers: number }> {
  const needle = label.trim();
  if (!needle) return { fibers: 0, jumpers: 0 };
  const fibers = await listFibers();
  const jumpers = await listPortJumpers();
  let fiberCount = 0;
  let jumperCount = 0;
  for (const fiber of fibers) {
    const fiberLabel = (fiber.path_label || fiber.circuit_id || "").trim();
    if (fiberLabel.toLowerCase() !== needle.toLowerCase()) continue;
    if (await deleteFiber(fiber.id)) fiberCount += 1;
  }
  for (const jumper of jumpers) {
    if (jumper.path_label.trim().toLowerCase() !== needle.toLowerCase()) continue;
    if (await deletePortJumper(jumper.id)) jumperCount += 1;
  }
  if (fiberCount > 0 || jumperCount > 0) await deleteCircuitAttachments(needle);
  return { fibers: fiberCount, jumpers: jumperCount };
}

export async function samplePresent(): Promise<boolean> {
  const rows = await sql<{ n: string }>(
    "select count(*)::text as n from locations where is_sample = true",
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function listPoles(): Promise<Pole[]> {
  const rows = await sql<Pole>("select * from poles order by pole_number");
  return rows.map(mapPole);
}

export async function getPole(id: number): Promise<Pole | null> {
  const rows = await sql<Pole>("select * from poles where id = $1", [id]);
  return rows[0] ? mapPole(rows[0]) : null;
}

export type PoleInput = {
  pole_number: string;
  latitude: number;
  longitude: number;
  address: string;
  owner: string;
  pole_class: string;
  notes: string;
};

export async function createPole(input: PoleInput): Promise<Pole> {
  const rows = await sql<Pole>(
    `insert into poles (pole_number, latitude, longitude, address, owner, pole_class, notes)
     values ($1, $2, $3, $4, $5, $6, $7) returning *`,
    [input.pole_number, input.latitude, input.longitude, input.address, input.owner, input.pole_class, input.notes],
  );
  return mapPole(rows[0]);
}

export async function updatePole(id: number, input: PoleInput): Promise<Pole | null> {
  const rows = await sql<Pole>(
    `update poles
     set pole_number = $2, latitude = $3, longitude = $4, address = $5, owner = $6, pole_class = $7, notes = $8, updated_at = now()
     where id = $1 returning *`,
    [id, input.pole_number, input.latitude, input.longitude, input.address, input.owner, input.pole_class, input.notes],
  );
  return rows[0] ? mapPole(rows[0]) : null;
}

export async function deletePole(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from poles where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

const PANEL_SELECT = `
  select p.*, l.name as location_name
  from patch_panels p
  join locations l on l.id = p.location_id
`;

const SPLITTER_SELECT = `
  select s.*,
    l.name as host_location_name,
    l.site_type as host_site_type,
    sh.cable_id as feeder_cable_id,
    fl.name as feed_from_location_name
  from splitters s
  join locations l on l.id = s.host_location_id
  left join sheaths sh on sh.id = s.feeder_sheath_id
  left join locations fl on fl.id = s.feed_from_location_id
`;

function mapPanel(row: PatchPanel): PatchPanel {
  return {
    ...row,
    location_id: Number(row.location_id),
    port_count: Number(row.port_count),
    connector_type: row.connector_type || "LC/UPC",
    notes: row.notes ?? "",
    fiber_destination: row.fiber_destination ?? "",
  };
}

function mapSplitter(row: Splitter): Splitter {
  return {
    ...row,
    host_location_id: Number(row.host_location_id),
    feeder_sheath_id: row.feeder_sheath_id == null ? null : Number(row.feeder_sheath_id),
    feeder_fiber_number: row.feeder_fiber_number == null ? null : Number(row.feeder_fiber_number),
    feed_from_location_id: row.feed_from_location_id == null ? null : Number(row.feed_from_location_id),
    feed_from_location_name: row.feed_from_location_name ?? null,
    feed_from_custom: row.feed_from_custom ?? "",
    calix_shelf: row.calix_shelf ?? "",
    calix_card: row.calix_card ?? "",
    calix_port: row.calix_port ?? "",
    port_labels: normalizePortLabels(row.port_labels, row.size),
  };
}

export type PanelInput = {
  location_id: number;
  rack: string;
  panel: string;
  port_count: number;
  connector_type: string;
  notes: string;
  fiber_destination: string;
};

export type SplitterInput = {
  splitter_id: string;
  name: string;
  size: string;
  host_location_id: number;
  rack: string;
  panel: string;
  slot: string;
  feeder_sheath_id: number | null;
  feeder_fiber_number: number | null;
  feed_from_location_id: number | null;
  feed_from_custom: string;
  calix_shelf: string;
  calix_card: string;
  calix_port: string;
  port_labels: string[];
  notes: string;
};

export type PanelTieInput = {
  sheath_id: number | null;
  a_panel_id: number;
  b_panel_id: number;
  a_start_port: number;
  b_start_port: number;
  sheath_start_fiber: number;
  port_count: number;
  fiber_count: number;
  fiber_counts: number[];
  direction: string;
  notes: string;
};

const PANEL_TIE_SELECT = `
  select t.*,
    s.cable_id,
    s.name as sheath_name,
    a.location_id as a_location_id,
    b.location_id as b_location_id,
    al.name as a_location_name,
    bl.name as b_location_name,
    a.rack as a_rack,
    b.rack as b_rack,
    a.panel as a_panel,
    b.panel as b_panel,
    a.port_count as a_port_count,
    b.port_count as b_port_count
  from panel_ties t
  left join sheaths s on s.id = t.sheath_id
  join patch_panels a on a.id = t.a_panel_id
  join patch_panels b on b.id = t.b_panel_id
  join locations al on al.id = a.location_id
  join locations bl on bl.id = b.location_id
`;

function mapPanelTie(row: PanelTie): PanelTie {
  return {
    ...row,
    sheath_id: row.sheath_id == null ? null : Number(row.sheath_id),
    cable_id: row.cable_id ?? null,
    sheath_name: row.sheath_name ?? null,
    fiber_count: Number(row.fiber_count),
    fiber_counts: normalizeFiberCounts(row.fiber_counts, Number(row.fiber_count)),
    direction: row.direction ?? "",
    a_panel_id: Number(row.a_panel_id),
    b_panel_id: Number(row.b_panel_id),
    a_location_id: Number(row.a_location_id),
    b_location_id: Number(row.b_location_id),
    a_port_count: Number(row.a_port_count),
    b_port_count: Number(row.b_port_count),
    a_start_port: Number(row.a_start_port),
    b_start_port: Number(row.b_start_port),
    sheath_start_fiber: Number(row.sheath_start_fiber),
    port_count: Number(row.port_count),
  };
}

export async function listPanels(): Promise<PatchPanel[]> {
  const rows = await sql<PatchPanel>(`${PANEL_SELECT} order by l.name, p.rack, p.panel`);
  return rows.map(mapPanel);
}

export async function getPanel(id: number): Promise<PatchPanel | null> {
  const rows = await sql<PatchPanel>(`${PANEL_SELECT} where p.id = $1`, [id]);
  return rows[0] ? mapPanel(rows[0]) : null;
}

export async function upsertPanel(input: PanelInput): Promise<PatchPanel> {
  const rows = await sql<{ id: number }>(
    `insert into patch_panels (location_id, rack, panel, port_count, connector_type, notes, fiber_destination)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (location_id, rack, panel)
     do update set port_count = excluded.port_count, connector_type = excluded.connector_type, notes = excluded.notes, fiber_destination = excluded.fiber_destination, updated_at = now()
     returning id`,
    [input.location_id, input.rack, input.panel, input.port_count, input.connector_type, input.notes, input.fiber_destination],
  );
  const saved = await getPanel(Number(rows[0].id));
  if (!saved) throw new Error("Patch panel was not saved");
  return saved;
}

export async function updatePanel(id: number, input: PanelInput): Promise<PatchPanel | null> {
  const rows = await sql<{ id: number }>(
    `update patch_panels
     set location_id = $2, rack = $3, panel = $4, port_count = $5, connector_type = $6, notes = $7, fiber_destination = $8, updated_at = now()
     where id = $1 returning id`,
    [id, input.location_id, input.rack, input.panel, input.port_count, input.connector_type, input.notes, input.fiber_destination],
  );
  if (!rows[0]) return null;
  return getPanel(id);
}

export async function deletePanel(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from patch_panels where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

export async function maxAssignedPort(locationId: number, rack: string, panel: string): Promise<number> {
  const rows = await sql<{ port: string }>(
    `select origin_patch as port from fiber_records
     where origin_location_id = $1 and origin_rack = $2 and origin_panel = $3
     union all
     select term_patch as port from fiber_records
     where term_location_id = $1 and term_rack = $2 and term_panel = $3 and term_patch is not null`,
    [locationId, rack, panel],
  );
  return rows.reduce((max, row) => {
    const value = Number(row.port);
    return Number.isInteger(value) ? Math.max(max, value) : max;
  }, 0);
}

function mapPanelPortFiber(row: PanelPortFiber): PanelPortFiber {
  return {
    ...row,
    panel_id: Number(row.panel_id),
    port: Number(row.port),
    sheath_id: row.sheath_id == null ? null : Number(row.sheath_id),
    cable_id: row.cable_id ?? null,
    sheath_fiber_number: Number(row.sheath_fiber_number),
  };
}

export async function listPanelPortFibers(): Promise<PanelPortFiber[]> {
  const rows = await sql<PanelPortFiber>(
    `select m.*, s.cable_id
     from panel_port_fibers m
     left join sheaths s on s.id = m.sheath_id
     order by m.panel_id, m.port`,
  );
  return rows.map(mapPanelPortFiber);
}

export async function savePanelPortFibers(
  panelId: number,
  sheathId: number | null,
  ports: { port: number; sheath_fiber_number: number | null }[],
): Promise<PanelPortFiber[]> {
  const panel = await getPanel(panelId);
  if (!panel) throw new Error("Patch panel was not found");
  if (sheathId != null) {
    const sheath = await getSheath(sheathId);
    if (!sheath) throw new Error("Sheath was not found");
  }

  const sheath = sheathId == null ? null : await getSheath(sheathId);
  for (const item of ports) {
    if (!Number.isInteger(item.port) || item.port < 1 || item.port > panel.port_count) {
      throw new Error(`Port ${item.port} is outside this panel`);
    }
    if (item.sheath_fiber_number == null) continue;
    if (!Number.isInteger(item.sheath_fiber_number) || item.sheath_fiber_number < 1 || item.sheath_fiber_number > 3456) {
      throw new Error("Sheath fiber number is invalid");
    }
    if (sheath && item.sheath_fiber_number > sheath.fiber_count) {
      throw new Error(`Fiber ${item.sheath_fiber_number} is outside the ${sheath.fiber_count}-fiber cable ${sheath.cable_id}`);
    }
  }

  for (const item of ports) {
    if (item.sheath_fiber_number == null) {
      await sql("delete from panel_port_fibers where panel_id = $1 and port = $2", [panelId, item.port]);
      const clearPos = String(item.port).padStart(2, "0");
      await sql(
        `update fiber_records
         set sheath_fiber_number = null, updated_at = now()
         where origin_location_id = $1 and origin_rack = $2 and origin_panel = $3
           and (origin_patch = $4 or origin_patch = $5)`,
        [panel.location_id, panel.rack, panel.panel, clearPos, String(item.port)],
      );
      await sql(
        `update fiber_records
         set term_sheath_fiber_number = null, updated_at = now()
         where term_location_id = $1 and term_rack = $2 and term_panel = $3
           and (term_patch = $4 or term_patch = $5)`,
        [panel.location_id, panel.rack, panel.panel, clearPos, String(item.port)],
      );
      continue;
    }
    await sql(
      `insert into panel_port_fibers (panel_id, port, sheath_id, sheath_fiber_number)
       values ($1, $2, $3, $4)
       on conflict (panel_id, port)
       do update set sheath_id = excluded.sheath_id, sheath_fiber_number = excluded.sheath_fiber_number, updated_at = now()`,
      [panelId, item.port, sheathId, item.sheath_fiber_number],
    );

    const pos = String(item.port).padStart(2, "0");
    await sql(
      `update fiber_records
       set sheath_id = coalesce($4, sheath_id),
           sheath_fiber_number = $5,
           updated_at = now()
       where origin_location_id = $1 and origin_rack = $2 and origin_panel = $3
         and (origin_patch = $6 or origin_patch = $7)`,
      [panel.location_id, panel.rack, panel.panel, sheathId, item.sheath_fiber_number, pos, String(item.port)],
    );
    await sql(
      `update fiber_records
       set sheath_id = coalesce($4, sheath_id),
           term_sheath_fiber_number = $5,
           updated_at = now()
       where term_location_id = $1 and term_rack = $2 and term_panel = $3
         and (term_patch = $6 or term_patch = $7)`,
      [panel.location_id, panel.rack, panel.panel, sheathId, item.sheath_fiber_number, pos, String(item.port)],
    );
  }

  return (await listPanelPortFibers()).filter((item) => item.panel_id === panelId);
}

export async function listPanelTies(): Promise<PanelTie[]> {
  const rows = await sql<PanelTie>(`${PANEL_TIE_SELECT} order by al.name, a.rack, a.panel, t.id`);
  return rows.map(mapPanelTie);
}

export async function getPanelTie(id: number): Promise<PanelTie | null> {
  const rows = await sql<PanelTie>(`${PANEL_TIE_SELECT} where t.id = $1`, [id]);
  return rows[0] ? mapPanelTie(rows[0]) : null;
}

function rangesOverlap(startA: number, countA: number, startB: number, countB: number): boolean {
  return startA < startB + countB && startB < startA + countA;
}

export async function validatePanelTie(input: PanelTieInput, ignoreId?: number): Promise<string | null> {
  const sheath = input.sheath_id == null ? null : await getSheath(input.sheath_id);
  const [panelA, panelB, ties] = await Promise.all([
    getPanel(input.a_panel_id),
    getPanel(input.b_panel_id),
    listPanelTies(),
  ]);
  if (input.sheath_id != null && !sheath) return "Sheath was not found";
  if (!panelA || !panelB) return "Both patch panels are required";
  if (panelA.id === panelB.id) return "Tie two different patch panels";
  if (panelA.location_id === panelB.location_id) return "Tied panels must be at different locations";
  if (!input.direction.trim()) return "Route direction is required";
  if (input.fiber_count < 1 || input.fiber_count > 3456) return "Total fiber count must be between 1 and 3456";
  if (sheath && !sheathConnectsLocations(sheath.from_location_id, sheath.to_location_id, panelA.location_id, panelB.location_id)) {
    return `Sheath ${sheath.cable_id} does not run between those panel locations`;
  }
  if (input.a_start_port + input.port_count - 1 > panelA.port_count) {
    return `Panel ${panelA.rack}/${panelA.panel} only has ${panelA.port_count} ports`;
  }
  if (input.b_start_port + input.port_count - 1 > panelB.port_count) {
    return `Panel ${panelB.rack}/${panelB.panel} only has ${panelB.port_count} ports`;
  }
  if (input.sheath_start_fiber + input.port_count - 1 > input.fiber_count) {
    return `This route only has ${input.fiber_count} fibers`;
  }
  if (sheath && input.fiber_count > sheath.fiber_count) {
    return `Sheath ${sheath.cable_id} only has ${sheath.fiber_count} fibers`;
  }
  if (sheath && input.sheath_start_fiber + input.port_count - 1 > sheath.fiber_count) {
    return `Sheath ${sheath.cable_id} only has ${sheath.fiber_count} fibers`;
  }

  for (const tie of ties) {
    if (ignoreId != null && tie.id === ignoreId) continue;
    const panels = [
      { id: panelA.id, start: input.a_start_port, label: `${panelA.location_name} ${panelA.rack}/${panelA.panel}` },
      { id: panelB.id, start: input.b_start_port, label: `${panelB.location_name} ${panelB.rack}/${panelB.panel}` },
    ];
    for (const panel of panels) {
      const existingStart =
        tie.a_panel_id === panel.id ? tie.a_start_port : tie.b_panel_id === panel.id ? tie.b_start_port : null;
      if (existingStart != null && rangesOverlap(panel.start, input.port_count, existingStart, tie.port_count)) {
        return `${panel.label} already has a tied port range`;
      }
    }
    if (
      input.sheath_id != null &&
      tie.sheath_id === input.sheath_id &&
      rangesOverlap(input.sheath_start_fiber, input.port_count, tie.sheath_start_fiber, tie.port_count)
    ) {
      return `Sheath ${sheath?.cable_id ?? "route"} already has a tied fiber range`;
    }
  }
  return null;
}

export async function createPanelTie(input: PanelTieInput): Promise<PanelTie> {
  const rows = await sql<{ id: number }>(
    `insert into panel_ties (
      sheath_id, a_panel_id, b_panel_id, a_start_port, b_start_port, sheath_start_fiber, port_count, fiber_count, fiber_counts, direction, notes
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11) returning id`,
    [
      input.sheath_id,
      input.a_panel_id,
      input.b_panel_id,
      input.a_start_port,
      input.b_start_port,
      input.sheath_start_fiber,
      input.port_count,
      input.fiber_count,
      JSON.stringify(input.fiber_counts),
      input.direction,
      input.notes,
    ],
  );
  const created = await getPanelTie(Number(rows[0].id));
  if (!created) throw new Error("Panel tie was not created");
  return created;
}

export async function updatePanelTie(id: number, input: PanelTieInput): Promise<PanelTie | null> {
  const rows = await sql<{ id: number }>(
    `update panel_ties set
      sheath_id = $2, a_panel_id = $3, b_panel_id = $4,
      a_start_port = $5, b_start_port = $6, sheath_start_fiber = $7,
      port_count = $8, fiber_count = $9, fiber_counts = $10::jsonb, direction = $11, notes = $12, updated_at = now()
     where id = $1 returning id`,
    [
      id,
      input.sheath_id,
      input.a_panel_id,
      input.b_panel_id,
      input.a_start_port,
      input.b_start_port,
      input.sheath_start_fiber,
      input.port_count,
      input.fiber_count,
      JSON.stringify(input.fiber_counts),
      input.direction,
      input.notes,
    ],
  );
  if (!rows[0]) return null;
  return getPanelTie(id);
}

export async function deletePanelTie(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from panel_ties where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

export async function applyPanelTieToFiber(input: FiberInput, ignoreFiberId?: number): Promise<FiberInput | { error: string }> {
  const [ties, panels, fibers] = await Promise.all([listPanelTies(), listPanels(), listFibers()]);
  const tied = tiedEndForPort(
    ties,
    panels,
    input.origin_location_id,
    input.origin_rack,
    input.origin_panel,
    input.origin_patch,
  );
  const panel = panels.find(
    (item) =>
      item.location_id === input.origin_location_id &&
      item.rack === input.origin_rack &&
      item.panel === input.origin_panel,
  );
  const portNumber = /^\d+$/.test(input.origin_patch) ? Number(input.origin_patch) : null;
  const maps = panel && portNumber != null ? await listPanelPortFibers() : [];
  const mapped = panel && portNumber != null
    ? maps.find((item) => item.panel_id === panel.id && item.port === portNumber)
    : undefined;

  if (!tied && !mapped) return input;

  const next: FiberInput = { ...input };
  if (mapped) {
    if (next.sheath_id == null && mapped.sheath_id != null) next.sheath_id = mapped.sheath_id;
    if (next.sheath_fiber_number == null) next.sheath_fiber_number = mapped.sheath_fiber_number;
  }
  if (!tied) return next;
  if (next.sheath_id == null && tied.sheathId != null) next.sheath_id = tied.sheathId;
  if (next.sheath_fiber_number == null) next.sheath_fiber_number = tied.fiberNumber;
  if (next.term_sheath_fiber_number == null) next.term_sheath_fiber_number = tied.fiberNumber;

  const termEmpty = next.term_location_id == null && !next.term_rack && !next.term_panel && !next.term_patch;
  if (termEmpty) {
    next.term_location_id = tied.farLocationId;
    next.term_rack = tied.farRack;
    next.term_panel = tied.farPanel;
    next.term_patch = tied.farPatch;
  }

  if (next.term_location_id != null && next.term_rack && next.term_panel && next.term_patch) {
    const occupied = fiberOnPort(fibers, next.term_location_id, next.term_rack, next.term_panel, next.term_patch);
    if (occupied && occupied.id !== ignoreFiberId && occupied.status !== "Spare") {
      return {
        error: `Far-end port ${tied.farLocationName} ${next.term_rack}/${next.term_panel}/${padPort(next.term_patch)} is already assigned`,
      };
    }
  }
  if (next.sheath_id != null && next.sheath_fiber_number != null) {
    const sheathUsed = fibers.find(
      (fiber) =>
        fiber.id !== ignoreFiberId &&
        fiber.sheath_id === next.sheath_id &&
        (fiber.sheath_fiber_number === next.sheath_fiber_number ||
          fiber.term_sheath_fiber_number === next.sheath_fiber_number),
    );
    if (sheathUsed) {
      return { error: `Sheath ${tied.cableId ?? "route"} fiber ${next.sheath_fiber_number} is already assigned` };
    }
  }
  return next;
}

export async function fillTiedFarEnds(): Promise<number> {
  const [fibers, ties, panels] = await Promise.all([listFibers(), listPanelTies(), listPanels()]);
  let updated = 0;
  for (const fiber of fibers) {
    if (fiber.term_location_id != null) continue;
    const tied = tiedEndForPort(ties, panels, fiber.origin_location_id, fiber.origin_rack, fiber.origin_panel, fiber.origin_patch);
    if (!tied) continue;
    const occupied = fiberOnPort(fibers, tied.farLocationId, tied.farRack, tied.farPanel, tied.farPatch);
    if (occupied && occupied.id !== fiber.id && occupied.status !== "Spare") continue;
    await sql(
      `update fiber_records set
        term_location_id = $2, term_rack = $3, term_panel = $4, term_patch = $5,
        term_sheath_fiber_number = coalesce(term_sheath_fiber_number, $6),
        sheath_id = coalesce(sheath_id, $7),
        sheath_fiber_number = coalesce(sheath_fiber_number, $6),
        updated_at = now()
       where id = $1 and term_location_id is null`,
      [fiber.id, tied.farLocationId, tied.farRack, tied.farPanel, tied.farPatch, tied.fiberNumber, tied.sheathId],
    );
    updated += 1;
  }
  return updated;
}

export async function assignTiedPorts(tieId: number): Promise<{ created: number; skipped: number }> {
  const tie = await getPanelTie(tieId);
  if (!tie) throw new Error("Panel tie was not found");
  const [panels, fibers] = await Promise.all([listPanels(), listFibers()]);
  const panelA = panels.find((panel) => panel.id === tie.a_panel_id);
  const panelB = panels.find((panel) => panel.id === tie.b_panel_id);
  if (!panelA || !panelB) throw new Error("Tied panels were not found");

  let created = 0;
  let skipped = 0;
  for (let offset = 0; offset < tie.port_count; offset += 1) {
    const aPatch = padPort(tie.a_start_port + offset);
    const bPatch = padPort(tie.b_start_port + offset);
    const fiberNumber = tie.sheath_start_fiber + offset;
    const occupiedA = fiberOnPort(fibers, panelA.location_id, panelA.rack, panelA.panel, aPatch);
    const occupiedB = fiberOnPort(fibers, panelB.location_id, panelB.rack, panelB.panel, bPatch);
    const sheathUsed = tie.sheath_id != null && fibers.some(
      (fiber) =>
        fiber.sheath_id === tie.sheath_id &&
        (fiber.sheath_fiber_number === fiberNumber || fiber.term_sheath_fiber_number === fiberNumber),
    );
    if (occupiedA || occupiedB || sheathUsed) {
      skipped += 1;
      continue;
    }
    const saved = await createFiber({
      circuit_id: "",
      customer_id: "",
      fiber_type: "SMF OS2",
      connector_type: panelA.connector_type || "LC/UPC",
      status: "Spare",
      notes: `Tied ${panelA.location_name} ${panelA.rack}/${panelA.panel}/${aPatch} to ${panelB.location_name} ${panelB.rack}/${panelB.panel}/${bPatch}`,
      origin_location_id: panelA.location_id,
      origin_rack: panelA.rack,
      origin_panel: panelA.panel,
      origin_patch: aPatch,
      sheath_id: tie.sheath_id,
      sheath_fiber_number: fiberNumber,
      term_location_id: panelB.location_id,
      term_rack: panelB.rack,
      term_panel: panelB.panel,
      term_patch: bPatch,
      term_sheath_fiber_number: fiberNumber,
    });
    fibers.push(saved);
    created += 1;
  }
  return { created, skipped };
}

export async function listSplitters(): Promise<Splitter[]> {
  const rows = await sql<Splitter>(`${SPLITTER_SELECT} order by s.splitter_id`);
  return rows.map(mapSplitter);
}

export async function getSplitter(id: number): Promise<Splitter | null> {
  const rows = await sql<Splitter>(`${SPLITTER_SELECT} where s.id = $1`, [id]);
  return rows[0] ? mapSplitter(rows[0]) : null;
}

export async function createSplitter(input: SplitterInput): Promise<Splitter> {
  const rows = await sql<{ id: number }>(
    `insert into splitters
      (splitter_id, name, size, host_location_id, rack, panel, slot, feeder_sheath_id, feeder_fiber_number, feed_from_location_id, feed_from_custom, calix_shelf, calix_card, calix_port, port_labels, notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16) returning id`,
    [
      input.splitter_id,
      input.name,
      input.size,
      input.host_location_id,
      input.rack,
      input.panel,
      input.slot,
      input.feeder_sheath_id,
      input.feeder_fiber_number,
      input.feed_from_location_id,
      input.feed_from_custom,
      input.calix_shelf,
      input.calix_card,
      input.calix_port,
      JSON.stringify(input.port_labels),
      input.notes,
    ],
  );
  const created = await getSplitter(Number(rows[0].id));
  if (!created) throw new Error("Splitter was not created");
  return created;
}

export async function updateSplitter(id: number, input: SplitterInput): Promise<Splitter | null> {
  const rows = await sql<{ id: number }>(
    `update splitters set
      splitter_id = $2, name = $3, size = $4, host_location_id = $5, rack = $6, panel = $7, slot = $8,
      feeder_sheath_id = $9, feeder_fiber_number = $10,
      feed_from_location_id = $11, feed_from_custom = $12,
      calix_shelf = $13, calix_card = $14, calix_port = $15,
      port_labels = $16::jsonb, notes = $17, updated_at = now()
     where id = $1 returning id`,
    [
      id,
      input.splitter_id,
      input.name,
      input.size,
      input.host_location_id,
      input.rack,
      input.panel,
      input.slot,
      input.feeder_sheath_id,
      input.feeder_fiber_number,
      input.feed_from_location_id,
      input.feed_from_custom,
      input.calix_shelf,
      input.calix_card,
      input.calix_port,
      JSON.stringify(input.port_labels),
      input.notes,
    ],
  );
  if (!rows[0]) return null;
  return getSplitter(id);
}

export async function deleteSplitter(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from splitters where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

export async function maxAssignedFiber(sheathId: number): Promise<number> {
  const rows = await sql<{ n: string | null }>(
    `select max(n)::text as n from (
       select sheath_fiber_number as n from fiber_records where sheath_id = $1
       union all
       select term_sheath_fiber_number as n from fiber_records where sheath_id = $1
       union all
       select feeder_fiber_number as n from splitters where feeder_sheath_id = $1
     ) assigned
     where n is not null`,
    [sheathId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function fiberExceedsSheath(sheathId: number | null, fiberNumber: number | null): Promise<string | null> {
  if (sheathId == null || fiberNumber == null) return null;
  const sheath = await getSheath(sheathId);
  if (!sheath) return "Sheath was not found";
  if (fiberNumber > sheath.fiber_count) {
    return `Fiber ${fiberNumber} is outside the ${sheath.fiber_count}-fiber cable ${sheath.cable_id}`;
  }
  return null;
}

export async function clearSampleData(): Promise<void> {
  await execSql(`
    delete from panel_ties where is_sample = true;
    delete from splitters where is_sample = true;
    delete from patch_panels where is_sample = true;
    delete from fiber_records where is_sample = true;
    delete from sheaths where is_sample = true;
    update locations
      set is_sample = false, updated_at = now()
      where is_sample = true
        and (
          exists (
            select 1 from fiber_records f
            where f.origin_location_id = locations.id or f.term_location_id = locations.id
          )
          or exists (select 1 from patch_panels p where p.location_id = locations.id)
          or exists (select 1 from splitters s where s.host_location_id = locations.id)
        );
    delete from locations where is_sample = true;
    update poles
      set is_sample = false, updated_at = now()
      where is_sample = true
        and exists (select 1 from locations l where l.pole_id = poles.id);
    delete from poles where is_sample = true;
    insert into app_meta (key, value) values ('sample_data', 'cleared')
      on conflict (key) do update set value = excluded.value;
  `);
}

async function mergeKeptLocation(keptId: number, sampleId: number): Promise<void> {
  await sql("update fiber_records set origin_location_id = $2 where origin_location_id = $1", [keptId, sampleId]);
  await sql("update fiber_records set term_location_id = $2 where term_location_id = $1", [keptId, sampleId]);
  await sql("update sheaths set from_location_id = $2 where from_location_id = $1", [keptId, sampleId]);
  await sql("update sheaths set to_location_id = $2 where to_location_id = $1", [keptId, sampleId]);
  await sql("update splitters set host_location_id = $2 where host_location_id = $1", [keptId, sampleId]);
  await sql("update splitters set feed_from_location_id = $2 where feed_from_location_id = $1", [keptId, sampleId]);
  await sql(
    `update patch_panels as kept
     set location_id = $2
     where kept.location_id = $1
       and not exists (
         select 1 from patch_panels sample
         where sample.location_id = $2 and sample.rack = kept.rack and sample.panel = kept.panel
       )`,
    [keptId, sampleId],
  );
  await sql("delete from patch_panels where location_id = $1", [keptId]);
  await sql("delete from locations where id = $1", [keptId]);
}

export async function reseedSampleData(): Promise<void> {
  const keptLocations = await sql<{ id: number; name: string }>(
    "select id, name from locations where is_sample = false",
  );
  const keptPoles = await sql<{ id: number; pole_number: string }>(
    "select id, pole_number from poles where is_sample = false",
  );
  const keptSheaths = await sql<{ id: number; cable_id: string }>(
    "select id, cable_id from sheaths where is_sample = false",
  );
  for (const location of keptLocations) {
    await sql("update locations set name = $2 where id = $1", [location.id, `__kept_location_${location.id}`]);
  }
  for (const pole of keptPoles) {
    await sql("update poles set pole_number = $2 where id = $1", [pole.id, `__kept_pole_${pole.id}`]);
  }
  for (const sheath of keptSheaths) {
    await sql("update sheaths set cable_id = $2 where id = $1", [sheath.id, `__kept_sheath_${sheath.id}`]);
  }

  const seed = await readFile("migrations/002_seed.sql", "utf8");
  const osp = await readFile("migrations/003_osp.sql", "utf8");
  const sizes = await readFile("migrations/004_sizes_splitters.sql", "utf8");
  const connectors = await readFile("migrations/005_panel_connector.sql", "utf8");
  const ponLabels = await readFile("migrations/006_pon_splitter_labels.sql", "utf8");
  const panelTies = await readFile("migrations/007_panel_ties.sql", "utf8");
  const panelTieRoutes = await readFile("migrations/008_panel_tie_route_info.sql", "utf8");
  const routeFiberCounts = await readFile("migrations/009_route_fiber_counts.sql", "utf8");
  await execSql(seed);
  await execSql(osp);
  await execSql(sizes);
  await execSql(connectors);
  await execSql(ponLabels);
  await execSql(panelTies);
  await execSql(panelTieRoutes);
  await execSql(routeFiberCounts);
  const portFibers = await readFile("migrations/010_panel_port_fibers.sql", "utf8");
  await execSql(portFibers);
  const splitterPortLabels = await readFile("migrations/011_splitter_port_labels.sql", "utf8");
  await execSql(splitterPortLabels);
  const splitterCalix = await readFile("migrations/012_splitter_calix_feeder.sql", "utf8");
  await execSql(splitterCalix);
  const panelFiberDestination = await readFile("migrations/013_panel_fiber_destination.sql", "utf8");
  await execSql(panelFiberDestination);
  const fiberPathHops = await readFile("migrations/014_fiber_path_hops.sql", "utf8");
  await execSql(fiberPathHops);
  const portJumpers = await readFile("migrations/015_port_jumpers_path_labels.sql", "utf8");
  await execSql(portJumpers);
  const circuitTypeSpeed = await readFile("migrations/016_circuit_type_speed.sql", "utf8");
  await execSql(circuitTypeSpeed);
  const circuitAttachments = await readFile("migrations/017_circuit_attachments.sql", "utf8");
  await execSql(circuitAttachments);
  const circuitServices = await readFile("migrations/018_circuit_services.sql", "utf8");
  await execSql(circuitServices);

  for (const location of keptLocations) {
    const sample = await sql<{ id: number }>(
      "select id from locations where is_sample = true and name = $1 limit 1",
      [location.name],
    );
    if (sample[0]) await mergeKeptLocation(location.id, sample[0].id);
    else await sql("update locations set name = $2 where id = $1", [location.id, location.name]);
  }
  for (const pole of keptPoles) {
    const sample = await sql<{ id: number }>(
      "select id from poles where is_sample = true and pole_number = $1 limit 1",
      [pole.pole_number],
    );
    if (sample[0]) {
      await sql("update locations set pole_id = $2 where pole_id = $1", [pole.id, sample[0].id]);
      await sql("delete from poles where id = $1", [pole.id]);
    } else {
      await sql("update poles set pole_number = $2 where id = $1", [pole.id, pole.pole_number]);
    }
  }
  for (const sheath of keptSheaths) {
    const sample = await sql<{ id: number }>(
      "select id from sheaths where is_sample = true and cable_id = $1 limit 1",
      [sheath.cable_id],
    );
    if (sample[0]) {
      await sql("update fiber_records set sheath_id = $2 where sheath_id = $1", [sheath.id, sample[0].id]);
      await sql("update splitters set feeder_sheath_id = $2 where feeder_sheath_id = $1", [sheath.id, sample[0].id]);
      await sql("update panel_ties set sheath_id = $2 where sheath_id = $1", [sheath.id, sample[0].id]);
      await sql("delete from sheaths where id = $1", [sheath.id]);
    } else {
      await sql("update sheaths set cable_id = $2 where id = $1", [sheath.id, sheath.cable_id]);
    }
  }
}

export async function findLocationByName(name: string): Promise<Location | null> {
  const rows = await sql<Location>(`${LOCATION_SELECT} where lower(l.name) = lower($1) limit 1`, [name]);
  return rows[0] ? mapLocation(rows[0]) : null;
}

export async function findSheathByCableId(cableId: string): Promise<Sheath | null> {
  const rows = await sql<Sheath>("select * from sheaths where lower(cable_id) = lower($1) limit 1", [cableId]);
  return rows[0] ? mapSheath(rows[0]) : null;
}

const JUMPER_SELECT = `
  select j.*,
    l.name as location_name,
    a.rack as a_rack, a.panel as a_panel,
    b.rack as b_rack, b.panel as b_panel,
    cp.label as path_label
  from port_jumpers j
  join locations l on l.id = j.location_id
  join patch_panels a on a.id = j.a_panel_id
  join patch_panels b on b.id = j.b_panel_id
  left join circuit_paths cp on cp.id = j.path_id
`;

function mapJumper(row: PortJumper): PortJumper {
  return {
    ...row,
    location_id: Number(row.location_id),
    a_panel_id: Number(row.a_panel_id),
    b_panel_id: Number(row.b_panel_id),
    a_port: Number(row.a_port),
    b_port: Number(row.b_port),
    length_feet: row.length_feet == null ? null : Number(row.length_feet),
    path_id: row.path_id == null ? null : Number(row.path_id),
    path_label: row.path_label ?? "",
  };
}

export async function listPortJumpers(): Promise<PortJumper[]> {
  const rows = await sql<PortJumper>(`${JUMPER_SELECT} order by l.name, a.rack, a.panel, j.a_port`);
  return rows.map(mapJumper);
}

export async function getPortJumper(id: number): Promise<PortJumper | null> {
  const rows = await sql<PortJumper>(`${JUMPER_SELECT} where j.id = $1`, [id]);
  return rows[0] ? mapJumper(rows[0]) : null;
}

export async function ensureFiberPath(fiberId: number, label: string): Promise<number> {
  const fiber = await sql<{ path_id: number | null }>("select path_id from fiber_records where id = $1", [fiberId]);
  const pathId = fiber[0]?.path_id == null ? null : Number(fiber[0].path_id);
  if (pathId) {
    await setPathLabel(pathId, label);
    return pathId;
  }
  const created = await sql<{ id: number }>("insert into circuit_paths (label) values ($1) returning id", [label]);
  await sql("update fiber_records set path_id = $2 where id = $1", [fiberId, created[0].id]);
  return Number(created[0].id);
}

export async function setPathLabel(pathId: number, label: string): Promise<void> {
  const current = await sql<{ label: string }>("select label from circuit_paths where id = $1", [pathId]);
  const previous = current[0]?.label?.trim() ?? "";
  const fiberIds = previous
    ? []
    : (await sql<{ id: number }>("select id from fiber_records where path_id = $1", [pathId])).map((row) => Number(row.id));
  await sql("update circuit_paths set label = $2, updated_at = now() where id = $1", [pathId, label]);
  await sql("update fiber_records set circuit_id = $2, updated_at = now() where path_id = $1", [pathId, label]);
  if (previous && previous !== label.trim()) await renameCircuitAttachments(previous, label);
  if (!previous && label.trim()) {
    for (const fiberId of fiberIds) await renameCircuitAttachments(`id:${fiberId}`, label);
  }
}

export async function setPathDetails(
  pathId: number,
  details: { circuit_type?: string | null; circuit_speed?: string | null; services?: string[] },
): Promise<void> {
  const circuitType = details.circuit_type?.trim() || null;
  const circuitSpeed = details.circuit_speed?.trim() || null;
  const services = JSON.stringify(normalizeServices(details.services));
  await sql(
    "update circuit_paths set circuit_type = $2, circuit_speed = $3, services = $4::jsonb, updated_at = now() where id = $1",
    [pathId, circuitType, circuitSpeed, services],
  );
  await sql(
    "update fiber_records set circuit_type = $2, circuit_speed = $3, services = $4::jsonb, updated_at = now() where path_id = $1",
    [pathId, circuitType, circuitSpeed, services],
  );
}

export async function mergePaths(keepPathId: number, dropPathId: number, label: string): Promise<void> {
  if (keepPathId === dropPathId) {
    await setPathLabel(keepPathId, label);
    return;
  }
  await sql("update fiber_records set path_id = $2 where path_id = $1", [dropPathId, keepPathId]);
  await sql("update port_jumpers set path_id = $2 where path_id = $1", [dropPathId, keepPathId]);
  await setPathLabel(keepPathId, label);
  await sql("delete from circuit_paths where id = $1", [dropPathId]);
}

export type JumperInput = {
  a_panel_id: number;
  a_port: number;
  b_panel_id: number;
  b_port: number;
  connector_type: string;
  length_feet: number | null;
  notes: string;
  keep_label?: string;
  replace?: boolean;
};

export async function jumperOnPort(panelId: number, port: number, ignoreId?: number): Promise<PortJumper | null> {
  const rows = await sql<PortJumper>(
    `${JUMPER_SELECT} where ((j.a_panel_id = $1 and j.a_port = $2) or (j.b_panel_id = $1 and j.b_port = $2)) and ($3::int is null or j.id <> $3) limit 1`,
    [panelId, port, ignoreId ?? null],
  );
  return rows[0] ? mapJumper(rows[0]) : null;
}

export async function validateJumper(input: JumperInput, ignoreId?: number): Promise<string | null> {
  const [panelA, panelB] = await Promise.all([getPanel(input.a_panel_id), getPanel(input.b_panel_id)]);
  if (!panelA || !panelB) return "Both ports need a patch panel";
  if (panelA.location_id !== panelB.location_id) return "A jumper can only tie ports at the same location";
  if (input.a_panel_id === input.b_panel_id && input.a_port === input.b_port) return "A port cannot be jumpered to itself";
  if (input.a_port < 1 || input.a_port > panelA.port_count || input.b_port < 1 || input.b_port > panelB.port_count) {
    return "That port is outside the panel size";
  }
  const takenA = await jumperOnPort(input.a_panel_id, input.a_port, ignoreId);
  const takenB = await jumperOnPort(input.b_panel_id, input.b_port, ignoreId);
  if ((takenA || takenB) && !input.replace) return "One of those ports is already jumpered. Replace the existing jumper to continue.";
  return null;
}

async function pathForPort(panelId: number, port: number): Promise<{ pathId: number | null; label: string }> {
  const panel = await getPanel(panelId);
  if (!panel) return { pathId: null, label: "" };
  const fibers = await listFibers();
  const fiber = fibers.find((item) => {
    const ports = [
      item.origin_location_id === panel.location_id && item.origin_rack === panel.rack && item.origin_panel === panel.panel
        ? Number(item.origin_patch)
        : null,
      item.term_location_id === panel.location_id && item.term_rack === panel.rack && item.term_panel === panel.panel
        ? Number(item.term_patch)
        : null,
      ...(item.path_hops ?? [])
        .filter((hop) => hop.location_id === panel.location_id && hop.rack === panel.rack && hop.panel === panel.panel)
        .map((hop) => Number(hop.patch)),
    ];
    return ports.includes(port);
  });
  if (fiber?.path_id) return { pathId: fiber.path_id, label: fiber.path_label || fiber.circuit_id };
  const jumper = await jumperOnPort(panelId, port);
  if (jumper?.path_id) return { pathId: jumper.path_id, label: jumper.path_label };
  return { pathId: null, label: fiber?.circuit_id ?? "" };
}

export async function jumperLabelConflict(input: JumperInput): Promise<{ labels: string[]; pathIds: number[] } | null> {
  const a = await pathForPort(input.a_panel_id, input.a_port);
  const b = await pathForPort(input.b_panel_id, input.b_port);
  const labels = [a.label, b.label].filter(Boolean);
  if (labels.length === 2 && labels[0] !== labels[1] && !input.keep_label) {
    return { labels, pathIds: [a.pathId, b.pathId].filter((id): id is number => id != null) };
  }
  return null;
}

export async function savePortJumper(input: JumperInput, id?: number): Promise<PortJumper> {
  const panelA = await getPanel(input.a_panel_id);
  if (!panelA) throw new Error("Panel was not found");
  if (input.replace) {
    const existing = [await jumperOnPort(input.a_panel_id, input.a_port, id), await jumperOnPort(input.b_panel_id, input.b_port, id)];
    for (const jumper of existing) {
      if (jumper) await deletePortJumper(jumper.id);
    }
  }
  let jumperId = id;
  if (jumperId) {
    await sql("delete from port_jumper_ends where jumper_id = $1", [jumperId]);
    await sql(
      `update port_jumpers set location_id = $2, a_panel_id = $3, a_port = $4, b_panel_id = $5, b_port = $6,
       connector_type = $7, length_feet = $8, notes = $9, updated_at = now() where id = $1`,
      [jumperId, panelA.location_id, input.a_panel_id, input.a_port, input.b_panel_id, input.b_port, input.connector_type, input.length_feet, input.notes],
    );
  } else {
    const rows = await sql<{ id: number }>(
      `insert into port_jumpers (location_id, a_panel_id, a_port, b_panel_id, b_port, connector_type, length_feet, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [panelA.location_id, input.a_panel_id, input.a_port, input.b_panel_id, input.b_port, input.connector_type, input.length_feet, input.notes],
    );
    jumperId = Number(rows[0].id);
  }
  await sql("insert into port_jumper_ends (jumper_id, panel_id, port) values ($1,$2,$3), ($1,$4,$5)", [
    jumperId, input.a_panel_id, input.a_port, input.b_panel_id, input.b_port,
  ]);
  const a = await pathForPort(input.a_panel_id, input.a_port);
  const b = await pathForPort(input.b_panel_id, input.b_port);
  const label = input.keep_label || a.label || b.label || "";
  let pathId = a.pathId ?? b.pathId;
  if (!pathId) {
    const created = await sql<{ id: number }>("insert into circuit_paths (label) values ($1) returning id", [label]);
    pathId = Number(created[0].id);
  }
  if (a.pathId && b.pathId && a.pathId !== b.pathId) await mergePaths(pathId, a.pathId === pathId ? b.pathId : a.pathId, label);
  else await setPathLabel(pathId, label);
  await sql("update port_jumpers set path_id = $2 where id = $1", [jumperId, pathId]);
  const saved = await getPortJumper(jumperId);
  if (!saved) throw new Error("Jumper was not saved");
  return saved;
}

export async function deletePortJumper(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from port_jumpers where id = $1 returning id", [id]);
  return Boolean(rows[0]);
}

export async function panelTieLabelConflict(input: PanelTieInput): Promise<string[] | null> {
  const labels = new Set<string>();
  for (let offset = 0; offset < input.port_count; offset += 1) {
    const a = await pathForPort(input.a_panel_id, input.a_start_port + offset);
    const b = await pathForPort(input.b_panel_id, input.b_start_port + offset);
    if (a.label) labels.add(a.label);
    if (b.label) labels.add(b.label);
  }
  return labels.size > 1 ? [...labels] : null;
}

export async function joinTiedPathLabels(input: PanelTieInput, keepLabel?: string): Promise<void> {
  for (let offset = 0; offset < input.port_count; offset += 1) {
    const a = await pathForPort(input.a_panel_id, input.a_start_port + offset);
    const b = await pathForPort(input.b_panel_id, input.b_start_port + offset);
    const label = keepLabel || a.label || b.label;
    if (!label && !a.pathId && !b.pathId) continue;
    let pathId = a.pathId ?? b.pathId;
    if (!pathId) {
      const created = await sql<{ id: number }>("insert into circuit_paths (label) values ($1) returning id", [label]);
      pathId = Number(created[0].id);
    }
    if (a.pathId && b.pathId && a.pathId !== b.pathId) {
      await mergePaths(pathId, a.pathId === pathId ? b.pathId : a.pathId, label);
    } else if (label) {
      await setPathLabel(pathId, label);
    }
  }
}
