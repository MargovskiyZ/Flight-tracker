export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="narrow">
      <h1>✈ Flight Tracker</h1>
      <form action="/api/login" method="post" className="card stack">
        <input type="hidden" name="next" value={sp.next ?? "/"} />
        <label>
          Password
          <input type="password" name="password" autoFocus autoComplete="current-password" required />
        </label>
        {sp.error && <p className="err">Wrong password.</p>}
        <button className="btn" type="submit">Open</button>
      </form>
    </main>
  );
}
