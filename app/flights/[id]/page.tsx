import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { FlightEditor } from "@/components/FlightEditor";
import { getFlight, listChecks } from "@/lib/db";
import { requireLogin } from "@/lib/guard";

export const dynamic = "force-dynamic";

export default async function FlightPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ note?: string }>;
}) {
  const { id } = await params;
  await requireLogin(`/flights/${id}`);
  const f = await getFlight(Number(id));
  if (!f) notFound();
  const checks = await listChecks(f.id);
  const { note } = await searchParams;
  return (
    <>
      <Header />
      <main className="narrow">
        {note && <p className="notice">{note}</p>}
        <FlightEditor flight={f} checks={checks} />
      </main>
    </>
  );
}
