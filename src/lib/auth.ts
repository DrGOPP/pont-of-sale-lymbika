const TOKEN_KEY = "pos_jwt";
const USER_KEY = "pos_user";

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: { name: string };
}

export function saveAuth(jwt: string, user: AuthUser) {
  localStorage.setItem(TOKEN_KEY, jwt);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  // La cookie es la que deja pasar a las rutas (proxy.ts). 12 h para que cubra un turno completo:
  // con 8 vencía a media jornada y «Admin» mandaba a /login con la caja todavía abierta.
  document.cookie = `${TOKEN_KEY}=${jwt}; path=/; max-age=${60 * 60 * 12}`;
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
