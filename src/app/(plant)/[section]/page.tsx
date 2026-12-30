import { notFound } from "next/navigation";

const SECTIONS = new Set(["map", "records", "circuits", "panels", "locations", "routes", "splitters", "poles"]);

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SECTIONS.has(section)) notFound();
  return null;
}
