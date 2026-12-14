"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtMoney } from "@/lib/format";
import {
  CARD_SURCHARGE_RATE,
  MONEY_EPSILON,
  computeCharge,
  type CashCurrency,
  type CashEntry,
} from "@/lib/checkout-math";

export type { CashCurrency, CashEntry };

interface CashInputProps {
  total: number;
  tipoCambio: number;
  entries: CashEntry[];
  onEntriesChange: (entries: CashEntry[]) => void;
  autoFocus?: boolean;
  allowUSD?: boolean;
  allowTarjeta?: boolean;
  allowTransfe?: boolean;
  /** La tarifa cobra el 3% por tarjeta (membresía o "Precio por tipo"). */
  conRecargo?: boolean;
}

export function CashInput({
  total,
  tipoCambio,
  entries,
  onEntriesChange,
  autoFocus = true,
  allowUSD = true,
  allowTarjeta = false,
  allowTransfe = false,
  conRecargo = false,
}: CashInputProps) {
  const [currentAmount, setCurrentAmount] = useState("");
  const [currency, setCurrency] = useState<CashCurrency>("MXN");

  const charge = computeCharge(entries, total, conRecargo, tipoCambio);
  const { receivedTotal, remaining, change, isCovered } = charge;

  const parsedAmount = parseFloat(currentAmount);
  const hasValidAmount = !!parsedAmount && parsedAmount > 0;
  const isNonCash = currency === "tarjeta" || currency === "transfe";

  // Lo no-efectivo puede cubrir como máximo el total de la venta. Se compara en
  // *base* (sin recargo) porque el monto tecleado en tarjeta ya lo trae dentro:
  // comparar el swipe contra el total impedía capturar el 103 de una venta de 100.
  const nonCashBase = charge.cardBase + charge.transfeBase;
  const prospective = hasValidAmount
    ? computeCharge([...entries, { amount: parsedAmount, currency }], total, conRecargo, tipoCambio)
    : charge;
  const nonCashOverflow =
    isNonCash &&
    hasValidAmount &&
    prospective.cardBase + prospective.transfeBase > total + MONEY_EPSILON;

  // Tope del monto que se puede teclear en la moneda actual, en sus propios términos.
  const nonCashCapBase = Math.max(0, total - nonCashBase);
  const nonCashCap =
    currency === "tarjeta" && conRecargo ? nonCashCapBase * (1 + CARD_SURCHARGE_RATE) : nonCashCapBase;

  function addEntry() {
    if (!hasValidAmount || nonCashOverflow) return;
    onEntriesChange([...entries, { amount: parsedAmount, currency }]);
    setCurrentAmount("");
  }

  function removeEntry(index: number) {
    onEntriesChange(entries.filter((_, i) => i !== index));
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      addEntry();
    }
  }

  return (
    <div className="space-y-3">
      <label className="text-sm font-medium">Recibido</label>

      {/* Input + currency toggle + add */}
      <div className="flex gap-2">
        <div className="flex shrink-0 overflow-hidden rounded-md border">
          <button
            type="button"
            onClick={() => setCurrency("MXN")}
            className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
              currency === "MXN"
                ? "bg-primary text-primary-foreground"
                : "bg-background text-muted-foreground hover:bg-muted"
            }`}
          >
            MXN
          </button>
          {allowUSD && (
            <button
              type="button"
              onClick={() => setCurrency("USD")}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                currency === "USD"
                  ? "bg-green-600 text-white"
                  : "bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              USD
            </button>
          )}
          {allowTarjeta && (
            <button
              type="button"
              onClick={() => setCurrency("tarjeta")}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                currency === "tarjeta"
                  ? "bg-blue-600 text-white"
                  : "bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              Tarjeta
            </button>
          )}
          {allowTransfe && (
            <button
              type="button"
              onClick={() => setCurrency("transfe")}
              className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                currency === "transfe"
                  ? "bg-purple-600 text-white"
                  : "bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              TB
            </button>
          )}
        </div>
        <div className="relative flex-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
            $
          </span>
          <Input
            type="number"
            min={0}
            step="0.01"
            placeholder="0.00"
            value={currentAmount}
            onChange={(e) => setCurrentAmount(e.target.value)}
            onKeyDown={handleKeyDown}
            className="h-10 pl-7"
            autoFocus={autoFocus}
          />
        </div>
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 shrink-0"
          onClick={addEntry}
          disabled={!hasValidAmount || nonCashOverflow}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {nonCashOverflow && (
        <p className="text-xs text-destructive">
          El monto de {currency === "tarjeta" ? "tarjeta" : "transferencia"} no puede superar{" "}
          {fmtMoney(nonCashCap)}
        </p>
      )}

      {isNonCash && remaining > 0 && (() => {
        const restanteAmount =
          currency === "tarjeta" && conRecargo
            ? remaining * (1 + CARD_SURCHARGE_RATE)
            : remaining;
        return (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={`h-8 w-full ${
              currency === "tarjeta"
                ? "border-blue-300 text-blue-700 hover:bg-blue-50"
                : "border-purple-300 text-purple-700 hover:bg-purple-50"
            }`}
            onClick={() => {
              onEntriesChange([...entries, { amount: restanteAmount, currency }]);
              setCurrentAmount("");
            }}
          >
            Cobrar restante {fmtMoney(restanteAmount)}
          </Button>
        );
      })()}

      {currency === "MXN" && (
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">Pesos MXN</p>
          <div className="flex flex-wrap gap-1.5">
            {[20, 50, 100, 200, 500, 1000].map((amount) => (
              <Button
                key={amount}
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => onEntriesChange([...entries, { amount, currency: "MXN" }])}
              >
                ${amount}
              </Button>
            ))}
          </div>
        </div>
      )}

      {currency === "USD" && (
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">Dólares USD</p>
          <div className="flex flex-wrap gap-1.5">
            {[1, 5, 10, 20, 50, 100].map((amount) => (
              <Button
                key={amount}
                variant="outline"
                size="sm"
                className="h-8 border-green-300 text-green-700 hover:bg-green-50"
                onClick={() => onEntriesChange([...entries, { amount, currency: "USD" }])}
              >
                ${amount}
              </Button>
            ))}
          </div>
        </div>
      )}
      

      {/* Entries list */}
      {entries.length > 0 && (
        <div className="space-y-1.5">
          <div className="max-h-36 space-y-1.5 overflow-y-auto">
            {entries.map((entry, index) => (
              <div
                key={index}
                className="flex items-center justify-between rounded-md bg-muted px-3 py-1.5"
              >
                {entry.currency === "MXN" ? (
                  <span className="text-sm">{fmtMoney(entry.amount)} MXN</span>
                ) : entry.currency === "USD" ? (
                  <span className="text-sm">
                    <span className="text-green-700">{fmtMoney(entry.amount)} USD</span>
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      → {fmtMoney(entry.amount * tipoCambio)} MXN
                    </span>
                  </span>
                ) : entry.currency === "tarjeta" ? (
                  <span className="text-sm font-medium text-blue-700">
                    {fmtMoney(entry.amount)} Tarjeta
                  </span>
                ) : (
                  <span className="text-sm font-medium text-purple-700">
                    {fmtMoney(entry.amount)} Transferencia bancaria
                  </span>
                )}
                <button
                  onClick={() => removeEntry(index)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t pt-1.5 text-sm font-medium">
            <span>Total recibido</span>
            <span>{fmtMoney(receivedTotal)} MXN</span>
          </div>
        </div>
      )}

      {/* Falta o Cambio — mutuamente excluyentes: ambos se derivan de isCovered. */}
      {receivedTotal > 0 && !isCovered && (
        <div className="flex justify-between rounded-lg bg-amber-50 px-4 py-2 text-amber-700">
          <span className="text-sm font-medium">Falta</span>
          <span className="text-sm font-bold">{fmtMoney(remaining)}</span>
        </div>
      )}
      {receivedTotal > 0 && isCovered && (
        <div className="flex justify-between rounded-lg bg-green-50 px-4 py-2 text-green-700">
          <span className="text-sm font-medium">Cambio</span>
          <span className="text-sm font-bold">{fmtMoney(change)}</span>
        </div>
      )}
    </div>
  );
}
