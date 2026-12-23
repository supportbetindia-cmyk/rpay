import { redirect } from "next/navigation";
import {
  accountState,
  getCurrentUser,
  safeNextPath,
  SignInForm,
} from "@/modules/auth";

// Reads the session and the query string before rendering.
export const instant = false;

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string | string[];
    next?: string | string[];
    reauth?: string | string[];
  }>;
}) {
  const user = await getCurrentUser();
  const { error, next, reauth } = await searchParams;
  const nextPath = safeNextPath(next);
  // A banned user keeps the cookie and stays here; redirecting would loop with requireUser().
  // Signed in already: go on, unless they came to confirm it's them (admin spec P9).
  if (user && accountState(user) !== "banned" && reauth !== "1") {
    redirect(nextPath ?? "/dashboard");
  }
  return (
    <SignInForm
      banned={error === "banned"}
      reauth={reauth === "1"}
      next={nextPath}
    />
  );
}
