"use client";

import { useState } from "react";
import { PortFiberAssign } from "@/components/FiberColor";
import { CircuitAttachments } from "@/components/CircuitAttachments";
import type { CircuitAttachment } from "@/lib/circuitAttachments";
import { api } from "@/lib/client";
import { formatCoord, parseCoordinatePair, parseLatLngFields } from "@/lib/coords";
import {
  CABINET_MOUNTS,
  CABINET_SIZES,
  CABLE_SIZES,
  ROUTE_DIRECTIONS,
  CONNECTOR_GROUPS,
  CIRCUIT_SERVICES,
  CIRCUIT_SPEEDS,
  CIRCUIT_TYPES,
  normalizeServices,
  CUSTOM_CIRCUIT_VALUE,
  CUSTOM_CONNECTOR,
  DEFAULT_CONNECTOR,
  FIBER_STATUSES,
  FIBER_TYPES,
  PANEL_SIZES,
  SHEATH_STATUSES,
  SITE_TYPES,
  SPLICE_MOUNTS,
  SPLITTER_SIZES,
  isPresetConnector,
  type FiberView,
  type LatLng,
  type Location,
  type PanelPortFiber,
  type PanelTie,
  type PatchPanel,
  type Pole,
  type Sheath,
  type Splitter,
} from "@/lib/types";
import { fiberOnPort, padPort, tiedEndForPort } from "@/lib/panelTies";
import { sheathFiberForPort } from "@/lib/panelPortFibers";
import { pathLengthMeters } from "@/lib/geo";
import { fiberColorInfo } from "@/lib/tia598";
import { portUse } from "@/lib/portOccupancy";
import { orderedCircuitHops } from "@/lib/pathTrace";
import { PatchPicker, patchAfterLocation } from "@/components/PatchPicker";
import { findPanel } from "@/lib/portOccupancy";
import type { PortJumper } from "@/lib/types";
import { formatFiberCounts, totalFiberCount } from "@/lib/fiberCounts";
import { normalizePortLabels, splitterOutputCount } from "@/lib/splitterPorts";

type GeocodeMatch = { latitude: number; longitude: number; label: string };

type GeocodeResponse = {
  matches: GeocodeMatch[];
  best: GeocodeMatch;
  multiple: boolean;
};

