"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  removeUpiAccountAction,
  renameUpiAccountAction,
  setUpiActiveAction,
  setUpiCapAction,
} from "../actions";

type Props = {
  id: string;
  upiId: string;
  payeeName: string;
  active: boolean;
  openOrders: number;
};

/**
 * Switch on/off, change the daily limit or payee name, and remove (only when off, C8). Switching off and
 * removing ask first.
 */
export function UpiRowActions(p: Props) {
  const router = useRouter();
  const offRef = useRef<HTMLDialogElement>(null);
  const removeRef = useRef<HTMLDialogElement>(null);
  // One inline form at a time: the daily limit or the payee name.
  const [editing, setEditing] = useState<"cap" | "name" | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function run(
    action: () => Promise<
      { ok: true } | { ok: false; code: string; message: string }
    >,
  ) {
    setPending(true);
    setError(null);
    const result = await action();
    setPending(false);
    if (result.ok) {
      offRef.current?.close();
      removeRef.current?.close();
      setEditing(null);
      setValue("");
    } else {
      setError(result);
    }
    router.refresh();
  }

  const setActive = (active: boolean) =>
    run(() => setUpiActiveAction({ id: p.id, active }));

  return (
    <div className="flex flex-col gap-2">
      {editing ? (
        <form
          noValidate
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() =>
              editing === "cap"
                ? setUpiCapAction({ id: p.id, dailyCap: value })
                : renameUpiAccountAction({ id: p.id, payeeName: value }),
            );
          }}
        >
          <div className="flex min-w-36 flex-1 flex-col gap-1.5">
            <Label htmlFor={`${editing}-${p.id}`}>
              {editing === "cap" ? "New daily limit (₹)" : "Payee name"}
            </Label>
            <Input
              id={`${editing}-${p.id}`}
              className="h-10"
              inputMode={editing === "cap" ? "decimal" : "text"}
              autoComplete="off"
              maxLength={editing === "name" ? 50 : undefined}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <Button type="submit" className="h-10" disabled={pending}>
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-10"
            onClick={() => (setEditing(null), setError(null))}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2 [&>*]:min-w-28">
          {p.active ? (
            <Button
              variant="outline"
              className="h-10 flex-1"
              onClick={() => (setError(null), offRef.current?.showModal())}
            >
              Switch off
            </Button>
          ) : (
            <Button
              variant="outline"
              className="h-10 flex-1"
              disabled={pending}
              onClick={() => void setActive(true)}
            >
              Switch on
            </Button>
          )}
          <Button
            variant="outline"
            className="h-10 flex-1"
            onClick={() => (setError(null), setValue(""), setEditing("cap"))}
          >
            Change limit
          </Button>
          <Button
            variant="outline"
            className="h-10 flex-1"
            onClick={() => (
              setError(null),
              setValue(p.payeeName),
              setEditing("name")
            )}
          >
            Edit name
          </Button>
          {!p.active && (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive h-10 flex-1"
              onClick={() => (setError(null), removeRef.current?.showModal())}
            >
              Remove
            </Button>
          )}
        </div>
      )}
      <ActionError error={error} />

      <dialog
        ref={offRef}
        aria-labelledby={`off-${p.id}`}
        className="bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40"
      >
        <h2 id={`off-${p.id}`} className="text-lg font-semibold break-all">
          Switch off {p.upiId}?
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          No new orders will go to this UPI ID.
          {p.openOrders > 0 && (
            <>
              {" "}
              <strong className="text-foreground">
                {p.openOrders} open {p.openOrders === 1 ? "order" : "orders"}
              </strong>{" "}
              still point here: keep checking this account&apos;s statement
              until they close.
            </>
          )}
        </p>
        <ActionError error={error} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => offRef.current?.close()}>
            Back
          </Button>
          <Button disabled={pending} onClick={() => void setActive(false)}>
            {pending ? "Switching off…" : "Switch off"}
          </Button>
        </div>
      </dialog>

      <dialog
        ref={removeRef}
        aria-labelledby={`remove-${p.id}`}
        className="bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40"
      >
        <h2 id={`remove-${p.id}`} className="text-lg font-semibold break-all">
          Remove {p.upiId}?
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          It won&apos;t be used again and can&apos;t be added back. Past orders
          keep showing it.
          {p.openOrders > 0 && (
            <>
              {" "}
              <strong className="text-foreground">
                {p.openOrders} open {p.openOrders === 1 ? "order" : "orders"}
              </strong>{" "}
              still point here and carry on as normal.
            </>
          )}
        </p>
        <ActionError error={error} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => removeRef.current?.close()}>
            Back
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => void run(() => removeUpiAccountAction({ id: p.id }))}
          >
            {pending ? "Removing…" : "Remove"}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
