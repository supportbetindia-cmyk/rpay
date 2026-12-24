import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth";

// Reads the session: signed in → Home (which sends unfinished sign-ups on to onboarding),
// otherwise → sign in / create account.
export const instant = false;

export default async function Root() {
  const user = await getCurrentUser();
  redirect(user ? "/dashboard" : "/sign-in");
}
