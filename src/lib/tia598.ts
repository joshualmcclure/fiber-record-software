export const TIA598_COLORS = [
  { position: 1, name: "Blue", hex: "#2563eb", ink: "#ffffff" },
  { position: 2, name: "Orange", hex: "#ea580c", ink: "#ffffff" },
  { position: 3, name: "Green", hex: "#16a34a", ink: "#ffffff" },
  { position: 4, name: "Brown", hex: "#92400e", ink: "#ffffff" },
  { position: 5, name: "Slate", hex: "#64748b", ink: "#ffffff" },
  { position: 6, name: "White", hex: "#f8fafc", ink: "#0f172a" },
  { position: 7, name: "Red", hex: "#dc2626", ink: "#ffffff" },
  { position: 8, name: "Black", hex: "#111827", ink: "#ffffff" },
  { position: 9, name: "Yellow", hex: "#eab308", ink: "#0f172a" },
  { position: 10, name: "Violet", hex: "#7c3aed", ink: "#ffffff" },
  { position: 11, name: "Rose", hex: "#fb7185", ink: "#0f172a" },
  { position: 12, name: "Aqua", hex: "#22d3ee", ink: "#0f172a" },
] as const;

export type FiberColorInfo = {
  fiberNumber: number;
  tubeNumber: number;
  positionInTube: number;
  fiberColor: (typeof TIA598_COLORS)[number];
  tubeColor: (typeof TIA598_COLORS)[number];
};

export function fiberColorInfo(fiberNumber: number | null | undefined): FiberColorInfo | null {
  if (fiberNumber == null || !Number.isInteger(fiberNumber) || fiberNumber < 1) return null;
  const positionInTube = ((fiberNumber - 1) % 12) + 1;
  const tubeNumber = Math.ceil(fiberNumber / 12);
  const tubeIndex = ((tubeNumber - 1) % 12);
  return {
    fiberNumber,
    tubeNumber,
    positionInTube,
    fiberColor: TIA598_COLORS[positionInTube - 1],
    tubeColor: TIA598_COLORS[tubeIndex],
  };
}

export function fiberColorLabel(fiberNumber: number | null | undefined): string {
  const info = fiberColorInfo(fiberNumber);
  if (!info) return "—";
  return `Tube ${info.tubeNumber} ${info.tubeColor.name} · Fiber ${info.fiberColor.name}`;
}
