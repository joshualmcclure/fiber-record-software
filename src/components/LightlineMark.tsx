/** Swap the Lightline mark by replacing `public/lightline-mark.svg`. Header, favicon, and app icons all read that file or images rendered from it. */
export const LIGHTLINE_MARK_SRC = "/lightline-mark.svg";

export function LightlineMark({ className = "lightline-mark" }: { className?: string }) {
  return <img className={className} src={LIGHTLINE_MARK_SRC} alt="" />;
}
