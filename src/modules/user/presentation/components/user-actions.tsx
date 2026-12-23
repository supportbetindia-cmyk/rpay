"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { roleLabel, type Role } from "@/core/roles";
import {
  setUserRoleAction,
  suspendUserAction,
  unsuspendUserAction,
} from "../actions";

type Props = {
  userId: string;
  name: string;
  role: Role;
  banned: boolean;
  /** Roles the viewer may give (assignableRoles); the page shows this only if they can manage. */
  roles: Role[];
};

type Result = Awaited<ReturnType<typeof unsuspendUserAction>>;

const dialogClass =
  "bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40";
const fieldClass =
  "border-input bg-background focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3";

/** Suspend / unsuspend and change role. The server re-checks role, rank and recent sign-in. */
export function UserActions(p: Props) {
  const router = useRouter();
  const suspendRef = useRef<HTMLDialogElement>(null);
  const roleRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [role, setRole] = useState<Role>(p.role);
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<Result>) {
    setPending(true);
    setError(null);
    const result = await action();
    setPending(false);
    if (result.ok) {
      suspendRef.current?.close();
      roleRef.current?.close();
      setReason("");
    } else setError(result);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-40 flex-1 flex-col gap-1.5">
          <Label htmlFor={`role-${p.userId}`}>New role</Label>
          <select
            id={`role-${p.userId}`}
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className={`${fieldClass} h-10`}
          >
            {p.roles.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </select>
        </div>
        <Button
          variant="outline"
          className="h-10"
          disabled={role === p.role}
          onClick={() => (setError(null), roleRef.current?.showModal())}
        >
          Change role
        </Button>
        {p.banned ? (
          <Button
            variant="outline"
            className="h-10"
            disabled={pending}
            onClick={() => run(() => unsuspendUserAction({ userId: p.userId }))}
          >
            {pending ? "Unsuspending…" : "Unsuspend"}
          </Button>
        ) : (
          <Button
            variant="destructive"
            className="h-10"
            onClick={() => (setError(null), suspendRef.current?.showModal())}
          >
            Suspend
          </Button>
        )}
      </div>
      <ActionError error={error} />

      <dialog
        ref={roleRef}
        aria-labelledby={`role-h-${p.userId}`}
        className={dialogClass}
      >
        <h2 id={`role-h-${p.userId}`} className="text-lg font-semibold">
          Make {p.name} {roleLabel(role)}?
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          {roleLabel(p.role)} → {roleLabel(role)}. They&apos;ll be signed out
          everywhere, and the new role applies when they sign back in.
        </p>
        <ActionError error={error} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => roleRef.current?.close()}>
            Back
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              run(() => setUserRoleAction({ userId: p.userId, role }))
            }
          >
            {pending ? "Saving…" : "Change role"}
          </Button>
        </div>
      </dialog>

      <dialog
        ref={suspendRef}
        aria-labelledby={`suspend-h-${p.userId}`}
        className={dialogClass}
      >
        <h2 id={`suspend-h-${p.userId}`} className="text-lg font-semibold">
          Suspend {p.name}?
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          They&apos;re signed out everywhere and can&apos;t sign in until
          unsuspended. Their open buys and sells stay in the queues.
        </p>
        <div className="mt-4 flex flex-col gap-1.5">
          <Label htmlFor={`reason-${p.userId}`}>Reason (staff only)</Label>
          <textarea
            id={`reason-${p.userId}`}
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Chargeback reported by the bank"
            className={fieldClass}
          />
        </div>
        <ActionError error={error} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => suspendRef.current?.close()}>
            Back
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              run(() => suspendUserAction({ userId: p.userId, reason }))
            }
          >
            {pending ? "Suspending…" : "Suspend"}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