async function lookupAddress(query: string): Promise<GeocodeResponse> {
  return api<GeocodeResponse>("/api/geocode", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}

function PlaceFields({
  latitude,
  longitude,
  address,
  onChange,
  onPlaceOnMap,
}: {
  latitude: string;
  longitude: string;
  address: string;
  onChange: (next: { latitude: string; longitude: string; address: string }) => void;
  onPlaceOnMap?: () => void;
}) {
  const [paste, setPaste] = useState(
    latitude && longitude ? `${latitude}, ${longitude}` : "",
  );
  const [lookupMessage, setLookupMessage] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [matches, setMatches] = useState<GeocodeMatch[]>([]);
  const [lookingUp, setLookingUp] = useState(false);

  function applyCoords(nextLat: string, nextLng: string, nextAddress = address) {
    onChange({ latitude: nextLat, longitude: nextLng, address: nextAddress });
    if (nextLat && nextLng) setPaste(`${nextLat}, ${nextLng}`);
  }

  function applyMatch(match: GeocodeMatch) {
    applyCoords(formatCoord(match.latitude), formatCoord(match.longitude), address.trim() ? address : match.label);
    setLookupError("");
    setLookupMessage(`Placed at ${formatCoord(match.latitude)}, ${formatCoord(match.longitude)} · ${match.label}`);
  }

  async function runLookup() {
    const query = address.trim();
    if (query.length < 3) {
      setLookupError("Enter a street address to look up.");
      setLookupMessage("");
      return;
    }
    setLookingUp(true);
    setLookupError("");
    setLookupMessage("");
    try {
      const result = await lookupAddress(query);
      setMatches(result.matches);
      applyMatch(result.best);
      if (result.multiple) {
        setLookupMessage(
          `Using the best match at ${formatCoord(result.best.latitude)}, ${formatCoord(result.best.longitude)}. Other matches are listed below.`,
        );
      }
    } catch (err) {
      setMatches([]);
      setLookupError(err instanceof Error ? err.message : "Address lookup failed");
    } finally {
      setLookingUp(false);
    }
  }

  return (
    <div className="place-fields">
      <p className="muted place-help">
        Type latitude and longitude, paste a pair such as 34.6948, -84.4821, or look up a street address. Tapping the map is optional.
      </p>
      <label className="field">
        Paste coordinates
        <input
          value={paste}
          inputMode="decimal"
          autoComplete="off"
          placeholder="34.6948, -84.4821"
          onChange={(event) => {
            const value = event.target.value;
            setPaste(value);
            const parsed = parseCoordinatePair(value);
            if (parsed) applyCoords(formatCoord(parsed.latitude), formatCoord(parsed.longitude));
          }}
        />
      </label>
      <div className="coord-grid">
        <label className="field">
          Latitude
          <input
            value={latitude}
            inputMode="decimal"
            autoComplete="off"
            placeholder="47.61480"
            onChange={(event) => {
              const value = event.target.value;
              const parsed = parseCoordinatePair(value);
              if (parsed) {
                applyCoords(formatCoord(parsed.latitude), formatCoord(parsed.longitude));
                return;
              }
              applyCoords(value, longitude);
            }}
          />
        </label>
        <label className="field">
          Longitude
          <input
            value={longitude}
            inputMode="decimal"
            autoComplete="off"
            placeholder="-122.34720"
            onChange={(event) => {
              const value = event.target.value;
              const parsed = parseCoordinatePair(value);
              if (parsed) {
                applyCoords(formatCoord(parsed.latitude), formatCoord(parsed.longitude));
                return;
              }
              applyCoords(latitude, value);
            }}
          />
        </label>
      </div>
      <label className="field">
        Street address
        <input
          value={address}
          autoComplete="street-address"
          placeholder="100 Elliott Ave W, Seattle, WA"
          onChange={(event) => onChange({ latitude, longitude, address: event.target.value })}
        />
      </label>
      <div className="row-actions place-actions">
        <button className="btn" type="button" disabled={lookingUp} onClick={() => void runLookup()}>
          {lookingUp ? "Looking up…" : "Look up address"}
        </button>
        {onPlaceOnMap && (
          <button className="btn" type="button" onClick={onPlaceOnMap}>
            Tap the map instead
          </button>
        )}
      </div>
      {lookupMessage && <p className="ok">{lookupMessage}</p>}
      {lookupError && <p className="error">{lookupError}</p>}
      {matches.length > 1 && (
        <div className="match-list">
          {matches.map((match) => (
            <button
              key={`${match.latitude},${match.longitude},${match.label}`}
              type="button"
              className="btn"
              onClick={() => applyMatch(match)}
            >
              {match.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export async function resolvePlace(form: {
  latitude: string;
  longitude: string;
  address: string;
}): Promise<{ latitude: number; longitude: number; address: string }> {
  const parsed = parseLatLngFields(form.latitude, form.longitude);
  if (parsed && !("error" in parsed)) {
    return { latitude: parsed.latitude, longitude: parsed.longitude, address: form.address };
  }
  if (form.address.trim().length >= 3) {
    const result = await lookupAddress(form.address.trim());
    return {
      latitude: result.best.latitude,
      longitude: result.best.longitude,
      address: form.address.trim() || result.best.label,
    };
  }
  if (parsed && "error" in parsed) throw new Error(parsed.error);
  throw new Error("Enter latitude and longitude, or a street address to look up.");
}

export function FiberCountEditor({
  values,
  onChange,
}: {
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const counts = values.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0);
  return (
    <div className="field fiber-count-editor" style={{ gridColumn: "1 / -1" }}>
      Fiber counts
      {values.map((value, index) => (
        <div key={index} className="fiber-count-row">
          <SizePicker
            label={`Fiber count ${index + 1}`}
            presets={CABLE_SIZES}
            value={value}
            onChange={(next) => onChange(values.map((item, itemIndex) => (itemIndex === index ? next : item)))}
            unit="fibers"
          />
          {values.length > 1 && (
            <button
              className="btn danger"
              type="button"
              onClick={() => onChange(values.filter((_, itemIndex) => itemIndex !== index))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      <button className="btn" type="button" onClick={() => onChange([...values, "24"])}>
        + Add fiber count
      </button>
      {counts.length > 0 && <span className="muted">{formatFiberCounts(counts, totalFiberCount(counts))}</span>}
    </div>
  );
}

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
  onDelete,
  onPlaceOnMap,
}: {
  initial?: Partial<Pole> | null;
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
  onPlaceOnMap?: (draft: Partial<Pole>) => void;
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
            const place = await resolvePlace(form);
            setForm({
              ...form,
              latitude: formatCoord(place.latitude),
              longitude: formatCoord(place.longitude),
              address: place.address,
            });
            await onSave({
              ...form,
              ...place,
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
          <label className="field">Height / class<input value={form.pole_class} onChange={(e) => setForm({ ...form, pole_class: e.target.value })} /></label>
        </div>
        <PlaceFields
          latitude={form.latitude}
          longitude={form.longitude}
          address={form.address}
          onChange={(place) => setForm({ ...form, ...place })}
          onPlaceOnMap={
            onPlaceOnMap
              ? () =>
                  onPlaceOnMap({
                    ...initial,
                    ...form,
                    latitude: form.latitude ? Number(form.latitude) : undefined,
                    longitude: form.longitude ? Number(form.longitude) : undefined,
                  })
              : undefined
          }
        />
        <div className="form-grid">
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save pole"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete pole</button>}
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
  onDelete,
  onPlaceOnMap,
}: {
  initial?: Partial<Location> | null;
  poles: Pole[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
  onPlaceOnMap?: (draft: Partial<Location>) => void;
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
            const place = await resolvePlace(form);
            setForm({
              ...form,
              latitude: formatCoord(place.latitude),
              longitude: formatCoord(place.longitude),
              address: place.address,
            });
            await onSave({
              ...form,
              ...place,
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
                    PON splitter slots
                    <input
                      value={form.splitter_slots}
                      onChange={(e) => setForm({ ...form, splitter_slots: e.target.value })}
                      inputMode="numeric"
                      placeholder="PON splitter capacity"
                    />
                  </label>
                </>
              )}
            </>
          )}
        </div>
        <PlaceFields
          latitude={form.latitude}
          longitude={form.longitude}
          address={form.address}
          onChange={(place) => setForm({ ...form, ...place })}
          onPlaceOnMap={
            onPlaceOnMap
              ? () =>
                  onPlaceOnMap({
                    ...initial,
                    ...form,
                    latitude: form.latitude ? Number(form.latitude) : undefined,
                    longitude: form.longitude ? Number(form.longitude) : undefined,
                    pole_id: form.pole_id ? Number(form.pole_id) : null,
                    capacity: form.capacity ? Number(form.capacity) : null,
                    splitter_slots: form.splitter_slots ? Number(form.splitter_slots) : null,
                  })
              : undefined
          }
        />
        <div className="form-grid">
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save location"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete location</button>}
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
  onDelete,
}: {
  initial?: Partial<Sheath> | null;
  locations: Location[];
  route: LatLng[];
  poleIds: number[];
  poles: Pole[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
}) {
  const [form, setForm] = useState({
    cable_id: initial?.cable_id ?? "",
    name: initial?.name ?? "",
    fiber_counts: (initial?.fiber_counts?.length ? initial.fiber_counts : [initial?.fiber_count ?? 24]).map(String),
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
            const fiber_counts = form.fiber_counts.map((value) => Number(value));
            await onSave({
              ...form,
              fiber_counts,
              fiber_count: totalFiberCount(fiber_counts.filter((value) => Number.isInteger(value) && value > 0)),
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
          <FiberCountEditor
            values={form.fiber_counts}
            onChange={(fiber_counts) => setForm({ ...form, fiber_counts })}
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
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete sheath</button>}
        </div>
      </form>
    </div>
  );
}

function OtherService({ services, onChange }: { services: string[]; onChange: (services: string[]) => void }) {
  const extras = services.filter((service) => !CIRCUIT_SERVICES.some((preset) => preset.toLowerCase() === service.toLowerCase()));
  const [draft, setDraft] = useState("");
  return (
    <div className="other-service">
      {extras.length > 0 && (
        <div className="service-chips">
          {extras.map((service) => (
            <button
              key={service}
              type="button"
              className="btn service-chip selected"
              onClick={() => onChange(services.filter((item) => item !== service))}
            >
              {service} ×
            </button>
          ))}
        </div>
      )}
      <div className="other-service-row">
        <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Other service" />
        <button
          className="btn"
          type="button"
          onClick={() => {
            const next = normalizeServices([...services, draft]);
            onChange(next);
            setDraft("");
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

function PresetField({
  label,
  value,
  presets,
  onChange,
}: {
  label: string;
  value: string;
  presets: readonly string[];
  onChange: (value: string) => void;
}) {
  const preset = presets.includes(value);
  const [custom, setCustom] = useState(!preset && value !== "");
  const [customValue, setCustomValue] = useState(preset ? "" : value);
  return (
    <label className="field">
      {label}
      <select
        value={custom ? CUSTOM_CIRCUIT_VALUE : value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CUSTOM_CIRCUIT_VALUE) {
            setCustom(true);
            onChange(customValue);
            return;
          }
          setCustom(false);
          onChange(next);
        }}
      >
        <option value="">Not set</option>
        {presets.map((option) => <option key={option} value={option}>{option}</option>)}
        <option value={CUSTOM_CIRCUIT_VALUE}>{CUSTOM_CIRCUIT_VALUE}</option>
      </select>
      {custom && (
        <input
          value={customValue}
          onChange={(event) => {
            setCustomValue(event.target.value);
            onChange(event.target.value);
          }}
          placeholder={`Custom ${label.toLowerCase()}`}
        />
      )}
    </label>
  );
}

function ConnectorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const preset = isPresetConnector(value);
  const [custom, setCustom] = useState(!preset && value !== "");
  const [customValue, setCustomValue] = useState(preset ? "" : value);

  return (
    <label className="field" style={{ gridColumn: "1 / -1" }}>
      Connector type
      <select
        value={custom ? CUSTOM_CONNECTOR : value || DEFAULT_CONNECTOR}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CUSTOM_CONNECTOR) {
            setCustom(true);
            onChange(customValue);
            return;
          }
          setCustom(false);
          onChange(next);
        }}
      >
        {CONNECTOR_GROUPS.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </optgroup>
        ))}
        <option value={CUSTOM_CONNECTOR}>{CUSTOM_CONNECTOR}</option>
      </select>
      {custom && (
        <input
          value={customValue}
          onChange={(event) => {
            setCustomValue(event.target.value);
            onChange(event.target.value);
          }}
          placeholder="Custom connector type"
          required
        />
      )}
    </label>
  );
}

export function PanelForm({
  initial,
  locations,
  onCancel,
  onSave,
  onDelete,
}: {
  initial?: Partial<PatchPanel> | null;
  locations: Location[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
}) {
  const [form, setForm] = useState({
    location_id: initial?.location_id?.toString() ?? "",
    rack: initial?.rack ?? "",
    panel: initial?.panel ?? "",
    port_count: String(initial?.port_count ?? 24),
    connector_type: initial?.connector_type ?? DEFAULT_CONNECTOR,
    notes: initial?.notes ?? "",
    fiber_destination: initial?.fiber_destination ?? "",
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
            if (!form.connector_type.trim()) throw new Error("Connector type is required");
            await onSave({
              ...form,
              location_id: Number(form.location_id),
              port_count: Number(form.port_count),
              connector_type: form.connector_type.trim(),
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save patch panel");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? "Edit patch panel" : "New patch panel"}</h2>
        <div className="form-grid">
          <label className="field">Location
            <select value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })} required>
              <option value="">Select location</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Z location
            <textarea
              value={form.fiber_destination}
              onChange={(e) => setForm({ ...form, fiber_destination: e.target.value })}
              placeholder="Cabinet 3, City Hall, or the far-end site"
            />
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
          <ConnectorPicker
            value={form.connector_type}
            onChange={(connector_type) => setForm({ ...form, connector_type })}
          />
          <label className="field" style={{ gridColumn: "1 / -1" }}>Panel description<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save panel"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete panel</button>}
        </div>
      </form>
    </div>
  );
}

export function SplitterForm({
  initial,
  locations,
  sheaths,
  panels,
  fibers,
  jumpers,
  onCancel,
  onSave,
  onDelete,
}: {
  initial?: Partial<Splitter> | null;
  locations: Location[];
  sheaths: Sheath[];
  panels: PatchPanel[];
  fibers: FiberView[];
  jumpers: PortJumper[];
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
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
    feed_from_location_id: initial?.feed_from_location_id?.toString() ?? "",
    feed_from_custom: initial?.feed_from_custom ?? "",
    calix_shelf: initial?.calix_shelf ?? "",
    calix_card: initial?.calix_card ?? "",
    calix_port: initial?.calix_port ?? "",
    notes: initial?.notes ?? "",
    port_labels: normalizePortLabels(initial?.port_labels, initial?.size ?? "1x32"),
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
              feed_from_location_id: form.feed_from_location_id ? Number(form.feed_from_location_id) : null,
              feed_from_custom: form.feed_from_custom.trim(),
              calix_shelf: form.calix_shelf.trim(),
              calix_card: form.calix_card.trim(),
              calix_port: form.calix_port.trim(),
              port_labels: normalizePortLabels(form.port_labels, form.size),
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save PON splitter");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? `Edit PON Splitter ${initial.splitter_id ?? ""}` : "New PON Splitter"}</h2>
        <div className="form-grid">
          <label className="field">PON splitter ID<input value={form.splitter_id} onChange={(e) => setForm({ ...form, splitter_id: e.target.value })} required placeholder="SPL-01" /></label>
          <label className="field">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            PON splitter size / ratio
            <div className="size-presets">
              {SPLITTER_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={`btn ${!customSize && form.size === size ? "primary" : ""}`}
                  onClick={() => {
                    setCustomSize(false);
                    setForm({ ...form, size, port_labels: normalizePortLabels(form.port_labels, size) });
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
                setForm({ ...form, size: e.target.value, port_labels: normalizePortLabels(form.port_labels, e.target.value) });
              }}
              placeholder="Custom ratio such as 1x12"
              required
            />
          </div>
          <label className="field">Host location
            <select
              value={form.host_location_id}
              onChange={(e) => {
                const next = patchAfterLocation(panels, e.target.value);
                setForm({ ...form, host_location_id: e.target.value, rack: next.rack, panel: next.panel, slot: next.port });
              }}
              required
            >
              <option value="">Cabinet, splice case, or site</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.asset_id ? `${location.asset_id} · ${location.name}` : location.name} · {location.site_type}
                </option>
              ))}
            </select>
          </label>
          <PatchPicker
            locationId={form.host_location_id ? Number(form.host_location_id) : null}
            panels={panels}
            fibers={fibers}
            jumpers={jumpers}
            value={{ rack: form.rack, panel: form.panel, port: form.slot }}
            onChange={(next) => setForm({ ...form, rack: next.rack, panel: next.panel, slot: next.port })}
            rackLabel="Rack"
            panelLabel="Feeder panel"
            portLabel="Patch panel position"
          />
          <label className="field">Feeder sheath
            <select value={form.feeder_sheath_id} onChange={(e) => setForm({ ...form, feeder_sheath_id: e.target.value })}>
              <option value="">None</option>
              {sheaths.map((sheath) => (
                <option key={sheath.id} value={sheath.id}>{sheath.cable_id} · {formatFiberCounts(sheath.fiber_counts?.length ? sheath.fiber_counts : [sheath.fiber_count])}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Feeder fiber number
            <input value={form.feeder_fiber_number} onChange={(e) => setForm({ ...form, feeder_fiber_number: e.target.value })} />
            {feeder && <span className="muted">Cable holds fibers 1–{feeder.fiber_count}</span>}
          </label>
          <label className="field">Feeds from location
            <select value={form.feed_from_location_id} onChange={(e) => setForm({ ...form, feed_from_location_id: e.target.value })}>
              <option value="">None / custom</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.asset_id ? `${location.asset_id} · ${location.name}` : location.name} · {location.site_type}
                </option>
              ))}
            </select>
          </label>
          <label className="field">Custom feed-from name
            <input
              value={form.feed_from_custom}
              onChange={(e) => setForm({ ...form, feed_from_custom: e.target.value })}
              placeholder="Optional if the feed location is not listed"
            />
          </label>
          <label className="field">Calix shelf #
            <input value={form.calix_shelf} onChange={(e) => setForm({ ...form, calix_shelf: e.target.value })} placeholder="1 or A1" />
          </label>
          <label className="field">Calix card #
            <input value={form.calix_card} onChange={(e) => setForm({ ...form, calix_card: e.target.value })} placeholder="2" />
          </label>
          <label className="field">Calix port #
            <input value={form.calix_port} onChange={(e) => setForm({ ...form, calix_port: e.target.value })} placeholder="gpon-1" />
          </label>
          <div className="field splitter-port-labels" style={{ gridColumn: "1 / -1" }}>
            Port labels
            <span className="muted"> · {splitterOutputCount(form.size) || 0} output ports for {form.size || "this size"}</span>
            <div className="splitter-port-list">
              {form.port_labels.map((label, index) => (
                <label key={index} className="splitter-port-row">
                  <span>Port {index + 1}</span>
                  <input
                    value={label}
                    onChange={(e) => setForm({
                      ...form,
                      port_labels: form.port_labels.map((item, itemIndex) => (itemIndex === index ? e.target.value : item)),
                    })}
                    placeholder={`Label for port ${index + 1}`}
                  />
                </label>
              ))}
            </div>
          </div>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save PON splitter"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete PON splitter</button>}
        </div>
      </form>
    </div>
  );
}

function withTiedFarEnd<T extends {
  origin_location_id: string;
  origin_rack: string;
  origin_panel: string;
  origin_patch: string;
  sheath_id: string;
  sheath_fiber_number: string;
  term_location_id: string;
  term_rack: string;
  term_panel: string;
  term_patch: string;
  term_sheath_fiber_number: string;
}>(
  form: T,
  panels: PatchPanel[],
  ties: PanelTie[],
  maps: PanelPortFiber[] = [],
): T {
  const locationId = Number(form.origin_location_id);
  if (!locationId || !form.origin_rack || !form.origin_panel || !form.origin_patch) return form;
  const panel = panels.find(
    (item) => item.location_id === locationId && item.rack === form.origin_rack && item.panel === form.origin_panel,
  );
  const portNumber = /^\d+$/.test(form.origin_patch) ? Number(form.origin_patch) : null;
  const mapped = panel && portNumber != null
    ? maps.find((item) => item.panel_id === panel.id && item.port === portNumber)
    : undefined;
  const tied = tiedEndForPort(ties, panels, locationId, form.origin_rack, form.origin_panel, form.origin_patch);
  if (!tied && !mapped) return form;
  return {
    ...form,
    sheath_id: mapped?.sheath_id != null
      ? String(mapped.sheath_id)
      : tied?.sheathId != null
        ? String(tied.sheathId)
        : form.sheath_id,
    sheath_fiber_number: mapped
      ? String(mapped.sheath_fiber_number)
      : tied
        ? String(tied.fiberNumber)
        : form.sheath_fiber_number,
    term_location_id: tied ? String(tied.farLocationId) : form.term_location_id,
    term_rack: tied ? tied.farRack : form.term_rack,
    term_panel: tied ? tied.farPanel : form.term_panel,
    term_patch: tied ? tied.farPatch : form.term_patch,
    term_sheath_fiber_number: tied ? String(tied.fiberNumber) : form.term_sheath_fiber_number,
  };
}

type PathPatch = {
  location_id: string;
  in_rack: string;
  in_panel: string;
  in_port: string;
  out_rack: string;
  out_panel: string;
  out_port: string;
};

function emptyPatch(): PathPatch {
  return { location_id: "", in_rack: "", in_panel: "", in_port: "", out_rack: "", out_panel: "", out_port: "" };
}

function loadPatches(
  seed: Partial<FiberView>,
  panels: PatchPanel[],
  ties: PanelTie[],
  fibers: FiberView[],
  jumpers: PortJumper[],
  sheaths: Sheath[],
): PathPatch[] {
  const panel = panels.find((item) =>
    item.location_id === seed.origin_location_id && item.rack === seed.origin_rack && item.panel === seed.origin_panel,
  );
  if (panel && seed.origin_patch) {
    const hops = orderedCircuitHops({
      panel,
      port: seed.origin_patch,
      panels,
      fibers,
      ties,
      jumpers,
      sheaths,
    });
    if (hops.length > 1) {
      const patches: PathPatch[] = [];
      for (const hop of hops.slice(1)) {
        const last = patches[patches.length - 1];
        if (last && last.location_id === String(hop.locationId) && !last.out_port) {
          last.out_rack = hop.rack;
          last.out_panel = hop.panel;
          last.out_port = String(hop.port);
        } else {
          patches.push({
            location_id: String(hop.locationId),
            in_rack: hop.rack,
            in_panel: hop.panel,
            in_port: String(hop.port),
            out_rack: "",
            out_panel: "",
            out_port: "",
          });
        }
      }
      return patches;
    }
  }
  if (seed.term_location_id && seed.term_patch) {
    return [{
      location_id: String(seed.term_location_id),
      in_rack: seed.term_rack ?? "",
      in_panel: seed.term_panel ?? "",
      in_port: seed.term_patch ?? "",
      out_rack: "",
      out_panel: "",
      out_port: "",
    }];
  }
  return [];
}

function connectorFor(panels: PatchPanel[], locationId: string, rack: string, panel: string, fallback: string): string {
  const match = findPanel(panels, Number(locationId), rack, panel);
  return match?.connector_type?.trim() || fallback || "";
}

function ConnectorTag({
  panels,
  locationId,
  rack,
  panel,
  fallback,
}: {
  panels: PatchPanel[];
  locationId: string;
  rack: string;
  panel: string;
  fallback: string;
}) {
  const connector = connectorFor(panels, locationId, rack, panel, fallback);
  if (!panel || !connector) return null;
  return <div className="connector-tag">Connector {connector}</div>;
}

function PathBuildSummary({
  startLocationId,
  startLocation,
  startRack,
  startPanel,
  startPort,
  patches,
  locations,
  panels,
  ties,
  fibers,
  jumpers,
  sheaths,
  maps,
  ignoreLabel,
}: {
  startLocationId: string;
  startLocation: string;
  startRack: string;
  startPanel: string;
  startPort: string;
  patches: PathPatch[];
  locations: Location[];
  panels: PatchPanel[];
  ties: PanelTie[];
  fibers: FiberView[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
  maps: PanelPortFiber[];
  ignoreLabel?: string | null;
}) {
  const lines: string[] = [];
  const warnings: string[] = [];
  let feet = 0;
  const hopFiber = (locationId: number, rack: string, panelName: string, port: string) => {
    const panel = findPanel(panels, locationId, rack, panelName);
    const fiber = panel ? fiberOnPort(fibers, panel.location_id, panel.rack, panel.panel, port) : null;
    const assigned = sheathFiberForPort({ panel, port, fiber, maps, ties, panels });
    if (assigned.fiberNumber == null) return " · sheath fiber not assigned";
    const colors = fiberColorInfo(assigned.fiberNumber);
    return ` · ${assigned.cableId || "sheath"} F#${assigned.fiberNumber}${colors ? ` · fiber ${colors.fiberColor.name} / tube ${colors.tubeColor.name}` : ""}`;
  };
  const startPanelRecord = findPanel(panels, Number(startLocationId), startRack, startPanel);
  if (startPort) lines.push(`Start ${startLocation} ${startRack}/${startPanel} Port ${startPort}${startPanelRecord?.connector_type ? ` · ${startPanelRecord.connector_type}` : ""}${hopFiber(Number(startLocationId), startRack, startPanel, startPort)}`);
  let previous = startPort ? { location_id: Number(startLocationId), rack: startRack, panel: startPanel, port: startPort } : null;
  if (startPanelRecord && startPort) {
    const use = portUse(startPanelRecord, Number(startPort), fibers, jumpers, null, null, ignoreLabel);
    if (use.used) warnings.push(`Starting port is in use · ${use.label}`);
  }
  for (const patch of patches) {
    const location = locations.find((item) => String(item.id) === patch.location_id)?.name ?? "Location";
    const inConnector = connectorFor(panels, patch.location_id, patch.in_rack, patch.in_panel, "");
    const outConnector = connectorFor(panels, patch.location_id, patch.out_rack, patch.out_panel, "");
    if (patch.in_port) lines.push(`Patch ${location} ${patch.in_rack}/${patch.in_panel} Port ${patch.in_port}${inConnector ? ` · ${inConnector}` : ""}${hopFiber(Number(patch.location_id), patch.in_rack, patch.in_panel, patch.in_port)}`);
    if (patch.out_port) lines.push(`Out ${location} ${patch.out_rack}/${patch.out_panel} Port ${patch.out_port}${outConnector ? ` · ${outConnector}` : ""}${hopFiber(Number(patch.location_id), patch.out_rack, patch.out_panel, patch.out_port)}`);
    const from = previous;
    if (from && patch.in_port) {
      const originPanel = panels.find((panel) => panel.location_id === from.location_id && panel.rack === from.rack && panel.panel === from.panel)
        ?? panels.find((panel) => panel.rack === from.rack && panel.panel === from.panel);
      const tied = originPanel
        ? tiedEndForPort(ties, panels, originPanel.location_id, from.rack, from.panel, from.port)
        : null;
      const fromPanel = findPanel(panels, from.location_id, from.rack, from.panel);
      const fromFiber = fromPanel ? fiberOnPort(fibers, fromPanel.location_id, fromPanel.rack, fromPanel.panel, from.port) : null;
      const assigned = sheathFiberForPort({ panel: fromPanel, port: from.port, fiber: fromFiber, maps, ties, panels });
      const sheath = assigned.sheathId ? sheaths.find((item) => item.id === assigned.sheathId) : tied?.sheathId ? sheaths.find((item) => item.id === tied.sheathId) : null;
      if (sheath) feet += pathLengthMeters(sheath.route) * 3.280839895;
    }
    const inPanel = findPanel(panels, Number(patch.location_id), patch.in_rack, patch.in_panel);
    if (inPanel && patch.in_port) {
      const use = portUse(inPanel, Number(patch.in_port), fibers, jumpers, null, null, ignoreLabel);
      if (use.used) warnings.push(`${location} port ${patch.in_port} is in use · ${use.label}`);
    }
    previous = patch.out_port
      ? { location_id: Number(patch.location_id), rack: patch.out_rack, panel: patch.out_panel, port: patch.out_port }
      : { location_id: Number(patch.location_id), rack: patch.in_rack, panel: patch.in_panel, port: patch.in_port };
  }
  return (
    <div className="card" style={{ marginTop: 8 }}>
      <h3>Path so far</h3>
      {lines.length === 0 ? <p className="muted">Choose the starting point.</p> : lines.map((line, index) => <div key={`${index}-${line}`}>{line}</div>)}
      <div className="muted">Running length {feet ? `${feet.toFixed(1)} ft` : "not mapped yet"}</div>
      {warnings.map((warning) => <p className="error" key={warning}>{warning}</p>)}
    </div>
  );
}

export function FiberForm({
  initial,
  locations,
  sheaths,
  panels,
  panelTies,
  panelPortFibers,
  fibers,
  jumpers,
  ignoreLabel,
  preset,
  onCancel,
  onSave,
  onDelete,
  onAssignPortFibers,
  onDeleteAttachment,
  onAttachmentsChanged,
}: {
  initial?: FiberView | null;
  locations: Location[];
  sheaths: Sheath[];
  panels: PatchPanel[];
  panelTies: PanelTie[];
  panelPortFibers: PanelPortFiber[];
  fibers: FiberView[];
  jumpers: PortJumper[];
  ignoreLabel?: string | null;
  preset?: Partial<FiberView> | null;
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
  onAssignPortFibers?: (panel: PatchPanel) => void;
  onDeleteAttachment?: (attachment: CircuitAttachment) => void;
  onAttachmentsChanged?: () => void;
}) {
  const seed = initial ?? preset ?? {};
  const [form, setForm] = useState(() => withTiedFarEnd({
    circuit_id: seed.circuit_id ?? "",
    customer_id: seed.customer_id ?? "",
    circuit_type: seed.circuit_type ?? "",
    circuit_speed: seed.circuit_speed ?? "",
    services: normalizeServices(seed.services),
    fiber_type: seed.fiber_type ?? "SMF OS2",
    connector_type: seed.connector_type ?? DEFAULT_CONNECTOR,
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
    path_hops: (seed.path_hops ?? []).map((hop) => ({
      location_id: String(hop.location_id),
      rack: hop.rack,
      panel: hop.panel,
      patch: hop.patch,
    })),
  }, panels, panelTies, panelPortFibers));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [patches, setPatches] = useState(() => loadPatches(seed, panels, panelTies, fibers, jumpers, sheaths));
  const selectedSheath = sheaths.find((sheath) => String(sheath.id) === form.sheath_id);
  const tiedEnd = tiedEndForPort(
    panelTies,
    panels,
    Number(form.origin_location_id),
    form.origin_rack,
    form.origin_panel,
    form.origin_patch,
  );

  function updateOrigin(patch: Partial<typeof form>) {
    setForm((current) => {
      const next = withTiedFarEnd({ ...current, ...patch }, panels, panelTies, panelPortFibers);
      const locationId = Number(next.origin_location_id);
      const panel = findPanel(panels, locationId, next.origin_rack, next.origin_panel);
      const portNumber = /^\d+$/.test(next.origin_patch) ? Number(next.origin_patch) : null;
      const mapped = panel && portNumber != null
        ? panelPortFibers.find((item) => item.panel_id === panel.id && item.port === portNumber)
        : undefined;
      const tied = tiedEndForPort(panelTies, panels, locationId, next.origin_rack, next.origin_panel, next.origin_patch);
      if (mapped || tied) return next;
      const sameSaved = Boolean(
        initial &&
        initial.origin_location_id === locationId &&
        initial.origin_rack === next.origin_rack &&
        initial.origin_panel === next.origin_panel &&
        padPort(initial.origin_patch) === padPort(next.origin_patch || ""),
      );
      if (sameSaved) return next;
      return { ...next, sheath_id: "", sheath_fiber_number: "" };
    });
  }

  function assignFor(locationId: string, rack: string, panelName: string, port: string, fallback: FiberView | null) {
    const panel = findPanel(panels, Number(locationId), rack, panelName);
    const fiber = fallback ?? (panel && port ? fiberOnPort(fibers, panel.location_id, panel.rack, panel.panel, port) : null);
    return {
      panel,
      display: sheathFiberForPort({ panel, port, fiber, maps: panelPortFibers, ties: panelTies, panels }),
    };
  }

  const startAssign = assignFor(
    form.origin_location_id,
    form.origin_rack,
    form.origin_panel,
    form.origin_patch,
    initial &&
      initial.origin_location_id === Number(form.origin_location_id) &&
      initial.origin_rack === form.origin_rack &&
      initial.origin_panel === form.origin_panel &&
      padPort(initial.origin_patch) === padPort(form.origin_patch)
      ? initial
      : null,
  );

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            const startConnector = connectorFor(panels, form.origin_location_id, form.origin_rack, form.origin_panel, form.connector_type);
            const savedStart = startAssign.display;
            const firstIn = patches[0]
              ? assignFor(patches[0].location_id, patches[0].in_rack, patches[0].in_panel, patches[0].in_port, null).display
              : null;
            if (!form.circuit_id.trim() && patches.length > 0) throw new Error("Path label is required to save a path");
            const start = {
              location_id: Number(form.origin_location_id),
              rack: form.origin_rack,
              panel: form.origin_panel,
              port: form.origin_patch,
            };
            const stops = [
              { location_id: start.location_id, in_port: null, out_port: start },
              ...patches.map((patch, index) => ({
                location_id: Number(patch.location_id),
                in_port: { location_id: Number(patch.location_id), rack: patch.in_rack, panel: patch.in_panel, port: patch.in_port },
                out_port: patch.out_port && index < patches.length - 1
                  ? { location_id: Number(patch.location_id), rack: patch.out_rack, panel: patch.out_panel, port: patch.out_port }
                  : patch.out_port
                    ? { location_id: Number(patch.location_id), rack: patch.out_rack, panel: patch.out_panel, port: patch.out_port }
                    : null,
              })),
            ];
            if (patches.length > 0 && patches[patches.length - 1].out_port) {
              throw new Error("The last patch is the end point. Leave its OUT port empty, or add another patch after it.");
            }
            if (patches.slice(0, -1).some((patch) => !patch.out_port)) {
              throw new Error("Each patch before the end point needs an OUT port.");
            }
            await onSave({
              ...form,
              connector_type: startConnector || form.connector_type.trim(),
              origin_location_id: Number(form.origin_location_id),
              sheath_id: savedStart.sheathId ?? (form.sheath_id ? Number(form.sheath_id) : null),
              sheath_fiber_number: savedStart.fiberNumber,
              term_location_id: patches[0] ? Number(patches[0].location_id) : null,
              term_rack: patches[0]?.in_rack || null,
              term_panel: patches[0]?.in_panel || null,
              term_patch: patches[0]?.in_port || null,
              term_sheath_fiber_number: firstIn?.fiberNumber ?? (form.term_sheath_fiber_number ? Number(form.term_sheath_fiber_number) : null),
              path_hops: [],
              stops: patches.length > 0 ? stops : undefined,
              replace_label: initial?.path_label || initial?.circuit_id || undefined,
              create_missing_ties: true,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save fiber record");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? "Edit circuit" : "New fiber record"}</h2>
        <div className="form-grid">
          <label className="field">Path label / Circuit ID<input value={form.circuit_id} onChange={(e) => setForm({ ...form, circuit_id: e.target.value })} /></label>
          <label className="field">Customer ID<input value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })} /></label>
          <label className="field">Fiber type
            <select value={form.fiber_type} onChange={(e) => setForm({ ...form, fiber_type: e.target.value })}>
              {FIBER_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="field">Status
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {FIBER_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <PresetField
            label="Circuit type"
            value={form.circuit_type}
            presets={CIRCUIT_TYPES}
            onChange={(circuit_type) => setForm({ ...form, circuit_type })}
          />
          <PresetField
            label="Speed"
            value={form.circuit_speed}
            presets={CIRCUIT_SPEEDS}
            onChange={(circuit_speed) => setForm({ ...form, circuit_speed })}
          />
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            Services
            <div className="service-chips">
              {CIRCUIT_SERVICES.map((service) => {
                const selected = form.services.some((item) => item.toLowerCase() === service.toLowerCase());
                return (
                  <button
                    key={service}
                    type="button"
                    className={`btn service-chip${selected ? " selected" : ""}`}
                    aria-pressed={selected}
                    onClick={() => setForm({
                      ...form,
                      services: selected
                        ? form.services.filter((item) => item.toLowerCase() !== service.toLowerCase())
                        : [...form.services, service],
                    })}
                  >
                    {service}
                  </button>
                );
              })}
            </div>
            <OtherService
              services={form.services}
              onChange={(services) => setForm({ ...form, services })}
            />
          </div>
          <label className="field">Sheath / cable
            <select value={form.sheath_id} onChange={(e) => setForm({ ...form, sheath_id: e.target.value })}>
              <option value="">None</option>
              {sheaths.map((sheath) => <option key={sheath.id} value={sheath.id}>{sheath.cable_id} · {formatFiberCounts(sheath.fiber_counts?.length ? sheath.fiber_counts : [sheath.fiber_count])} · {sheath.name}</option>)}
            </select>
            <span className="muted">Filled from the starting port when that port has a sheath fiber. Each later hop uses its own port assignment.</span>
          </label>
          {tiedEnd && (
            <p className="muted" style={{ gridColumn: "1 / -1", margin: 0 }}>
              Tied ports: this fiber lands on {tiedEnd.farLocationName} rack {tiedEnd.farRack} panel {tiedEnd.farPanel} port {tiedEnd.farPatch} fiber {tiedEnd.fiberNumber}. Route: {tiedEnd.fiberCount} ct{tiedEnd.direction ? ` · ${tiedEnd.direction}` : ""}{tiedEnd.cableId ? ` · ${tiedEnd.cableId}` : " · No map route"}.
            </p>
          )}
          <label className="field">Starting point location
            <select
              value={form.origin_location_id}
              onChange={(e) => {
                const next = patchAfterLocation(panels, e.target.value);
                updateOrigin({ origin_location_id: e.target.value, origin_rack: next.rack, origin_panel: next.panel, origin_patch: next.port });
              }}
              required
            >
              <option value="">Select location</option>
              {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <PatchPicker
            locationId={form.origin_location_id ? Number(form.origin_location_id) : null}
            panels={panels}
            fibers={fibers}
            jumpers={jumpers}
            ignoreFiberId={initial?.id}
            ignoreLabel={ignoreLabel}
            required
            value={{ rack: form.origin_rack, panel: form.origin_panel, port: form.origin_patch }}
            onChange={(next) => updateOrigin({ origin_rack: next.rack, origin_panel: next.panel, origin_patch: next.port })}
            rackLabel="Starting rack"
            panelLabel="Starting panel"
            portLabel="Starting port"
          />
          <ConnectorTag panels={panels} locationId={form.origin_location_id} rack={form.origin_rack} panel={form.origin_panel} fallback={form.connector_type} />
          {form.origin_patch && (
            <PortFiberAssign display={startAssign.display} panel={startAssign.panel} onAssign={onAssignPortFibers} />
          )}
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            Path patches
            <span className="muted">Add each next patch in order. The last patch is the end point. If a stop goes in and out, fill the OUT port and the jumper is created on save.</span>
            {patches.map((patch, index) => {
              const last = index === patches.length - 1;
              return (
                <div className="card" key={index} style={{ marginTop: 8 }}>
                  <h3>{last ? `Patch ${index + 1} · End point` : `Patch ${index + 1}`}</h3>
                  <label className="field">Location
                    <select
                      value={patch.location_id}
                      onChange={(e) => {
                        const next = patchAfterLocation(panels, e.target.value);
                        setPatches((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, location_id: e.target.value, in_rack: next.rack, in_panel: next.panel, in_port: "", out_rack: next.rack, out_panel: next.panel, out_port: "" } : item));
                      }}
                    >
                      <option value="">Select location</option>
                      {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                    </select>
                  </label>
                  <div className="form-grid">
                    <PatchPicker
                      locationId={patch.location_id ? Number(patch.location_id) : null}
                      panels={panels}
                      fibers={fibers}
                      jumpers={jumpers}
                      ignoreFiberId={initial?.id}
                      ignoreLabel={ignoreLabel}
                      value={{ rack: patch.in_rack, panel: patch.in_panel, port: patch.in_port }}
                      onChange={(next) => setPatches((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, in_rack: next.rack, in_panel: next.panel, in_port: next.port } : item))}
                      rackLabel="IN rack"
                      panelLabel="IN panel"
                      portLabel="IN port"
                    />
                  </div>
                  <ConnectorTag panels={panels} locationId={patch.location_id} rack={patch.in_rack} panel={patch.in_panel} fallback={form.connector_type} />
                  {patch.in_port && (() => {
                    const assigned = assignFor(patch.location_id, patch.in_rack, patch.in_panel, patch.in_port, null);
                    return <PortFiberAssign display={assigned.display} panel={assigned.panel} onAssign={onAssignPortFibers} />;
                  })()}
                  <div className="form-grid">
                    <PatchPicker
                      locationId={patch.location_id ? Number(patch.location_id) : null}
                      panels={panels}
                      fibers={fibers}
                      jumpers={jumpers}
                      ignoreFiberId={initial?.id}
                      ignoreLabel={ignoreLabel}
                      value={{ rack: patch.out_rack, panel: patch.out_panel, port: patch.out_port }}
                      onChange={(next) => setPatches((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, out_rack: next.rack, out_panel: next.panel, out_port: next.port } : item))}
                      rackLabel="OUT rack"
                      panelLabel="OUT panel"
                      portLabel="OUT port, if this stop continues"
                    />
                  </div>
                  {patch.out_panel && <ConnectorTag panels={panels} locationId={patch.location_id} rack={patch.out_rack} panel={patch.out_panel} fallback={form.connector_type} />}
                  {patch.out_port && (() => {
                    const assigned = assignFor(patch.location_id, patch.out_rack, patch.out_panel, patch.out_port, null);
                    return <PortFiberAssign display={assigned.display} panel={assigned.panel} onAssign={onAssignPortFibers} />;
                  })()}
                  <div className="row-actions">
                    <button className="btn" type="button" disabled={index === 0} onClick={() => setPatches((current) => {
                      const next = [...current];
                      [next[index - 1], next[index]] = [next[index], next[index - 1]];
                      return next;
                    })}>Move up</button>
                    <button className="btn" type="button" disabled={last} onClick={() => setPatches((current) => {
                      const next = [...current];
                      [next[index + 1], next[index]] = [next[index], next[index + 1]];
                      return next;
                    })}>Move down</button>
                    <button className="btn" type="button" onClick={() => setPatches((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove patch</button>
                  </div>
                </div>
              );
            })}
            <button
              className="btn"
              type="button"
              onClick={() => {
                const previous = patches[patches.length - 1];
                const from = previous
                  ? (previous.out_port
                    ? { location_id: Number(previous.location_id), rack: previous.out_rack, panel: previous.out_panel, port: previous.out_port }
                    : null)
                  : { location_id: Number(form.origin_location_id), rack: form.origin_rack, panel: form.origin_panel, port: form.origin_patch };
                const tied = from && from.location_id && from.rack && from.panel && from.port
                  ? tiedEndForPort(panelTies, panels, from.location_id, from.rack, from.panel, from.port)
                  : null;
                const next = emptyPatch();
                if (tied) {
                  next.location_id = String(tied.farLocationId);
                  next.in_rack = tied.farRack;
                  next.in_panel = tied.farPanel;
                  next.in_port = tied.farPatch;
                }
                setPatches((current) => [...current, next]);
              }}
            >
              Add patch
            </button>
            <PathBuildSummary
              startLocationId={form.origin_location_id}
              startLocation={locations.find((location) => String(location.id) === form.origin_location_id)?.name ?? ""}
              startRack={form.origin_rack}
              startPanel={form.origin_panel}
              startPort={form.origin_patch}
              patches={patches}
              locations={locations}
              panels={panels}
              ties={panelTies}
              fibers={fibers}
              jumpers={jumpers}
              sheaths={sheaths}
              maps={panelPortFibers}
              ignoreLabel={ignoreLabel}
            />
          </div>
          {selectedSheath && (
            <p className="muted" style={{ gridColumn: "1 / -1", margin: 0 }}>
              Overall fiber length uses the mapped route of {selectedSheath.cable_id}.
            </p>
          )}
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <div style={{ gridColumn: "1 / -1" }}>
            {initial?.id && onDeleteAttachment ? (
              <CircuitAttachments
                label={initial.path_label || initial.circuit_id || ""}
                fiberId={initial.id}
                onDelete={onDeleteAttachment}
                onChanged={onAttachmentsChanged}
              />
            ) : (
              <p className="muted">Save the circuit first, then attach OTDR files and paperwork from the circuit detail or by editing it.</p>
            )}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save fiber record"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete circuit</button>}
        </div>
      </form>
    </div>
  );
}

function defaultTieCount(
  panelA: PatchPanel | undefined,
  panelB: PatchPanel | undefined,
  fiberCount: number,
  aStart: number,
  bStart: number,
  fiberStart: number,
): number {
  const limits = [
    panelA ? panelA.port_count - aStart + 1 : 0,
    panelB ? panelB.port_count - bStart + 1 : 0,
    fiberCount > 0 ? fiberCount - fiberStart + 1 : 0,
  ].filter((value) => value > 0);
  return limits.length ? Math.min(...limits) : 24;
}

export function PanelTieForm({
  initial,
  locations,
  panels,
  sheaths,
  fibers,
  jumpers,
  preset,
  onCancel,
  onSave,
  onDelete,
}: {
  initial?: PanelTie | null;
  locations: Location[];
  panels: PatchPanel[];
  sheaths: Sheath[];
  fibers: FiberView[];
  jumpers: PortJumper[];
  preset?: Partial<PanelTie> | null;
  onCancel: () => void;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onDelete?: () => void;
}) {
  const seed = initial ?? preset ?? {};
  const seedDirection = seed.direction ?? "";
  const seedPanelA = panels.find((panel) => panel.id === seed.a_panel_id);
  const seedPanelB = panels.find((panel) => panel.id === seed.b_panel_id);
  const [form, setForm] = useState({
    sheath_id: seed.sheath_id?.toString() ?? "",
    a_location_id: seedPanelA ? String(seedPanelA.location_id) : "",
    b_location_id: seedPanelB ? String(seedPanelB.location_id) : "",
    a_rack: seedPanelA?.rack ?? "",
    b_rack: seedPanelB?.rack ?? "",
    a_panel_name: seedPanelA?.panel ?? "",
    b_panel_name: seedPanelB?.panel ?? "",
    a_panel_id: seed.a_panel_id?.toString() ?? "",
    b_panel_id: seed.b_panel_id?.toString() ?? "",
    a_start_port: seed.a_start_port ? String(seed.a_start_port).padStart(2, "0") : "",
    b_start_port: seed.b_start_port ? String(seed.b_start_port).padStart(2, "0") : "",
    sheath_start_fiber: String(seed.sheath_start_fiber ?? 1),
    port_count: String(seed.port_count ?? 24),
    fiber_counts: (seed.fiber_counts?.length ? seed.fiber_counts : [seed.fiber_count ?? 24]).map(String),
    direction: seedDirection,
    custom_direction: seedDirection !== "" && !ROUTE_DIRECTIONS.includes(seedDirection as (typeof ROUTE_DIRECTIONS)[number]),
    notes: seed.notes ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const sheath = sheaths.find((item) => String(item.id) === form.sheath_id);
  const panelA = panels.find((item) => String(item.id) === form.a_panel_id);
  const panelB = panels.find((item) => String(item.id) === form.b_panel_id);
  const panelsAt = (locationId: number | null | undefined) =>
    panels.filter((panel) => locationId == null || panel.location_id === locationId);

  function applyDefaults(next: typeof form) {
    const nextA = panels.find((item) => String(item.id) === next.a_panel_id);
    const nextB = panels.find((item) => String(item.id) === next.b_panel_id);
    const aStart = Number(next.a_start_port) || 1;
    const bStart = Number(next.b_start_port) || 1;
    const fiberStart = Number(next.sheath_start_fiber) || 1;
    const fiberCount = totalFiberCount(next.fiber_counts.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0));
    return {
      ...next,
      port_count: String(defaultTieCount(nextA, nextB, fiberCount, aStart, bStart, fiberStart)),
    };
  }

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            if (!form.direction.trim()) throw new Error("Route direction is required");
            await onSave({
              sheath_id: form.sheath_id ? Number(form.sheath_id) : null,
              a_panel_id: Number(form.a_panel_id),
              b_panel_id: Number(form.b_panel_id),
              a_start_port: Number(form.a_start_port),
              b_start_port: Number(form.b_start_port),
              sheath_start_fiber: Number(form.sheath_start_fiber),
              port_count: Number(form.port_count),
              fiber_counts: form.fiber_counts.map((value) => Number(value)),
              fiber_count: totalFiberCount(form.fiber_counts.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0)),
              direction: form.direction.trim(),
              notes: form.notes,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save panel tie");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initial?.id ? "Edit panel tie" : "Tie patch panels"}</h2>
        <p className="muted">
          Tie a panel at one location to a panel at another location. Record the route fiber count and direction. A map route is optional. Matching ports stay together when you assign a fiber.
        </p>
        <div className="form-grid">
          <FiberCountEditor
            values={form.fiber_counts}
            onChange={(fiber_counts) => setForm(applyDefaults({ ...form, fiber_counts }))}
          />
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            Route direction
            <div className="size-presets">
              {ROUTE_DIRECTIONS.map((direction) => (
                <button
                  key={direction}
                  type="button"
                  className={`btn ${!form.custom_direction && form.direction === direction ? "primary" : ""}`}
                  onClick={() => setForm({ ...form, direction, custom_direction: false })}
                >
                  {direction}
                </button>
              ))}
              <button
                type="button"
                className={`btn ${form.custom_direction ? "primary" : ""}`}
                onClick={() => setForm({ ...form, custom_direction: true, direction: form.custom_direction ? form.direction : "" })}
              >
                Custom
              </button>
            </div>
            {form.custom_direction && (
              <input
                value={form.direction}
                onChange={(e) => setForm({ ...form, direction: e.target.value })}
                placeholder="North along Hwy 515"
                required
              />
            )}
          </div>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Map route / sheath
            <select
              value={form.sheath_id}
              onChange={(e) => {
                const nextSheath = sheaths.find((item) => String(item.id) === e.target.value);
                const nextA = nextSheath ? panelsAt(nextSheath.from_location_id)[0] : panels.find((panel) => String(panel.id) === form.a_panel_id);
                const nextB = nextSheath
                  ? panelsAt(nextSheath.to_location_id).find((panel) => panel.id !== nextA?.id)
                  : panels.find((panel) => String(panel.id) === form.b_panel_id);
                setForm(applyDefaults({
                  ...form,
                  sheath_id: e.target.value,
                  fiber_counts: nextSheath
                    ? (nextSheath.fiber_counts?.length ? nextSheath.fiber_counts : [nextSheath.fiber_count]).map(String)
                    : form.fiber_counts,
                  a_location_id: nextA ? String(nextA.location_id) : form.a_location_id,
                  b_location_id: nextB ? String(nextB.location_id) : form.b_location_id,
                  a_rack: nextA?.rack ?? form.a_rack,
                  b_rack: nextB?.rack ?? form.b_rack,
                  a_panel_name: nextA?.panel ?? form.a_panel_name,
                  b_panel_name: nextB?.panel ?? form.b_panel_name,
                  a_panel_id: nextA ? String(nextA.id) : form.a_panel_id,
                  b_panel_id: nextB ? String(nextB.id) : form.b_panel_id,
                }));
              }}
            >
              <option value="">No map route</option>
              {sheaths.map((item) => (
                <option key={item.id} value={item.id}>{item.cable_id} · {formatFiberCounts(item.fiber_counts?.length ? item.fiber_counts : [item.fiber_count])} · {item.name}</option>
              ))}
            </select>
            <span className="muted">Optional. Leave this empty to tie the panels with fiber count and direction only.</span>
          </label>
          <label className="field">Near-end location
            <select
              value={form.a_location_id}
              onChange={(e) => {
                const next = patchAfterLocation(panels, e.target.value);
                setForm(applyDefaults({
                  ...form,
                  a_location_id: e.target.value,
                  a_rack: next.rack,
                  a_panel_name: next.panel,
                  a_start_port: next.port,
                  a_panel_id: "",
                }));
              }}
              required
            >
              <option value="">Select location</option>
              {locations
                .filter((location) => !sheath?.from_location_id || location.id === sheath.from_location_id)
                .map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <PatchPicker
            locationId={form.a_location_id ? Number(form.a_location_id) : null}
            panels={panels}
            fibers={fibers}
            jumpers={jumpers}
            required
            value={{ rack: form.a_rack, panel: form.a_panel_name, port: form.a_start_port }}
            onChange={(next) => {
              const panel = form.a_location_id ? findPanel(panels, Number(form.a_location_id), next.rack, next.panel) : null;
              setForm(applyDefaults({
                ...form,
                a_rack: next.rack,
                a_panel_name: next.panel,
                a_start_port: next.port,
                a_panel_id: panel ? String(panel.id) : "",
              }));
            }}
            rackLabel="Near-end rack"
            panelLabel="Near-end panel"
            portLabel="Near-end start port"
          />
          <label className="field">Far-end location
            <select
              value={form.b_location_id}
              onChange={(e) => {
                const next = patchAfterLocation(panels, e.target.value);
                setForm(applyDefaults({
                  ...form,
                  b_location_id: e.target.value,
                  b_rack: next.rack,
                  b_panel_name: next.panel,
                  b_start_port: next.port,
                  b_panel_id: "",
                }));
              }}
              required
            >
              <option value="">Select location</option>
              {locations
                .filter((location) => location.id !== Number(form.a_location_id) && (!sheath?.to_location_id || location.id === sheath.to_location_id))
                .map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
          <PatchPicker
            locationId={form.b_location_id ? Number(form.b_location_id) : null}
            panels={panels}
            fibers={fibers}
            jumpers={jumpers}
            required
            value={{ rack: form.b_rack, panel: form.b_panel_name, port: form.b_start_port }}
            onChange={(next) => {
              const panel = form.b_location_id ? findPanel(panels, Number(form.b_location_id), next.rack, next.panel) : null;
              setForm(applyDefaults({
                ...form,
                b_rack: next.rack,
                b_panel_name: next.panel,
                b_start_port: next.port,
                b_panel_id: panel ? String(panel.id) : "",
              }));
            }}
            rackLabel="Far-end rack"
            panelLabel="Far-end panel"
            portLabel="Far-end start port"
          />
          <label className="field">Sheath start fiber
            <input value={form.sheath_start_fiber} onChange={(e) => setForm(applyDefaults({ ...form, sheath_start_fiber: e.target.value }))} required />
          </label>
          <label className="field">Tied ports / fibers
            <input value={form.port_count} onChange={(e) => setForm({ ...form, port_count: e.target.value })} required />
            {panelA && panelB && (
              <span className="muted">
                Maps {panelA.location_name} ports {form.a_start_port}–{Number(form.a_start_port) + Number(form.port_count) - 1}
                {" "}to {panelB.location_name} ports {form.b_start_port}–{Number(form.b_start_port) + Number(form.port_count) - 1}
                {" "}on {formatFiberCounts(form.fiber_counts.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0))} fibers {form.sheath_start_fiber}–{Number(form.sheath_start_fiber) + Number(form.port_count) - 1}
                {form.direction ? ` · ${form.direction}` : ""}.
              </span>
            )}
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
        </div>
        {locations.length === 0 && <p className="muted">Add locations and panels before tying them.</p>}
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save panel tie"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          {initial?.id && onDelete && <button className="btn danger" type="button" onClick={onDelete}>Delete panel tie</button>}
        </div>
      </form>
    </div>
  );
}

export function PanelFiberBatchForm({
  panel,
  sheaths,
  maps,
  stacked,
  onCancel,
  onSave,
}: {
  panel: PatchPanel;
  sheaths: Sheath[];
  maps: PanelPortFiber[];
  stacked?: boolean;
  onCancel: () => void;
  onSave: (value: { sheath_id: number | null; ports: { port: number; sheath_fiber_number: number | null }[] }) => Promise<void>;
}) {
  const existing = new Map(maps.filter((item) => item.panel_id === panel.id).map((item) => [item.port, item]));
  const [sheathId, setSheathId] = useState(existing.values().next().value?.sheath_id?.toString() ?? "");
  const [startPos, setStartPos] = useState("1");
  const [endPos, setEndPos] = useState(String(panel.port_count));
  const [startFiber, setStartFiber] = useState("1");
  const [step, setStep] = useState("1");
  const [rows, setRows] = useState(() =>
    Array.from({ length: panel.port_count }, (_, index) => {
      const port = index + 1;
      return { port, fiber: existing.get(port)?.sheath_fiber_number?.toString() ?? "" };
    }),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function applyRange() {
    const start = Number(startPos);
    const end = Number(endPos);
    const fiberStart = Number(startFiber);
    const fiberStep = Number(step) || 1;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > panel.port_count || start > end) {
      setError("Choose a valid start and end position on this panel");
      return;
    }
    if (!Number.isInteger(fiberStart) || fiberStart < 1) {
      setError("Starting sheath fiber number must be 1 or higher");
      return;
    }
    setError("");
    setRows((current) =>
      current.map((row) => {
        if (row.port < start || row.port > end) return row;
        return { ...row, fiber: String(fiberStart + (row.port - start) * fiberStep) };
      }),
    );
  }

  function clearRange() {
    const start = Number(startPos);
    const end = Number(endPos);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > panel.port_count || start > end) {
      setError("Choose a valid start and end position on this panel");
      return;
    }
    setError("");
    setRows((current) => current.map((row) => (row.port >= start && row.port <= end ? { ...row, fiber: "" } : row)));
  }

  return (
    <div className={`modal-backdrop${stacked ? " stacked" : ""}`}>
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            await onSave({
              sheath_id: sheathId ? Number(sheathId) : null,
              ports: rows.map((row) => ({
                port: row.port,
                sheath_fiber_number: row.fiber.trim() ? Number(row.fiber) : null,
              })),
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save sheath fiber numbers");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>Batch set sheath fibers</h2>
        <p className="muted">
          {panel.location_name} · Rack {panel.rack} · Panel {panel.panel}. Fill a range, then edit any position before saving.
        </p>
        <div className="form-grid">
          <label className="field">Start position
            <select value={startPos} onChange={(e) => setStartPos(e.target.value)}>
              {Array.from({ length: panel.port_count }, (_, index) => index + 1).map((port) => (
                <option key={port} value={String(port)}>Port {String(port).padStart(2, "0")}</option>
              ))}
            </select>
          </label>
          <label className="field">End position
            <select value={endPos} onChange={(e) => setEndPos(e.target.value)}>
              {Array.from({ length: panel.port_count }, (_, index) => index + 1).map((port) => (
                <option key={port} value={String(port)}>Port {String(port).padStart(2, "0")}</option>
              ))}
            </select>
          </label>
          <label className="field">Starting sheath fiber #
            <input value={startFiber} onChange={(e) => setStartFiber(e.target.value)} inputMode="numeric" />
          </label>
          <label className="field">Step
            <input value={step} onChange={(e) => setStep(e.target.value)} inputMode="numeric" />
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>Sheath / cable
            <select value={sheathId} onChange={(e) => setSheathId(e.target.value)}>
              <option value="">No sheath attached</option>
              {sheaths.map((sheath) => (
                <option key={sheath.id} value={sheath.id}>{sheath.cable_id} · {sheath.fiber_count} ct</option>
              ))}
            </select>
          </label>
        </div>
        <div className="row-actions">
          <button className="btn primary" type="button" onClick={applyRange}>Fill range</button>
          <button className="btn" type="button" onClick={clearRange}>Clear range</button>
        </div>
        <div className="port-fiber-list">
          {rows.map((row) => (
            <label key={row.port} className="port-fiber-row">
              <span>Pos {String(row.port).padStart(2, "0")}</span>
              <input
                value={row.fiber}
                onChange={(e) => setRows((current) => current.map((item) => item.port === row.port ? { ...item, fiber: e.target.value } : item))}
                inputMode="numeric"
                placeholder="F#"
              />
            </label>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save sheath fibers"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
