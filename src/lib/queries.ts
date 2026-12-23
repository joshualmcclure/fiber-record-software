import { readFile } from "node:fs/promises";
import { execSql, sql } from "./db";
import type { FiberRecord, FiberView, LatLng, Location, PatchPanel, Pole, Sheath, Splitter } from "./types";
import { normalizeSiteType } from "./types";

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
  };
}

const FIBER_SELECT = `
  select f.*,
    ol.name as origin_location_name,
    tl.name as term_location_name,
    s.cable_id,
    s.name as sheath_name
  from fiber_records f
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
      (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, pole_ids, notes)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11)
     returning *`,
    [
      input.cable_id,
      input.name,
      input.fiber_count,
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
      cable_id = $2, name = $3, fiber_count = $4, cable_type = $5, status = $6, overlay_color = $7,
      from_location_id = $8, to_location_id = $9, route = $10::jsonb, pole_ids = $11::jsonb, notes = $12, updated_at = now()
     where id = $1 returning *`,
    [
      id,
      input.cable_id,
      input.name,
      input.fiber_count,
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
};

export async function createFiber(input: FiberInput): Promise<FiberView> {
  const rows = await sql<FiberRecord>(
    `insert into fiber_records (
      circuit_id, customer_id, fiber_type, connector_type, status, notes,
      origin_location_id, origin_rack, origin_panel, origin_patch,
      sheath_id, sheath_fiber_number,
      term_location_id, term_rack, term_panel, term_patch, term_sheath_fiber_number
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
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
    ],
  );
  const created = await getFiber(Number(rows[0].id));
  if (!created) throw new Error("Fiber record was not created");
  return created;
}

export async function updateFiber(id: number, input: FiberInput): Promise<FiberView | null> {
  const rows = await sql<{ id: number }>(
    `update fiber_records set
      circuit_id = $2, customer_id = $3, fiber_type = $4, connector_type = $5, status = $6, notes = $7,
      origin_location_id = $8, origin_rack = $9, origin_panel = $10, origin_patch = $11,
      sheath_id = $12, sheath_fiber_number = $13,
      term_location_id = $14, term_rack = $15, term_panel = $16, term_patch = $17,
      term_sheath_fiber_number = $18, updated_at = now()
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
    ],
  );
  if (!rows[0]) return null;
  return getFiber(id);
}

export async function deleteFiber(id: number): Promise<boolean> {
  const rows = await sql<{ id: number }>("delete from fiber_records where id = $1 returning id", [id]);
  return Boolean(rows[0]);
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
    sh.cable_id as feeder_cable_id
  from splitters s
  join locations l on l.id = s.host_location_id
  left join sheaths sh on sh.id = s.feeder_sheath_id
`;

function mapPanel(row: PatchPanel): PatchPanel {
  return {
    ...row,
    location_id: Number(row.location_id),
    port_count: Number(row.port_count),
    connector_type: row.connector_type || "LC/UPC",
  };
}

function mapSplitter(row: Splitter): Splitter {
  return {
    ...row,
    host_location_id: Number(row.host_location_id),
    feeder_sheath_id: row.feeder_sheath_id == null ? null : Number(row.feeder_sheath_id),
    feeder_fiber_number: row.feeder_fiber_number == null ? null : Number(row.feeder_fiber_number),
  };
}

export type PanelInput = {
  location_id: number;
  rack: string;
  panel: string;
  port_count: number;
  connector_type: string;
  notes: string;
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
  notes: string;
};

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
    `insert into patch_panels (location_id, rack, panel, port_count, connector_type, notes)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (location_id, rack, panel)
     do update set port_count = excluded.port_count, connector_type = excluded.connector_type, notes = excluded.notes, updated_at = now()
     returning id`,
    [input.location_id, input.rack, input.panel, input.port_count, input.connector_type, input.notes],
  );
  const saved = await getPanel(Number(rows[0].id));
  if (!saved) throw new Error("Patch panel was not saved");
  return saved;
}

export async function updatePanel(id: number, input: PanelInput): Promise<PatchPanel | null> {
  const rows = await sql<{ id: number }>(
    `update patch_panels
     set location_id = $2, rack = $3, panel = $4, port_count = $5, connector_type = $6, notes = $7, updated_at = now()
     where id = $1 returning id`,
    [id, input.location_id, input.rack, input.panel, input.port_count, input.connector_type, input.notes],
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
      (splitter_id, name, size, host_location_id, rack, panel, slot, feeder_sheath_id, feeder_fiber_number, notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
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
      feeder_sheath_id = $9, feeder_fiber_number = $10, notes = $11, updated_at = now()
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
  await execSql(seed);
  await execSql(osp);
  await execSql(sizes);
  await execSql(connectors);
  await execSql(ponLabels);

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
