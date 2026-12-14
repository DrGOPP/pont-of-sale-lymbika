import { BadgePercent } from "lucide-react";
import type { PaymentMethod } from "./types";
import { useMembershipName } from "@/api/getSiteConfig";
import { fmtMoney } from "@/lib/format";

interface MemberInfoProps {
  isMember: boolean;
  /** Tarifa con recargo de tarjeta: membresía o "Precio por tipo". */
  conRecargo: boolean;
  method: PaymentMethod;
  subtotal: number;
  cardBase: number;
  cardSurcharge: number;
}

export function MemberInfo({ isMember, conRecargo, method, subtotal, cardBase, cardSurcharge }: MemberInfoProps) {
  const membershipName = useMembershipName();
  if (!isMember && !conRecargo) return null;

  // "Precio por tipo" también cobra el 3% por tarjeta, pero sin el aviso de membresía.
  const showBreakdown = conRecargo && cardBase > 0 && (method === "tarjeta" || method === "mixto");

  return (
    <>
      {isMember && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
          <BadgePercent className="h-4 w-4 shrink-0" />
          <span className="text-sm font-medium">Precio de {membershipName} aplicado</span>
        </div>
      )}

      {showBreakdown && (
        <div className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-700">
          <div className="flex items-center justify-between text-sm">
            <span>Subtotal{isMember ? ` ${membershipName}` : ""}</span>
            <span>{fmtMoney(subtotal)}</span>
          </div>
          {method === "mixto" && (
            <div className="flex items-center justify-between text-sm">
              <span>Porción en tarjeta</span>
              <span>{fmtMoney(cardBase)}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-sm">
            <span>Cargo por tarjeta (3%)</span>
            <span>+{fmtMoney(cardSurcharge)}</span>
          </div>
        </div>
      )}
    </>
  );
}
