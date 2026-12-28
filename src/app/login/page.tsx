"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EVENTO_COOKIES_BLOQUEADAS, SESION_VENCIDA, cookieLegible, destinoSeguro, getToken, saveAuth, segundosRestantes } from "@/lib/auth";

export default function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [vencida, setVencida] = useState(false);
  const [sinCookies, setSinCookies] = useState(false);
  useEffect(() => {
    try {
      setVencida(new URLSearchParams(window.location.search).get("vencida") === "1" || sessionStorage.getItem(SESION_VENCIDA) === "1");
    } catch {}
    // SesionSync puede avisar antes de que esta pantalla escuche: se revisa también aquí.
    const jwt = getToken();
    if (jwt && (segundosRestantes(jwt) ?? 1) > 0 && !cookieLegible(jwt)) setSinCookies(true);
    const bloqueadas = () => setSinCookies(true);
    window.addEventListener(EVENTO_COOKIES_BLOQUEADAS, bloqueadas);
    return () => window.removeEventListener(EVENTO_COOKIES_BLOQUEADAS, bloqueadas);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/auth/local`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, password }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        setError(data?.error?.message || "Credenciales incorrectas.");
        return;
      }

      if (!saveAuth(data.jwt, data.user)) {
        // Sin cookie proxy.ts regresaría a /login: se queda aquí y avisa en vez de recargar sin fin.
        setSinCookies(true);
        return;
      }
      // Navegación completa a la pantalla pedida: descarta lo que el router precargó sin sesión
      // (redirecciones a /login). El carrito (sessionStorage) y la caja (Strapi) siguen igual.
      window.location.replace(destinoSeguro(new URLSearchParams(window.location.search).get("next")));
      return;
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm space-y-6">
        {/* Logo + title */}
        <div className="flex flex-col items-center gap-3">
          <img src="/logo.svg" alt="Logo" className="h-14 w-14 rounded-2xl" />
          <div className="text-center">
            <h1 className="text-2xl font-bold">Punto de Venta</h1>
            <p className="text-sm text-muted-foreground">Inicia sesión para continuar</p>
            {sinCookies && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800 ring-1 ring-red-200">
                Tu navegador está bloqueando las cookies. Permítelas para este sitio y vuelve a entrar.
              </p>
            )}
            {vencida && !sinCookies && (
              <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
                Tu sesión venció, vuelve a entrar.
              </p>
            )}
          </div>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border bg-white p-6 shadow-sm"
        >
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Correo o usuario</label>
            <Input
              type="text"
              placeholder="usuario@farmacia.com"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Contraseña</label>
            <Input
              type="password"
              placeholder="••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button
            type="submit"
            className="h-11 w-full bg-primary text-primary-foreground hover:bg-primary/90"
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Iniciar sesión"
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
