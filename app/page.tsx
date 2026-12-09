import { Header } from "@/components/Header";
import { Dashboard } from "@/components/Dashboard";
import { listFlights, recentPricesByFlight } from "@/lib/db";
import { requireLogin } from "@/lib/guard";
import { searchesLeft } from "@/lib/serpapi";

export const dynamic = "force-dynamic";

export default async function Home() {
  await requireLogin("/");
  const [flights, sparks, left] = await Promise.all([listFlights(), recentPricesByFlight(), searchesLeft()]);
  return (
    <>
      <Header active="home" />
      <main>
        <Dashboard flights={flights} sparks={sparks} searchesLeft={left} />
      </main>
    </>
  );
}
