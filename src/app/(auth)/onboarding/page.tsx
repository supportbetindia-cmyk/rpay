import { redirect } from "next/navigation";
import { accountState, getCurrentUser, OnboardingForm } from "@/modules/auth";

export const instant = false;

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const state = accountState(user);
  if (state === "banned") redirect("/sign-in?error=banned");
  if (state === "active") redirect("/dashboard");
  return <OnboardingForm email={user.email} defaultName={user.name} />;
}
