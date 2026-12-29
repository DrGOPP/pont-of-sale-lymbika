import { Fragment } from "react";
import { BadgePercent, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MANAGEMENT_FEE_RATE, impuestoLabel, type PriceMode } from "@/lib/pricing";
import type { IvaBreakdown } from "@/lib/tax";
import { useMembershipName } from "@/api/getSiteConfig";
import { fmtMoney } from "@/lib/format";

interface CartTotalsProps {
  subtotal: number;
  total: number;
  ahorro: number;
  priceMode: PriceMode;
  /** Desglose cerrado en centavos: las filas suman exacto el total. */
  ivaBreakdown: IvaBreakdown;
  tipoCambio: number;
  /** Columna en dólares; se oculta en farmacias que no aceptan USD. */
  showUSD?: boolean;
  onCheckout: () => void;
  /** Revisando costos antes de abrir el cobro: el botón espera y no se puede tocar dos veces. */
  cobrando?: boolean;
}

export function CartTotals({ subtotal, total, ahorro, priceMode, ivaBreakdown, tipoCambio, showUSD = true, onCheckout, cobrando = false }: CartTotalsProps) {
  const membershipName = useMembershipName();
  const usd = (amount: number, className: string) =>
    showUSD && <span className={`text-right tabular-nums ${className}`}>{fmtMoney(amount / tipoCambio)}</span>;

  return (
    <div className="border-t px-4 py-3" onClick={(e) => e.stopPropagation()}>
      <div className={`grid ${showUSD ? "grid-cols-[1fr_auto_auto]" : "grid-cols-[1fr_auto]"} items-baseline gap-x-4 gap-y-1 text-sm`}>
        <div />
        <span className="text-right text-xs font-semibold text-muted-foreground">MXN</span>
        {showUSD && <span className="text-right text-xs font-semibold text-green-600">USD</span>}

        <span className="text-muted-foreground">Subtotal</span>
        <span className="text-right tabular-nums">{fmtMoney(subtotal)}</span>
        {usd(subtotal, "text-green-600")}

        {ivaBreakdown.rows.map((row) => {
          const amount = row.amountCents / 100;
          return (
            <Fragment key={row.impuesto}>
              <span className="text-muted-foreground">{impuestoLabel(row.impuesto)} incl.</span>
              <span className="text-right tabular-nums">{fmtMoney(amount)}</span>
              {usd(amount, "text-green-600")}
            </Fragment>
          );
        })}

        {priceMode === "member" && ahorro > 0 && (
          <>
            <span className="flex items-center gap-1 text-emerald-600">
              <BadgePercent className="h-3 w-3" />
              Ahorro {membershipName}
            </span>
            <span className="text-right tabular-nums text-emerald-600">-{fmtMoney(ahorro)}</span>
            {usd(-ahorro, "text-emerald-600")}
          </>
        )}

        <div className={`${showUSD ? "col-span-3" : "col-span-2"} my-0.5 border-t`} />

        <span className="text-base font-bold">Total</span>
        <span className="text-right text-base font-bold tabular-nums">{fmtMoney(total)}</span>
        {usd(total, "text-base font-bold text-green-600")}
      </div>

      <Button
        className="mt-3 h-12 w-full bg-primary text-primary-foreground text-base font-semibold hover:bg-primary/90"
        onClick={(e) => { e.stopPropagation(); onCheckout(); }}
        disabled={cobrando}
      >
        {cobrando ? "Revisando costos…" : `Cobrar — ${fmtMoney(total)}`}
      </Button>
    </div>
  );
}
