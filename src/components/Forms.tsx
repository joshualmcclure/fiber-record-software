"use client";

import { useMemo, useState } from "react";
import { FiberColor } from "@/components/FiberColor";
import {
  CABINET_MOUNTS,
  CABINET_SIZES,
  CABLE_SIZES,
  CONNECTOR_TYPES,
  FIBER_STATUSES,
  FIBER_TYPES,
  PANEL_SIZES,
  SHEATH_STATUSES,
  SITE_TYPES,
  SPLICE_MOUNTS,
  SPLITTER_SIZES,
  type FiberView,
  type LatLng,
  type Location,
  type PatchPanel,
  type Pole,
  type Sheath,
  type Splitter,
} from "@/lib/types";

export function SizePicker({
  label,
  presets,
  value,
  onChange,
  unit,
}: {
  label: string;
  presets: readonly number[];
  value: string;
  onChange: (value: string) => void;
  unit?: string;
}) {
  const numeric = Number(value);
  const isPreset = presets.includes(numeric);
  return (
    <div className="field" style={{ gridColumn: "1 / -1" }}>
      {label}
      <div className="size-presets">
        {presets.map((size) => (
          <button
            key={size}
            type="button"
            className={`btn ${numeric === size ? "primary" : ""}`}
            onClick={() => onChange(String(size))}
          >
            {size}
          </button>
        ))}
        <button
          type="button"
          className={`btn ${value !== "" && !isPreset ? "primary" : ""}`}
          onClick={() => {
            if (isPreset || value === "") onChange("");
          }}
        >
          Custom
        </button>
      </div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        placeholder={unit ? `Custom ${unit}` : "Custom size"}
        required
      />
    </div>
  );
}

export function PoleForm({
  initial,
  onCancel,
  onSave,
}: {
  initial?: Partial<Pole> | null;
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    pole_number: initial?.pole_number ?? "",
    address: initial?.address ?? "",
    latitude: initial?.latitude?.toString() ?? "",
    longitude: initial?.longitude?.toString() ?? "",
    owner: initial?.owner ?? "",
    pole_class: initial?.pole_class ?? "",
    notes: initial?.notes ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              ...form,
              latitude: Number(form.latitude),
              longitude: Number(form.longitude),
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save pole");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? `Edit pole ${initial.pole_number ?? ""}` : "New pole"}</h2>
        <div className="form-grid">
          <label className="field">Pole number<input value={form.pole_number} onChange={(e) => setForm({ ...form, pole_number: e.target.value })} required /></label>
          <label className="field">Owner / utility<input value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} /></label>
          <label className="field">Latitude<input value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} required /></label>
          <label className="field">Longitude<input value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} required /></label>
          <label className="field">Height / class<input value={form.pole_class} onChange={(e) => setForm({ ...form, pole_class: e.target.value })} /></label>
          <label className="field">Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save pole"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

