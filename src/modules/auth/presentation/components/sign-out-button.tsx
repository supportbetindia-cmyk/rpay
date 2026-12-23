"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "../auth-client";

export function SignOutButton(
  props: Pick<React.ComponentProps<typeof Button>, "variant" | "className">,
) {
  const [pending, setPending] = useState(false);

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      {...props}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await authClient.signOut();
        // Full page load, not router.replace: it drops the client router cache and all
        // preserved component state, so nothing from this session survives sign-out.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload is the point
        window.location.assign("/sign-in");
      }}
    >
      Sign out
    </Button>
  );
}
