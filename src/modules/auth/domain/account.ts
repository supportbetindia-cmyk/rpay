export type AccountState = "banned" | "onboarding" | "active";

type AccountFields = {
  name: string;
  emailVerified: boolean;
  phoneNumberVerified?: boolean | null;
  banned?: boolean | null;
  banExpires?: Date | null;
};

export function accountState(
  user: AccountFields,
  now = new Date(),
): AccountState {
  if (user.banned && (!user.banExpires || user.banExpires > now))
    return "banned";
  const complete =
    user.emailVerified && user.phoneNumberVerified && user.name.trim() !== "";
  return complete ? "active" : "onboarding";
}
