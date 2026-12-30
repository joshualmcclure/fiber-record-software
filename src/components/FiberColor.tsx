import { fiberColorInfo } from "@/lib/tia598";
import type { PortFiberDisplay } from "@/lib/panelPortFibers";
import type { PatchPanel } from "@/lib/types";

export function FiberColor({ fiberNumber }: { fiberNumber: number | null | undefined }) {
  const info = fiberColorInfo(fiberNumber);
  if (!info) return <span className="muted">—</span>;
  return (
    <span className="color-chip" title={`Tube ${info.tubeNumber} ${info.tubeColor.name}, fiber ${info.positionInTube} ${info.fiberColor.name}`}>
      <span className="swatch" style={{ background: info.tubeColor.hex }} />
      <span className="swatch" style={{ background: info.fiberColor.hex }} />
      <span>
        {fiberNumber} · T{info.tubeNumber} {info.tubeColor.name} / {info.fiberColor.name}
      </span>
    </span>
  );
}

export function PortFiberAssign({
  display,
  panel,
  onAssign,
}: {
  display: PortFiberDisplay;
  panel: PatchPanel | null;
  onAssign?: (panel: PatchPanel) => void;
}) {
  if (!panel) return null;
  if (display.fiberNumber == null) {
    return (
      <div className="port-fiber-assign missing">
        <span>Sheath fiber not assigned on this port.</span>
        {onAssign && (
          <button className="btn" type="button" onClick={() => onAssign(panel)}>
            Set fibers on this panel
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="port-fiber-assign">
      <span>{display.cableId || "No sheath"} · F#{display.fiberNumber}</span>
      <FiberColor fiberNumber={display.fiberNumber} />
    </div>
  );
}
