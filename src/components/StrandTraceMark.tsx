/** Swap the StrandTrace mark by replacing `public/strandtrace-mark.svg`. The square icon is `public/strandtrace-icon.svg`. */
export const STRANDTRACE_MARK_SRC = "/strandtrace-mark.svg";
export const STRANDTRACE_ICON_SRC = "/strandtrace-icon.svg";

export function StrandTraceMark({ className = "strandtrace-mark" }: { className?: string }) {
  return <img className={className} src={STRANDTRACE_MARK_SRC} alt="" />;
}

export function StrandTraceWordmark({ className = "strandtrace-wordmark" }: { className?: string }) {
  return (
    <span className={className}>
      <span className="strand">STRAND</span>
      <span className="trace">TRACE</span>
    </span>
  );
}
