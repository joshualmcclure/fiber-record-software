"use client";

import { useMemo, useState } from "react";
import { FiberColor } from "@/components/FiberColor";
import { PathDistanceReadout } from "@/components/PathDistance";
import { CircuitExportActions } from "@/components/CircuitExportActions";
import { fiberOnPort, padPort } from "@/lib/panelTies";
import { sheathFiberForPort } from "@/lib/panelPortFibers";
import { jumperFarEnd, jumperForPort, orderedCircuitHops, traceCircuitPath, type PathTrace } from "@/lib/pathTrace";
import type { FiberView, Location, PanelPortFiber, PanelTie, PatchPanel, PortJumper, Sheath } from "@/lib/types";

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
  maps,
  onEditFiber,
  onAddJumper,
  onEditJumper,
  onDeleteJumper,
  onOpenPort,
  onSaveLabel,
  onViewPath,
  onAssignPortFibers,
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
  maps: PanelPortFiber[];
  onEditFiber: () => void;
  onAddJumper: () => void;
  onEditJumper: (jumper: PortJumper) => void;
  onDeleteJumper: (jumper: PortJumper) => void;
  onOpenPort: (panel: PatchPanel, port: number) => void;
  onSaveLabel: (pathId: number, label: string) => Promise<void>;
  onViewPath: (trace: PathTrace) => void;
  onAssignPortFibers?: (panel: PatchPanel) => void;
}) {
  const trace = useMemo(
    () => traceCircuitPath({ panel, port, panels, fibers, ties, jumpers, sheaths }),
    [panel, port, panels, fibers, ties, jumpers, sheaths],
  );
  const hops = useMemo(
    () => orderedCircuitHops({ panel, port, panels, fibers, ties, jumpers, sheaths }),
    [panel, port, panels, fibers, ties, jumpers, sheaths],
  );
  const jumper = jumperForPort(jumpers, panel.id, Number(port));
  const far = jumper ? jumperFarEnd(jumper, panel.id, Number(port)) : null;
  const pathId = fiber?.path_id ?? jumper?.path_id ?? null;
  const shownLabel = trace.label || fiber?.path_label || fiber?.circuit_id || "";
  const [label, setLabel] = useState(shownLabel);
  const locationName = locations.find((location) => location.id === panel.location_id)?.name ?? panel.location_name;
  const here = sheathFiberForPort({ panel, port, fiber, maps, ties, panels });

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <h3>Port {port} · {trace.label || fiber?.circuit_id || "No path label"}</h3>
      <div>{panel.fiber_destination || `Panel ${panel.panel}`}</div>
      <div className="muted">{locationName} · Rack {panel.rack} · Panel {panel.panel} · Pos {port}{panel.connector_type ? ` · ${panel.connector_type}` : fiber?.connector_type ? ` · ${fiber.connector_type}` : ""}</div>
      {trace.steps.length > 0 && <div className="muted">Path: {trace.steps.join(" → ")}</div>}
      <div className="port-fiber-assign">
        {here.fiberNumber != null ? (
          <>
            <span>{here.cableId || fiber?.cable_id || "No sheath"} · F#{here.fiberNumber} · {fiber?.status || "Spare"}</span>
            <FiberColor fiberNumber={here.fiberNumber} />
          </>
        ) : (
          <>
            <span>Sheath fiber not assigned on this port.</span>
            {onAssignPortFibers && (
              <button className="btn" type="button" onClick={() => onAssignPortFibers(panel)}>Set fibers on this panel</button>
            )}
          </>
        )}
      </div>
      {hops.length > 1 && (
        <div className="path-hop-fibers">
          {hops.map((hop, index) => {
            const hopPanel = panels.find((item) => item.id === hop.panelId) ?? null;
            const hopFiber = hopPanel ? fiberOnPort(fibers, hop.locationId, hop.rack, hop.panel, String(hop.port)) : null;
            const assigned = sheathFiberForPort({
              panel: hopPanel,
              port: String(hop.port),
              fiber: hopFiber,
              maps,
              ties,
              panels,
            });
            const hopLocation = locations.find((location) => location.id === hop.locationId)?.name ?? hop.locationName;
            return (
              <div key={`${hop.panelId}-${hop.port}-${index}`} className="path-hop-fiber">
                <span>{index + 1}. {hopLocation} · {hop.rack}/{hop.panel} Port {padPort(hop.port)}</span>
                {assigned.fiberNumber != null ? (
                  <>
                    <span className="muted">{assigned.cableId || "No sheath"} · F#{assigned.fiberNumber}</span>
                    <FiberColor fiberNumber={assigned.fiberNumber} />
                  </>
                ) : (
                  <span className="muted">Sheath fiber not assigned</span>
                )}
              </div>
            );
          })}
        </div>
      )}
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
