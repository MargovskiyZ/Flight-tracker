import { Header } from "@/components/Header";
import { AddForm } from "@/components/AddForm";
import { requireLogin } from "@/lib/guard";
import { visionConfigured } from "@/lib/extract";

export const dynamic = "force-dynamic";

export default async function Add({ searchParams }: { searchParams: Promise<{ url?: string; text?: string; error?: string }> }) {
  await requireLogin("/add");
  const sp = await searchParams;
  return (
    <>
      <Header active="add" />
      <main className="narrow">
        <h1>Add a flight</h1>
        <p className="muted">
          Paste a Google Flights link, add a screenshot, or both. A link gives the exact route and dates; a screenshot
          of the flight you picked adds the flight numbers.
        </p>
        {sp.error && <p className="err">{sp.error}</p>}
        <AddForm initial={[sp.url, sp.text].filter(Boolean).join("\n")} vision={visionConfigured()} />
      </main>
    </>
  );
}
