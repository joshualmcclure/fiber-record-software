"use client";

import { useMemo, useState } from "react";
import { PathDistanceReadout } from "@/components/PathDistance";
import { CircuitExportActions } from "@/components/CircuitExportActions";
import { padPort } from "@/lib/panelTies";
import { jumperFarEnd, jumperForPort, traceCircuitPath, type PathTrace } from "@/lib/pathTrace";
import type { FiberView, Location, PanelTie, PatchPanel, PortJumper, Sheath } from "@/lib/types";

export function PortPathCard({
  panel,
  port,
  fiber,
  panels,
  fibers,
  ties,
  jumpers,
  sheaths,
  locations,
  onEditFiber,
  onAddJumper,
  onEditJumper,
  onDeleteJumper,
  onOpenPort,
  onSaveLabel,
  onViewPath,
}: {
  panel: PatchPanel;
  port: string;
  fiber: FiberView | null;
  panels: PatchPanel[];
  fibers: FiberView[];
  ties: PanelTie[];
  jumpers: PortJumper[];
  sheaths: Sheath[];
  locations: Location[];
  onEditFiber: () => void;
  onAddJumper: () => void;
  onEditJumper: (jumper: PortJumper) => void;
  onDeleteJumper: (jumper: PortJumper) => void;
  onOpenPort: (panel: PatchPanel, port: number) => void;
  onSaveLabel: (pathId: number, label: string) => Promise<void>;
  onViewPath: (trace: PathTrace) => void;
}) {
  const trace = useMemo(
    () => traceCircuitPath({ panel, port, panels, fibers, ties, jumpers, sheaths }),
    [panel, port, panels, fibers, ties, jumpers, sheaths],
  );
  const jumper = jumperForPort(jumpers, panel.id, Number(port));
  const far = jumper ? jumperFarEnd(jumper, panel.id, Number(port)) : null;
  const pathId = fiber?.path_id ?? jumper?.path_id ?? null;
  const shownLabel = trace.label || fiber?.path_label || fiber?.circuit_id || "";
  const [label, setLabel] = useState(shownLabel);
  const locationName = locations.find((location) => location.id === panel.location_id)?.name ?? panel.location_name;

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <h3>Port {port} · {trace.label || fiber?.circuit_id || "No path label"}</h3>
      <div>{panel.fiber_destination || `Panel ${panel.panel}`}</div>
      <div className="muted">{locationName} · Rack {panel.rack} · Panel {panel.panel} · Pos {port}</div>
      {trace.steps.length > 0 && <div className="muted">Path: {trace.steps.join(" → ")}</div>}
      {fiber && <div className="muted">Sheath {fiber.cable_id || "none"} · Fiber {fiber.sheath_fiber_number ?? "—"} · {fiber.status}</div>}
      {jumper && far && (
        <div className="row-actions">
          <button className="btn" type="button" onClick={() => {
            const farPanel = panels.find((item) => item.id === far.panelId);
            if (farPanel) onOpenPort(farPanel, far.port);
          }}>
            Jumpered to {far.rack}-{far.panel} Port {padPort(far.port)}
          </button>
          <button className="btn" type="button" onClick={() => onEditJumper(jumper)}>Edit jumper</button>
          <button className="btn danger" type="button" onClick={() => onDeleteJumper(jumper)}>Remove jumper</button>
        </div>
      )}
      <PathDistanceReadout
        route={trace.route}
        cableId={trace.label || fiber?.cable_id}
        extraFeet={trace.jumperFeet}
        missingLabel={trace.route.length > 1 ? "" : "This path has no mapped cable route yet."}
        onViewPath={() => onViewPath(trace)}
      />
      {pathId && (
        <label className="field" style={{ marginTop: 8 }}>
          Path label
          <input value={label} onChange={(event) => setLabel(event.target.value)} />
        </label>
      )}
      <div className="row-actions">
        {pathId && (
          <button className="btn primary" type="button" onClick={() => void onSaveLabel(pathId, label.trim())}>
            Save label on this path
          </button>
        )}
        <button className="btn" type="button" onClick={onAddJumper}>Tie to another port here</button>
        {fiber && <button className="btn" type="button" onClick={onEditFiber}>Edit record</button>}
      </div>
      <CircuitExportActions fiberId={fiber?.id} label={shownLabel} panelId={panel.id} port={port} />
    </div>
  );
}
