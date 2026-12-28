import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_ROUTES = ["/login"];

export function proxy(request: NextRequest) {
  const token = request.cookies.get("pos_jwt")?.value;
  const { pathname } = request.nextUrl;

  // Already logged in → redirect away from login
  if (token && pathname === "/login") {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Not logged in → redirect to login
  // Se guarda la pantalla pedida para volver a ella al iniciar sesión.
  if (!token && !PUBLIC_ROUTES.includes(pathname)) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // manifest.webmanifest y los PNG van sin cookies cuando Chrome instala la app
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.svg|.*\\.png).*)"],
};
