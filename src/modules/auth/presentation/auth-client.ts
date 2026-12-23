import { createAuthClient } from "better-auth/react";
import { emailOTPClient, phoneNumberClient } from "better-auth/client/plugins";

// Same-origin, so no baseURL. Import this file directly from client
// components: index.ts pulls in Prisma and Redis.
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), phoneNumberClient()],
});
