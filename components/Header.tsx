import Link from "next/link";

export function Header({ active }: { active?: "home" | "add" }) {
  return (
    <header className="top">
      <Link href="/" className="brand">
        <span aria-hidden>✈</span> Flight Tracker
      </Link>
      <nav>
        <Link href="/" className={active === "home" ? "on" : ""}>Flights</Link>
        <Link href="/add" className={`btn small ${active === "add" ? "on" : ""}`}>+ Add</Link>
        <form action="/api/logout" method="post">
          <button className="link" type="submit">Log out</button>
        </form>
      </nav>
    </header>
  );
}
