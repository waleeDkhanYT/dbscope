import { NextResponse, type NextRequest } from "next/server";

const AUTHENTICATED_PREFIXES = [
  "/inspector",
  "/admin",
  "/settings",
  "/setup-security",
];

const SESSION_COOKIE_NAMES = [
  "__Host-dbscope.session_token",
  "dbscope.session_token",
] as const;

const TWO_FACTOR_COOKIE_NAMES = [
  "__Host-dbscope.two_factor",
  "dbscope.two_factor",
] as const;

function buildCsp(nonce: string, isDev: boolean): string {
  // 'unsafe-inline' in style-src is required by Tailwind CSS v4 runtime/injected styles
  // and @xyflow/react inline transform/positioning styles on ERD nodes and edges.
  const scriptSrc = isDev
    ? `'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`
    : `'self' 'nonce-${nonce}' 'strict-dynamic'`;

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
}

function isProtectedPath(pathname: string): boolean {
  return AUTHENTICATED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function shouldDisableCache(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/two-factor" ||
    pathname.startsWith("/api") ||
    isProtectedPath(pathname)
  );
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSessionCookie = SESSION_COOKIE_NAMES.some((name) =>
    Boolean(request.cookies.get(name)?.value)
  );
  const hasTwoFactorCookie = TWO_FACTOR_COOKIE_NAMES.some((name) =>
    Boolean(request.cookies.get(name)?.value)
  );

  // Optimistic cookie-presence redirect only.
  // Real authorization (session validity, ban status, mustChangePassword, 2FA, role)
  // is enforced server-side in src/server/auth/guards.ts on every route and handler.
  if (isProtectedPath(pathname) && !hasSessionCookie) {
    const target = hasTwoFactorCookie ? "/two-factor" : "/login";
    return NextResponse.redirect(new URL(target, request.url));
  }

  if (pathname === "/two-factor" && !hasSessionCookie && !hasTwoFactorCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const cspHeader = buildCsp(nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set("Content-Security-Policy", cspHeader);
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains"
  );
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
  );
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("X-Frame-Options", "DENY");

  if (shouldDisableCache(pathname)) {
    response.headers.set("Cache-Control", "no-store");
  }

  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