export function LocationForm({
  initial,
  poles,
  onCancel,
  onSave,
}: {
  initial?: Partial<Location> | null;
  poles: Pole[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    site_type: initial?.site_type ?? "Building",
    address: initial?.address ?? "",
    latitude: initial?.latitude?.toString() ?? "",
    longitude: initial?.longitude?.toString() ?? "",
    notes: initial?.notes ?? "",
    asset_id: initial?.asset_id ?? "",
    mount_type: initial?.mount_type ?? "",
    pole_id: initial?.pole_id?.toString() ?? "",
    capacity: initial?.capacity?.toString() ?? (initial?.site_type === "Fiber Cabinet" ? "144" : ""),
    splitter_slots: initial?.splitter_slots?.toString() ?? (initial?.site_type === "Fiber Cabinet" ? "4" : ""),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              ...form,
              latitude: Number(form.latitude),
              longitude: Number(form.longitude),
              pole_id: form.pole_id ? Number(form.pole_id) : null,
              capacity: form.capacity ? Number(form.capacity) : null,
              splitter_slots: form.splitter_slots ? Number(form.splitter_slots) : null,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save location");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>
          {initial?.id
            ? `Edit ${form.site_type.toLowerCase()}`
            : form.site_type === "Splice Case"
              ? "New splice case"
              : form.site_type === "Fiber Cabinet"
                ? "New fiber cabinet"
                : "New location"}
        </h2>
        <div className="form-grid">
          <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label className="field">Site type
            <select
              value={form.site_type}
              onChange={(e) => {
                const site_type = e.target.value;
                setForm({
                  ...form,
                  site_type,
                  mount_type: "",
                  capacity: site_type === "Fiber Cabinet" && !form.capacity ? "144" : form.capacity,
                  splitter_slots: site_type === "Fiber Cabinet" && !form.splitter_slots ? "4" : form.splitter_slots,
                });
              }}
            >
              {SITE_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          {(form.site_type === "Splice Case" || form.site_type === "Fiber Cabinet") && (
            <>
              <label className="field">
                {form.site_type === "Splice Case" ? "Case / closure ID" : "Cabinet ID"}
                <input value={form.asset_id} onChange={(e) => setForm({ ...form, asset_id: e.target.value })} required />
              </label>
              <label className="field">Mount type
                <select value={form.mount_type} onChange={(e) => setForm({ ...form, mount_type: e.target.value })}>
                  <option value="">Select mount</option>
                  {(form.site_type === "Splice Case" ? SPLICE_MOUNTS : CABINET_MOUNTS).map((mount) => (
                    <option key={mount}>{mount}</option>
                  ))}
                </select>
              </label>
              <label className="field">Linked pole
                <select value={form.pole_id} onChange={(e) => setForm({ ...form, pole_id: e.target.value })}>
                  <option value="">None</option>
                  {poles.map((pole) => <option key={pole.id} value={pole.id}>{pole.pole_number}</option>)}
                </select>
              </label>
              {form.site_type === "Splice Case" ? (
                <label className="field">
                  Tray / fiber capacity
                  <input value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
                </label>
              ) : (
                <>
                  <SizePicker
                    label="Cabinet size / port capacity"
                    presets={CABINET_SIZES}
                    value={form.capacity}
                    onChange={(capacity) => setForm({ ...form, capacity })}
                    unit="ports"
                  />
                  <label className="field">
                    Splitter slots
                    <input
                      value={form.splitter_slots}
                      onChange={(e) => setForm({ ...form, splitter_slots: e.target.value })}
                      inputMode="numeric"
                      placeholder="Splitter capacity"
                    />
                  </label>
                </>
              )}
            </>
          )}
          <label className="field">Latitude<input value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} required /></label>
          <label className="field">Longitude<input value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} required /></label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save location"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

export function SheathForm({
  initial,
  locations,
  route,
  poleIds,
  poles,
  onCancel,
  onSave,
}: {
  initial?: Partial<Sheath> | null;
  locations: Location[];
  route: LatLng[];
  poleIds: number[];
  poles: Pole[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    cable_id: initial?.cable_id ?? "",
    name: initial?.name ?? "",
    fiber_count: String(initial?.fiber_count ?? 24),
    cable_type: initial?.cable_type ?? "SMF OS2",
    status: initial?.status ?? "Active",
    overlay_color: initial?.overlay_color ?? "#f97316",
    from_location_id: initial?.from_location_id?.toString() ?? "",
    to_location_id: initial?.to_location_id?.toString() ?? "",
    notes: initial?.notes ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              ...form,
              fiber_count: Number(form.fiber_count),
              from_location_id: form.from_location_id ? Number(form.from_location_id) : null,
              to_location_id: form.to_location_id ? Number(form.to_location_id) : null,
              route,
              pole_ids: poleIds,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save sheath");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? "Edit cable sheath" : "New cable sheath / route"}</h2>
        <p className="muted">
          {route.length} map points on this route.
          {poleIds.length > 0
            ? ` Referenced poles: ${poleIds
                .map((id) => poles.find((pole) => pole.id === id)?.pole_number)
                .filter(Boolean)
                .join(", ")}.`
            : ""}
        </p>
        <div className="form-grid">
          <label className="field">Cable / sheath ID<input value={form.cable_id} onChange={(e) => setForm({ ...form, cable_id: e.target.value })} required /></label>
          <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <SizePicker
            label="Cable size / fiber count"
            presets={CABLE_SIZES}
            value={form.fiber_count}
            onChange={(fiber_count) => setForm({ ...form, fiber_count })}
            unit="fiber count"
          />
          <label className="field">Cable type
            <select value={form.cable_type} onChange={(e) => setForm({ ...form, cable_type: e.target.value })}>
              {FIBER_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="field">Status
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {SHEATH_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <label className="field">Overlay color<input type="color" value={form.overlay_color} onChange={(e) => setForm({ ...form, overlay_color: e.target.value })} /></label>
          <label className="field">From location
            <select value={form.from_location_id} onChange={(e) => setForm({ ...form, from_location_id: e.target.value })}>
              <option value="">None</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label className="field">To location
            <select value={form.to_location_id} onChange={(e) => setForm({ ...form, to_location_id: e.target.value })}>
              <option value="">None</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save sheath"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

export function PanelForm({
  initial,
  locations,
  onCancel,
  onSave,
}: {
  initial?: Partial<PatchPanel> | null;
  locations: Location[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    location_id: initial?.location_id?.toString() ?? "",
    rack: initial?.rack ?? "",
    panel: initial?.panel ?? "",
    port_count: String(initial?.port_count ?? 24),
    notes: initial?.notes ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              ...form,
              location_id: Number(form.location_id),
              port_count: Number(form.port_count),
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save patch panel");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? "Edit patch panel size" : "New patch panel"}</h2>
        <div className="form-grid">
          <label className="field">Location
            <select value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })} required>
              <option value="">Select location</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label className="field">Rack<input value={form.rack} onChange={(e) => setForm({ ...form, rack: e.target.value })} required /></label>
          <label className="field">Panel<input value={form.panel} onChange={(e) => setForm({ ...form, panel: e.target.value })} required /></label>
          <SizePicker
            label="Panel size / port count"
            presets={PANEL_SIZES}
            value={form.port_count}
            onChange={(port_count) => setForm({ ...form, port_count })}
            unit="ports"
          />
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save panel"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

export function SplitterForm({
  initial,
  locations,
  sheaths,
  onCancel,
  onSave,
}: {
  initial?: Partial<Splitter> | null;
  locations: Location[];
  sheaths: Sheath[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState({
    splitter_id: initial?.splitter_id ?? "",
    name: initial?.name ?? "",
    size: initial?.size ?? "1x32",
    host_location_id: initial?.host_location_id?.toString() ?? "",
    rack: initial?.rack ?? "",
    panel: initial?.panel ?? "",
    slot: initial?.slot ?? "",
    feeder_sheath_id: initial?.feeder_sheath_id?.toString() ?? "",
    feeder_fiber_number: initial?.feeder_fiber_number?.toString() ?? "",
    notes: initial?.notes ?? "",
  });
  const [customSize, setCustomSize] = useState(
    Boolean(initial?.size && !SPLITTER_SIZES.includes(initial.size as (typeof SPLITTER_SIZES)[number])),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const feeder = sheaths.find((sheath) => String(sheath.id) === form.feeder_sheath_id);

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              ...form,
              host_location_id: Number(form.host_location_id),
              feeder_sheath_id: form.feeder_sheath_id ? Number(form.feeder_sheath_id) : null,
              feeder_fiber_number: form.feeder_fiber_number ? Number(form.feeder_fiber_number) : null,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save splitter");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? `Edit splitter ${initial.splitter_id ?? ""}` : "New optical splitter"}</h2>
        <div className="form-grid">
          <label className="field">Splitter ID<input value={form.splitter_id} onChange={(e) => setForm({ ...form, splitter_id: e.target.value })} required placeholder="SPL-01" /></label>
          <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            Splitter size / ratio
            <div className="size-presets">
              {SPLITTER_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`btn ${!customSize && form.size === size ? "primary" : ""}`}
                  onClick={() => {
                    setCustomSize(false);
                    setForm({ ...form, size });
                  }}
                >
                  {size}
                </button>
              ))}
              <button
                type="button"
                className={`btn ${customSize ? "primary" : ""}`}
                onClick={() => setCustomSize(true)}
              >
                Custom
              </button>
            </div>
            <input
              value={form.size}
              onChange={(e) => {
                setCustomSize(true);
                setForm({ ...form, size: e.target.value });
              }}
              placeholder="Custom ratio such as 1x12"
              required
            />
          </div>
          <label className="field">Host location
            <select value={form.host_location_id} onChange={(e) => setForm({ ...form, host_location_id: e.target.value })} required>
              <option value="">Cabinet, splice case, or site</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.asset_id ? `${location.asset_id} · ${location.name}` : location.name} · {location.site_type}
                </option>
              ))}
            </select>
          </label>
          <label className="field">Rack<input value={form.rack} onChange={(e) => setForm({ ...form, rack: e.target.value })} /></label>
          <label className="field">Panel<input value={form.panel} onChange={(e) => setForm({ ...form, panel: e.target.value })} /></label>
          <label className="field">Slot<input value={form.slot} onChange={(e) => setForm({ ...form, slot: e.target.value })} /></label>
          <label className="field">Feeder sheath
            <select value={form.feeder_sheath_id} onChange={(e) => setForm({ ...form, feeder_sheath_id: e.target.value })}>
              <option value="">None</option>
              {sheaths.map((sheath) => (
                <option key={sheath.id} value={sheath.id}>{sheath.cable_id} · {sheath.fiber_count} ct</option>
              ))}
            </select>
          </label>
          <label className="field">
            Feeder fiber number
            <input value={form.feeder_fiber_number} onChange={(e) => setForm({ ...form, feeder_fiber_number: e.target.value })} />
            {feeder && <span className="muted">Cable holds fibers 1–{feeder.fiber_count}</span>}
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save splitter"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

export function FiberForm({
  initial,
  locations,
  sheaths,
  preset,
  onCancel,
  onSave,
}: {
  initial?: FiberView | null;
  locations: Location[];
  sheaths: Sheath[];
  preset?: Partial<FiberView> | null;
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
}) {
  const seed = initial ?? preset ?? {};
  const [form, setForm] = useState({
    circuit_id: seed.circuit_id ?? "",
    customer_id: seed.customer_id ?? "",
    fiber_type: seed.fiber_type ?? "SMF OS2",
    connector_type: seed.connector_type ?? "LC",
    status: seed.status ?? "Spare",
    notes: seed.notes ?? "",
    origin_location_id: seed.origin_location_id?.toString() ?? "",
    origin_rack: seed.origin_rack ?? "",
    origin_panel: seed.origin_panel ?? "",
    origin_patch: seed.origin_patch ?? "",
    sheath_id: seed.sheath_id?.toString() ?? "",
    sheath_fiber_number: seed.sheath_fiber_number?.toString() ?? "",
    term_location_id: seed.term_location_id?.toString() ?? "",
    term_rack: seed.term_rack ?? "",
    term_panel: seed.term_panel ?? "",
    term_patch: seed.term_patch ?? "",
    term_sheath_fiber_number: seed.term_sheath_fiber_number?.toString() ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fiberNumber = useMemo(() => {
    const n = Number(form.sheath_fiber_number);
    return Number.isInteger(n) ? n : null;
  }, [form.sheath_fiber_number]);
  const selectedSheath = sheaths.find((sheath) => String(sheath.id) === form.sheath_id);
  const fiberOutOfRange =
    selectedSheath != null && fiberNumber != null && fiberNumber > selectedSheath.fiber_count;

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              ...form,
              origin_location_id: Number(form.origin_location_id),
              sheath_id: form.sheath_id ? Number(form.sheath_id) : null,
              sheath_fiber_number: form.sheath_fiber_number ? Number(form.sheath_fiber_number) : null,
              term_location_id: form.term_location_id ? Number(form.term_location_id) : null,
              term_sheath_fiber_number: form.term_sheath_fiber_number ? Number(form.term_sheath_fiber_number) : null,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save fiber record");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? "Edit fiber record" : "New fiber record"}</h2>
        <div className="form-grid">
          <label className="field">Circuit ID<input value={form.circuit_id} onChange={(e) => setForm({ ...form, circuit_id: e.target.value })} /></label>
          <label className="field">Customer ID<input value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} /></label>
          <label className="field">Fiber type
            <select value={form.fiber_type} onChange={(e) => setForm({ ...form, fiber_type: e.target.value })}>
              {FIBER_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="field">Connector
            <select value={form.connector_type} onChange={(e) => setForm({ ...form, connector_type: e.target.value })}>
              {CONNECTOR_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="field">Status
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {FIBER_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <label className="field">Sheath / cable
            <select value={form.sheath_id} onChange={(e) => setForm({ ...form, sheath_id: e.target.value })}>
              <option value="">None</option>
              {sheaths.map((sheath) => <option key={sheath.id} value={sheath.id}>{sheath.cable_id} · {sheath.fiber_count} ct · {sheath.name}</option>)}
            </select>
          </label>
          <label className="field">Sheath fiber number
            <input value={form.sheath_fiber_number} onChange={(e) => setForm({ ...form, sheath_fiber_number: e.target.value })} />
            {selectedSheath && <span className="muted">Cable holds fibers 1–{selectedSheath.fiber_count}</span>}
            {fiberOutOfRange && <span className="error">Fiber number is outside this cable size</span>}
          </label>
          <div className="field">TIA-598 color<FiberColor fiberNumber={fiberNumber} /></div>
          <label className="field">Origin location
            <select value={form.origin_location_id} onChange={(e) => setForm({ ...form, origin_location_id: e.target.value })} required>
              <option value="">Select location</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label className="field">Origin rack<input value={form.origin_rack} onChange={(e) => setForm({ ...form, origin_rack: e.target.value })} required /></label>
          <label className="field">Origin panel<input value={form.origin_panel} onChange={(e) => setForm({ ...form, origin_panel: e.target.value })} required /></label>
          <label className="field">Origin patch position<input value={form.origin_patch} onChange={(e) => setForm({ ...form, origin_patch: e.target.value })} required /></label>
          <label className="field">Termination location
            <select value={form.term_location_id} onChange={(e) => setForm({ ...form, term_location_id: e.target.value })}>
              <option value="">Dark / unterminated</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label className="field">Term rack<input value={form.term_rack} onChange={(e) => setForm({ ...form, term_rack: e.target.value })} /></label>
          <label className="field">Term panel<input value={form.term_panel} onChange={(e) => setForm({ ...form, term_panel: e.target.value })} /></label>
          <label className="field">Term patch position<input value={form.term_patch} onChange={(e) => setForm({ ...form, term_patch: e.target.value })} /></label>
          <label className="field">Term sheath fiber number<input value={form.term_sheath_fiber_number} onChange={(e) => setForm({ ...form, term_sheath_fiber_number: e.target.value })} /></label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save fiber record"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
