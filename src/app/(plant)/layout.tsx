import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";

export default function PlantLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="muted" style={{ padding: 24 }}>Loading Fiber Record…</div>}>
        <AppShell />
      </Suspense>
      {children}
    </>
  );
}
