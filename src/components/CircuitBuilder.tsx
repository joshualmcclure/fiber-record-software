"use client";

import { useMemo, useState } from "react";
import { PatchPicker, patchAfterLocation } from "@/components/PatchPicker";
import { api } from "@/lib/client";
import { pathLengthMeters } from "@/lib/geo";
import { padPort, tiedEndForPort } from "@/lib/panelTies";
import { fiberColorInfo } from "@/lib/tia598";
import { findPanel, portUse } from "@/lib/portOccupancy";
import { panelPrimaryLabel } from "@/lib/panelLabel";
import type { CircuitPort, CircuitStop } from "@/lib/circuitBuild";
import type { FiberView, Location, PanelTie, PatchPanel, PortJumper, Sheath } from "@/lib/types";

type DraftStop = {
  location_id: string;
  in_rack: string;
  in_panel: string;
  in_port: string;
  out_rack: string;
  out_panel: string;
  out_port: string;
};

const emptyStop = (): DraftStop => ({
  location_id: "",
  in_rack: "",
  in_panel: "",
  in_port: "",
  out_rack: "",
  out_panel: "",
  out_port: "",
});

function portOf(stop: DraftStop, side: "in" | "out"): CircuitPort | null {
  const rack = side === "in" ? stop.in_rack : stop.out_rack;
  const panel = side === "in" ? stop.in_panel : stop.out_panel;
  const port = side === "in" ? stop.in_port : stop.out_port;
  if (!stop.location_id || !rack || !panel || !port) return null;
  return { location_id: Number(stop.location_id), rack, panel, port };
}

