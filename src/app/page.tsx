import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const SESSION_COOKIE_NAMES = [
  "__Host-dbscope.session_token",
  "dbscope.session_token",
] as const;

async function RootRedirect(): Promise<React.ReactNode> {
  const cookieStore = await cookies();
  const hasSessionCookie = SESSION_COOKIE_NAMES.some((name) =>
    Boolean(cookieStore.get(name)?.value)
  );

  // Optimistic redirect only; all routes and handlers enforce full server-side auth.
  return redirect(hasSessionCookie ? "/inspector" : "/login");
}

export default function HomePage() {
  return (
    <React.Suspense fallback={null}>
      <RootRedirect />
    </React.Suspense>
  );
}
