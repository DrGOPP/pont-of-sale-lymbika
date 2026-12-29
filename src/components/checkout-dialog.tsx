"use client";

import { useEffect, useState } from "react";
import { CashInput } from "@/components/cash-input";
import { computeCharge, type CashEntry } from "@/lib/checkout-math";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TotalBanner } from "@/components/checkout/total-banner";
import { MemberInfo } from "@/components/checkout/member-info";
import { ProveedorInfo } from "@/components/checkout/proveedor-info";
import { NoteInput } from "@/components/checkout/note-input";
import { CheckoutActions } from "@/components/checkout/checkout-actions";
import type { PaymentMethod } from "@/components/checkout/types";

interface CheckoutDialogProps {
  open: boolean;
  onClose: () => void;
  /** Se está revisando que nada vaya abajo del costo: aún no se puede confirmar. */
  revisando?: boolean;
  total: number;
  tipoCambio: number;
  isMember?: boolean;
  /** La tarifa cobra el 3% por tarjeta (membresía o "Precio por tipo"). */
  conRecargoTarjeta?: boolean;
  /** Mercancía a precio de proveedor, antes del fee. */
  feeBase?: number;
  /** Management fee ya incluido en `total`. 0 cuando la tarifa no es de proveedor. */
  managementFee?: number;
  /** Formas de pago que acepta la farmacia (`posConfig`). El efectivo en pesos siempre va. */
  allowUSD?: boolean;
  allowTarjeta?: boolean;
  allowTransfe?: boolean;
  onConfirm: (
    method: PaymentMethod,
    received: number,
    recibidoUSD: number,
    tipoCambioUsado: number,
    nota: string,
    montoTarjeta: number,
    montoTransfe: number
  ) => Promise<void>;
}

export function CheckoutDialog({
  open,
  onClose,
  revisando = false,
  total,
  tipoCambio,
  isMember,
  conRecargoTarjeta = false,
  feeBase = 0,
  managementFee = 0,
  allowUSD = true,
  allowTarjeta = true,
  allowTransfe = true,
  onConfirm,
}: CheckoutDialogProps) {
  const [entries, setEntries] = useState<CashEntry[]>([]);
  const [nota, setNota] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const charge = computeCharge(entries, total, conRecargoTarjeta, tipoCambio);
  const { method, cardBase, transfeBase, cardSurcharge, effectiveTotal, receivedTotal } = charge;

  const canConfirm = entries.length > 0 && charge.isCovered;

  function resetState() {
    setEntries([]);
    setNota("");
  }

  // También se cierra desde fuera (al no autorizar el precio): lo capturado no pasa a otro cobro.
  useEffect(() => {
    if (!open) resetState();
  }, [open]);

  async function handleConfirm() {
    setIsLoading(true);
    try {
      const received =
        method === "tarjeta"
          ? effectiveTotal
          : method === "transfe"
            ? total
            : method === "mixto"
              ? charge.cash
              : receivedTotal;
      await onConfirm(method, received, charge.usd, tipoCambio, nota, cardBase, transfeBase);
    } finally {
      setIsLoading(false);
      resetState();
    }
  }

  function handleClose() {
    onClose();
    resetState();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !isLoading && handleClose()}>
      <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="text-xl">Cobro</DialogTitle>
        </DialogHeader>

        <TotalBanner total={effectiveTotal} />

        <ProveedorInfo feeBase={feeBase} managementFee={managementFee} />

        <MemberInfo
          isMember={!!isMember}
          conRecargo={conRecargoTarjeta}
          method={method}
          subtotal={total}
          cardBase={cardBase}
          cardSurcharge={cardSurcharge}
        />

        <CashInput
          total={total}
          tipoCambio={tipoCambio}
          entries={entries}
          onEntriesChange={setEntries}
          allowUSD={allowUSD}
          allowTarjeta={allowTarjeta}
          allowTransfe={allowTransfe}
          conRecargo={conRecargoTarjeta}
        />

        <NoteInput value={nota} onChange={setNota} />

        <CheckoutActions
          onCancel={handleClose}
          onConfirm={handleConfirm}
          canConfirm={canConfirm}
          isLoading={isLoading}
          revisando={revisando}
        />
      </DialogContent>
    </Dialog>
  );
}
