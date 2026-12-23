import { fiberColorInfo } from "@/lib/tia598";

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
