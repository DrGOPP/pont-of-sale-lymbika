"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { LogOut, Settings, DoorClosed, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { clearAuth, getUser, AuthUser } from "@/lib/auth";
import { useForbidden } from "@/lib/forbidden-context";
import { useCaja } from "@/lib/caja-context";
import { PERMISO_CAMBIAR_SUCURSAL, usePermisos } from "@/lib/permisos-context";
import { SECCIONES_ADMIN, seccionPermitida } from "@/lib/admin-secciones";
import { CierreCajaDialog } from "@/components/cierre-caja-dialog";
import { fmtMoney } from "@/lib/format";
import { LOGO_DEFAULT } from "@/lib/marca";

export function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [mounted, setMounted] = useState(false);
  const { isForbidden } = useForbidden();
  const { caja, efectivo, setCambiandoFarmacia, marca } = useCaja();
  const { listo: permisosListos, puede } = usePermisos();
  // "Admin" lleva a la primera sección que el rol puede abrir; sin ninguna, no se muestra.
  const primeraSeccion = permisosListos ? SECCIONES_ADMIN.find((s) => seccionPermitida(s, puede)) : undefined;
  const [cierreOpen, setCierreOpen] = useState(false);

  useEffect(() => {
    setUser(getUser());
    setMounted(true);
  }, [pathname]);

  // En /login no hay barra: con la cookie vencida y el usuario aún en localStorage salía «Admin»,
  // y su <Link> precargaba la redirección a /login que luego se reusaba ya con sesión.
  if (!mounted || !user || pathname === "/login") return null;

  function handleLogout() {
    clearAuth();
    setUser(null);
    router.push("/login");
  }

  return (
    <>
    <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-primary px-4 text-primary-foreground">
      <div className="flex items-center gap-3">
        {/* El logo de una farmacia suele ser transparente y se pierde sobre su color principal:
            va en un círculo blanco con margen. El de Lymbika ya trae su fondo y se queda igual. */}
        <img
          src={marca.logoUrl}
          alt="Logo"
          className={`h-9 w-9 rounded-full object-contain ${marca.logoUrl === LOGO_DEFAULT ? "" : "bg-white p-1"}`}
        />
        <div>
          <h1 className="text-sm font-bold leading-tight">
            {caja?.pharmacy?.nombre ?? "Caja no Iniciada"}
            {user && (
              <span className="ml-2 font-normal opacity-70">— operador: {user.username}</span>
            )}
          </h1>
          <p className="text-xs text-primary-foreground/70">Punto de Venta</p>
        </div>
        {caja && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge className="cursor-default bg-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/30">
                  {caja.tipoCambio ? `USD ${fmtMoney(caja.tipoCambio)}` : "Caja abierta"}
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="space-y-1 text-xs">
                <p><span className="font-semibold">Apertura:</span> {new Date(caja.fecha).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}</p>
                <p><span className="font-semibold">Fondo inicial:</span> {fmtMoney(caja.fondoInicial)}</p>
                <p><span className="font-semibold">Operador:</span> {caja.operador}</p>
                <p><span className="font-semibold">Sucursal:</span> {caja.pharmacy?.nombre}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        {efectivo && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge className="cursor-default bg-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/30">
                  Caja {fmtMoney(efectivo.efectivoMXN)}
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="space-y-1 text-xs">
                <p><span className="font-semibold">Fondo inicial:</span> {fmtMoney(efectivo.fondoInicial)}</p>
                <p><span className="font-semibold">Ventas efectivo:</span> {fmtMoney(efectivo.ventasNetoMXN)}</p>
                {efectivo.devolucionesMXN > 0 && (
                  <p><span className="font-semibold">Devoluciones:</span> -{fmtMoney(efectivo.devolucionesMXN)}</p>
                )}
                {efectivo.efectivoUSD > 0 && (
                  <p><span className="font-semibold">Dólares:</span> {fmtMoney(efectivo.efectivoUSD)} USD</p>
                )}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>

      <div className="flex items-center gap-2">
          {/* Solo en la pantalla de venta (ahí vive el diálogo) y para el rol con la casilla
              Pos-stock → cambiarSucursal en Strapi (un cajero se queda en su farmacia). */}
          {caja && !isForbidden && pathname === "/" && puede(PERMISO_CAMBIAR_SUCURSAL) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-2 text-xs text-white hover:bg-primary-foreground/10"
              onClick={() => setCambiandoFarmacia(true)}
            >
              <ArrowLeftRight className="h-4 w-4" />
              Cambiar sucursal
            </Button>
          )}
          {caja && (
            <Button
              variant="destructive"
              size="sm"
              className="h-8 gap-2 text-xs"
              onClick={() => setCierreOpen(true)}
            >
              <DoorClosed className="h-4 w-4" />
              Cerrar Caja
            </Button>
          )}
          {!isForbidden && primeraSeccion && (
            <Link href={primeraSeccion.href} prefetch={false}>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-2 text-xs text-white hover:bg-primary-foreground/10"
              >
                <Settings className="h-4 w-4" />
                Admin
              </Button>
            </Link>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-white hover:bg-primary-foreground/10"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
          </Button>
      </div>
    </header>

    <CierreCajaDialog open={cierreOpen} onClose={() => setCierreOpen(false)} />
    </>
  );
}
