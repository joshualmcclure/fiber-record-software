import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";

export default function PlantLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="muted" style={{ padding: 24 }}>Loading StrandTrace…</div>}>
        <AppShell />
      </Suspense>
      {children}
    </>
  );
}
