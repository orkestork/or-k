"use client";

import { useState } from "react";
import { Check, Undo2 } from "lucide-react";
import type { PayConfirmation } from "@/lib/work/data";
import { confirmPayAction, undoPayAction } from "@/lib/work/actions";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { Label } from "@/components/work/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/work/ui/popover";
import { useRun } from "@/components/work/finance/forms";
import { money } from "@/components/work/hr/labels";

const today = () => new Date().toLocaleDateString("en-CA");
const day = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "short" });

/** One button per payment of the month: confirm it was paid, or undo the confirmation. */
export function PayConfirmButtons({
  userId,
  period,
  payments,
  confirmed,
  readOnly = false,
}: {
  userId: string;
  period: string;
  payments: { part: number; label: string; amount: number }[];
  confirmed: PayConfirmation[];
  readOnly?: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap justify-end gap-1">
      {payments.map((p) => {
        const done = confirmed.find((c) => c.userId === userId && c.period === period && c.part === p.part);
        return done ? (
          <Paid key={p.part} label={p.label} done={done} readOnly={readOnly} />
        ) : readOnly ? (
          <span key={p.part} className="text-xs text-tone-warn">
            {p.label} {money(p.amount)}: falta pagar
          </span>
        ) : (
          <Confirm key={p.part} userId={userId} period={period} payment={p} />
        );
      })}
    </span>
  );
}

function Paid({ label, done, readOnly }: { label: string; done: PayConfirmation; readOnly: boolean }) {
  const { pending, run } = useRun();
  return (
    <span className="inline-flex items-center gap-1 text-xs text-tone-positive">
      <Check className="size-3.5" /> {label} {money(done.amount)} pagado {day(done.paidOn)}
      {readOnly ? null : (
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1 text-muted-foreground"
          disabled={pending}
          title="Volver a dejarlo pendiente"
          onClick={() => run(() => undoPayAction(done.id), "Pago desmarcado")}
        >
          <Undo2 className="size-3" />
        </Button>
      )}
    </span>
  );
}

function Confirm({ userId, period, payment }: { userId: string; period: string; payment: { part: number; label: string; amount: number } }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [paidOn, setPaidOn] = useState(today());
  const id = `pay-${userId}-${period}-${payment.part}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={pending}>
          <Check className="size-3.5" /> {payment.label} · {money(payment.amount)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-64 flex-col gap-3 p-3 text-sm">
        <div>
          <p className="font-medium">¿Ya se pagó?</p>
          <p className="text-xs text-muted-foreground">
            {payment.label} · {money(payment.amount)}
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id}>Fecha de pago</Label>
          <Input id={id} type="date" value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} />
        </div>
        <Button
          size="sm"
          disabled={pending || !paidOn}
          onClick={() =>
            run(
              () => confirmPayAction({ userId, period, part: payment.part, amount: payment.amount, paidOn }),
              "Pago confirmado",
              () => setOpen(false),
            )
          }
        >
          Confirmar
        </Button>
      </PopoverContent>
    </Popover>
  );
}
