const TOKEN_KEY = "pos_jwt";
const USER_KEY = "pos_user";

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: { name: string };
}

/**
 * La sesión vive en dos lugares: localStorage (la usan las pantallas para llamar a Strapi) y la
 * cookie `pos_jwt` (la lee `proxy.ts` para dejar pasar a las rutas). Antes la cookie duraba 8 h
 * fijas y localStorage no vencía: pasadas las 8 h la caja seguía viva, pero «Admin» mandaba a
 * /login. Ahora la cookie dura lo mismo que el JWT y `sincronizarSesion` las mantiene iguales.
 */
const OCHO_HORAS = 60 * 60 * 8;
/** Bandera de pestaña para que /login diga «Tu sesión venció». */
export const SESION_VENCIDA = "pos:sesion-vencida";
/** Lo dispara SesionSync cuando el navegador no guarda la cookie; /login lo muestra. */
export const EVENTO_COOKIES_BLOQUEADAS = "pos:cookies-bloqueadas";

/** Segundos que le quedan al JWT (su `exp`); null si no trae fecha o no se puede leer. */
export function segundosRestantes(jwt: string, ahora = Date.now()): number | null {
  try {
    const parte = jwt.split(".")[1];
    if (!parte) return null;
    const json = JSON.parse(atob(parte.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parte.length / 4) * 4, "=")));
    return typeof json.exp === "number" ? Math.floor(json.exp - ahora / 1000) : null;
  } catch {
    return null;
  }
}

/** ¿La cookie de sesión se puede leer con ese JWT? Si el navegador bloquea cookies, no. */
export function cookieLegible(jwt: string): boolean {
  return document.cookie.split("; ").includes(`${TOKEN_KEY}=${jwt}`);
}

/** Escribe la cookie y devuelve si quedó guardada (un navegador que bloquea cookies la ignora). */
function escribirCookie(jwt: string): boolean {
  const resta = segundosRestantes(jwt);
  // Sin `exp` legible se conserva el comportamiento anterior (8 h).
  const maxAge = resta == null ? OCHO_HORAS : Math.max(0, resta);
  document.cookie = `${TOKEN_KEY}=${jwt}; path=/; max-age=${maxAge}; samesite=lax`;
  return cookieLegible(jwt);
}

/** Guarda la sesión; devuelve false si el navegador no guardó la cookie (proxy.ts no dejaría pasar). */
export function saveAuth(jwt: string, user: AuthUser): boolean {
  localStorage.setItem(TOKEN_KEY, jwt);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  try {
    sessionStorage.removeItem(SESION_VENCIDA);
  } catch {}
  return escribirCookie(jwt);
}

/**
 * Deja cookie y localStorage en el mismo estado. JWT vigente → renueva la cookie con lo que le
 * queda; JWT vencido → borra los dos (no el carrito ni la farmacia elegida) y marca la pestaña
 * para avisar; sin token → borra una cookie que hubiera quedado sola. «cookie-bloqueada»: el JWT
 * sirve pero el navegador no guarda la cookie; quien llama no debe salir de /login (proxy.ts lo
 * regresaría y la pantalla recargaría sin fin).
 */
export function sincronizarSesion(): "vigente" | "vencida" | "sin-sesion" | "cookie-bloqueada" {
  if (typeof window === "undefined") return "sin-sesion";
  const jwt = getToken();
  if (!jwt) {
    if (document.cookie.includes(`${TOKEN_KEY}=`)) document.cookie = `${TOKEN_KEY}=; path=/; max-age=0`;
    return "sin-sesion";
  }
  const resta = segundosRestantes(jwt);
  if (resta != null && resta <= 0) {
    clearAuth();
    try {
      sessionStorage.setItem(SESION_VENCIDA, "1");
    } catch {}
    return "vencida";
  }
  return escribirCookie(jwt) ? "vigente" : "cookie-bloqueada";
}

/**
 * A dónde volver tras iniciar sesión: solo una ruta del mismo origen y nunca /login. Se resuelve
 * con `URL` contra el origen actual porque el navegador interpreta «//x», «/\x» o «\x» como
 * otro dominio; lo que no quede en el mismo origen va a «/».
 */
export function destinoSeguro(siguiente: string | null | undefined, origen = typeof window === "undefined" ? "" : window.location.origin): string {
  if (!siguiente || !origen || !siguiente.startsWith("/")) return "/";
  try {
    const url = new URL(siguiente, origen);
    if (url.origin !== origen || url.pathname.startsWith("/login")) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  document.cookie = `${TOKEN_KEY}=; path=/; max-age=0`;
}

export function isAuthenticated(): boolean {
  return !!getToken();
}

export class ForbiddenError extends Error {
  constructor() {
    super("403");
    this.name = "ForbiddenError";
  }
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  // Con FormData (subir un archivo) el navegador pone el Content-Type con el boundary del
  // multipart; forzar JSON aquí haría que Strapi no encontrara el archivo.
  const esArchivo = options.body instanceof FormData;
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(esArchivo ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });

  if (res.status === 403) throw new ForbiddenError();

  return res;
}