export function CircuitBuilder({
  locations,
  panels,
  ties,
  fibers,
  jumpers,
  sheaths,
  initialLabel,
  onCancel,
  onSaved,
}: {
  locations: Location[];
  panels: PatchPanel[];
  ties: PanelTie[];
  fibers: FiberView[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
  initialLabel?: string;
  onCancel: () => void;
  onSaved: (label: string) => Promise<void>;
}) {
  const [label, setLabel] = useState(initialLabel ?? "");
  const [stops, setStops] = useState<DraftStop[]>([emptyStop(), emptyStop()]);
  const [createTies, setCreateTies] = useState(true);
  const [fiberCount, setFiberCount] = useState("24");
  const [direction, setDirection] = useState("Toward Z");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function updateStop(index: number, patch: Partial<DraftStop>) {
    setStops((current) => current.map((stop, stopIndex) => (stopIndex === index ? { ...stop, ...patch } : stop)));
  }

  function suggestNext(index: number) {
    const from = portOf(stops[index], index === 0 ? "out" : "out");
    if (!from) return;
    const tied = tiedEndForPort(ties, panels, from.location_id, from.rack, from.panel, from.port);
    if (!tied) return;
    setStops((current) => current.map((stop, stopIndex) => {
      if (stopIndex !== index + 1) return stop;
      return {
        ...stop,
        location_id: String(tied.farLocationId),
        in_rack: tied.farRack,
        in_panel: tied.farPanel,
        in_port: tied.farPatch,
      };
    }));
  }

  const summary = useMemo(() => {
    const lines: string[] = [];
    let feet = 0;
    const hopLabel = (location: string, locationId: string, rack: string, panelName: string, port: string) => {
      const panel = findPanel(panels, Number(locationId), rack, panelName);
      return `${location} ${panelPrimaryLabel(panel)} (${rack}/${panelName}) Port ${padPort(port)}`;
    };
    stops.forEach((stop, index) => {
      const location = locations.find((item) => String(item.id) === stop.location_id)?.name ?? "Location";
      if (index === 0 && stop.out_port) lines.push(`A ${hopLabel(location, stop.location_id, stop.out_rack, stop.out_panel, stop.out_port)}`);
      if (index > 0 && stop.in_port) lines.push(`IN ${hopLabel(location, stop.location_id, stop.in_rack, stop.in_panel, stop.in_port)}`);
      if (index > 0 && index < stops.length - 1 && stop.out_port) lines.push(`OUT ${hopLabel(location, stop.location_id, stop.out_rack, stop.out_panel, stop.out_port)}`);
      if (index === stops.length - 1 && stop.in_port) lines.push(`Z ${hopLabel(location, stop.location_id, stop.in_rack, stop.in_panel, stop.in_port)}`);
      const out = portOf(stop, "out");
      if (out && index < stops.length - 1) {
        const tied = tiedEndForPort(ties, panels, out.location_id, out.rack, out.panel, out.port);
        const sheath = tied?.sheathId ? sheaths.find((item) => item.id === tied.sheathId) : null;
        if (sheath) feet += pathLengthMeters(sheath.route) * 3.280839895;
        const colors = fiberColorInfo(tied?.fiberNumber ?? null);
        if (tied) lines.push(`Fiber ${tied.fiberNumber}${colors ? ` · ${colors.fiberColor.name} / ${colors.tubeColor.name}` : ""}${tied.cableId ? ` · ${tied.cableId}` : ""}`);
      }
    });
    return { lines, feet };
  }, [stops, locations, ties, panels, sheaths]);

  const warnings = stops.flatMap((stop, index) => {
    const ports = [index > 0 ? portOf(stop, "in") : null, index < stops.length - 1 ? portOf(stop, "out") : null].filter((port): port is CircuitPort => port != null);
    return ports.flatMap((port) => {
      const panel = findPanel(panels, port.location_id, port.rack, port.panel);
      const use = portUse(panel, Number(port.port), fibers, jumpers);
      return use.used ? [`${panel?.location_name ?? "Port"} ${port.rack}/${port.panel} Port ${padPort(port.port)} is in use · ${use.label}`] : [];
    });
  });

  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setError("");
          try {
            const payloadStops: CircuitStop[] = stops.map((stop, index) => ({
              location_id: Number(stop.location_id),
              in_port: index === 0 ? null : portOf(stop, "in"),
              out_port: index === stops.length - 1 ? null : portOf(stop, "out"),
            }));
            await api("/api/circuits", {
              method: "POST",
              body: JSON.stringify({
                label,
                stops: payloadStops,
                create_missing_ties: createTies,
                fiber_count: Number(fiberCount) || 24,
                direction,
                replace_label: initialLabel || undefined,
              }),
            });
            await onSaved(label);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save the circuit");
          } finally {
            setSaving(false);
          }
        }}
      >
        <h2>{initialLabel ? `Edit circuit ${initialLabel}` : "New circuit"}</h2>
        <p className="muted">Enter the path label once. Each stop uses the tie to the next location, and a jumper is added between the IN and OUT ports.</p>
        <label className="field">Path label
          <input value={label} onChange={(event) => setLabel(event.target.value)} required />
        </label>
        {stops.map((stop, index) => {
          const isFirst = index === 0;
          const isLast = index === stops.length - 1;
          return (
            <div className="card" key={index} style={{ marginTop: 12 }}>
              <h3>{isFirst ? "A end" : isLast ? "Z end" : `Stop ${index}`}</h3>
              <label className="field">Location
                <select
                  value={stop.location_id}
                  required
                  onChange={(event) => {
                    const next = patchAfterLocation(panels, event.target.value);
                    updateStop(index, {
                      location_id: event.target.value,
                      in_rack: next.rack,
                      in_panel: next.panel,
                      in_port: "",
                      out_rack: next.rack,
                      out_panel: next.panel,
                      out_port: "",
                    });
                  }}
                >
                  <option value="">Select location</option>
                  {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                </select>
              </label>
              {!isFirst && (
                <div className="form-grid">
                  <PatchPicker
                    locationId={stop.location_id ? Number(stop.location_id) : null}
                    panels={panels}
                    fibers={fibers}
                    jumpers={jumpers}
                    required
                    value={{ rack: stop.in_rack, panel: stop.in_panel, port: stop.in_port }}
                    onChange={(next) => updateStop(index, { in_rack: next.rack, in_panel: next.panel, in_port: next.port })}
                    rackLabel="IN rack"
                    panelLabel="IN panel"
                    portLabel="IN port"
                  />
                </div>
              )}
              {!isLast && (
                <div className="form-grid">
                  <PatchPicker
                    locationId={stop.location_id ? Number(stop.location_id) : null}
                    panels={panels}
                    fibers={fibers}
                    jumpers={jumpers}
                    required
                    value={{ rack: stop.out_rack, panel: stop.out_panel, port: stop.out_port }}
                    onChange={(next) => updateStop(index, { out_rack: next.rack, out_panel: next.panel, out_port: next.port })}
                    rackLabel="OUT rack"
                    panelLabel="OUT panel"
                    portLabel="OUT port"
                  />
                </div>
              )}
              {!isLast && (
                <button className="btn" type="button" onClick={() => suggestNext(index)}>Suggest next IN port from the tie</button>
              )}
              {!isFirst && !isLast && (
                <button className="btn" type="button" onClick={() => setStops((current) => current.filter((_, stopIndex) => stopIndex !== index))}>Remove this stop</button>
              )}
            </div>
          );
        })}
        <div className="row-actions">
          <button
            className="btn"
            type="button"
            onClick={() => setStops((current) => [...current.slice(0, -1), emptyStop(), current[current.length - 1]])}
          >
            Add next stop
          </button>
        </div>
        <label className="field">
          <span>
            <input type="checkbox" checked={createTies} onChange={(event) => setCreateTies(event.target.checked)} />
            {" "}Create a panel tie when two stops are not already tied
          </span>
        </label>
        <div className="form-grid">
          <label className="field">Fiber count for a new tie
            <input value={fiberCount} onChange={(event) => setFiberCount(event.target.value)} />
          </label>
          <label className="field">Direction for a new tie
            <input value={direction} onChange={(event) => setDirection(event.target.value)} />
          </label>
        </div>
        <div className="card" style={{ marginTop: 12 }}>
          <h3>Path so far</h3>
          {summary.lines.length === 0 ? <p className="muted">Pick the A end to start the path.</p> : summary.lines.map((line) => <div key={line}>{line}</div>)}
          <div className="muted">Running length {summary.feet ? `${summary.feet.toFixed(1)} ft` : "not mapped yet"}</div>
          {warnings.map((warning) => <p className="error" key={warning}>{warning}</p>)}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button className="btn primary" disabled={saving} type="submit">{saving ? "Saving…" : "Save circuit"}</button>
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
