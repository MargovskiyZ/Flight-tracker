import { redirect } from "next/navigation";
import { isLoggedIn } from "./auth";

export async function requireLogin(next: string) {
  if (!(await isLoggedIn())) redirect(`/login?next=${encodeURIComponent(next)}`);
}
