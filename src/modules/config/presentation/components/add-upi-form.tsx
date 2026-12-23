"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addUpiAccountAction } from "../actions";

const EMPTY = { upiId: "", payeeName: "", dailyCap: "" };

/** ADMIN+ only (the page decides). The server validates and normalizes everything again. */
export function AddUpiForm() {
  const router = useRouter();
  const [fields, setFields] = useState(EMPTY);
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  const set =
    (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setFields((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const result = await addUpiAccountAction(fields);
    setPending(false);
    if (result.ok) {
      setFields(EMPTY);
      router.refresh();
    } else {
      setError(result);
    }
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby="add-upi-title"
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <h2 id="add-upi-title" className="font-semibold">
        Add a UPI ID
      </h2>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="upi-id">UPI ID</Label>
        <Input
          id="upi-id"
          className="h-11"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="myshop@okaxis"
          value={fields.upiId}
          onChange={set("upiId")}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="upi-payee">Payee name</Label>
        <Input
          id="upi-payee"
          className="h-11"
          autoComplete="off"
          aria-describedby="upi-payee-hint"
          placeholder="My Shop"
          value={fields.payeeName}
          onChange={set("payeeName")}
        />
        <p id="upi-payee-hint" className="text-muted-foreground text-xs">
          Shown to buyers in their UPI app.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="upi-cap">Daily limit (₹)</Label>
        <Input
          id="upi-cap"
          className="h-11"
          inputMode="decimal"
          autoComplete="off"
          placeholder="50000"
          value={fields.dailyCap}
          onChange={set("dailyCap")}
        />
      </div>
      <ActionError error={error} />
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "Adding…" : "Add UPI ID"}
      </Button>
    </form>
  );
}
