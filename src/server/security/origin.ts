import "server-only";
import { env } from "@/env";

export class OriginValidationError extends Error {
  public readonly statusCode = 403;

  constructor(message = "Cross-origin request blocked.") {
    super(message);
    this.name = "OriginValidationError";
  }
}

export function isSameOriginRequest(request: Request): boolean {
  const expectedOrigin = new URL(env.BETTER_AUTH_URL).origin;
  const originHeader = request.headers.get("origin");

  if (originHeader) {
    try {
      return new URL(originHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  return false;
}

export function assertSameOrigin(request: Request): void {
  if (!isSameOriginRequest(request)) {
    throw new OriginValidationError();
  }
}
