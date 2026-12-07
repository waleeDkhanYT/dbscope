import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import {
  AuthGuardError,
  requireReadySuperAdmin,
  requireReadyUser,
  type AppRole,
  type AuthSession,
} from "@/server/auth";
import { db } from "@/server/db/client";
import { auditLog } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { hashIp, hashUserAgent } from "./hash";
import { OriginValidationError, assertSameOrigin } from "./origin";
import { RateLimitError, enforceRateLimit, type RateLimitProfile } from "./ratelimit";
import {
  getPublicErrorDetails,
  toErrorCode,
  type SecurityErrorCode,
} from "./redact";
import { assertKillSwitchDisabled } from "./ssrf/host-policy";

const MAX_BODY_BYTES = 8 * 1024; // 8 KB

export interface SecureRouteContext<TInput> {
  request: Request;
  session: AuthSession;
  input: TInput;
  ipHash: string;
  userAgentHash: string;
}

export interface SecureRouteOptions<TSchema extends z.ZodTypeAny> {
  roles: ReadonlyArray<AppRole>;
  schema: TSchema;
  rateLimit: RateLimitProfile;
  auditAction?: string;
  handler: (ctx: SecureRouteContext<z.infer<TSchema>>) => Promise<unknown>;
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

function jsonNoStore(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(extraHeaders ?? {}),
    },
  });
}

async function readBoundedJson(request: Request): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_BODY_BYTES) {
      const err = new Error("Payload too large");
      (err as Error & { code?: string }).code = "TOO_LARGE";
      throw err;
    }
  }

  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
    const err = new Error("Payload too large");
    (err as Error & { code?: string }).code = "TOO_LARGE";
    throw err;
  }

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

function errorResponse(code: SecurityErrorCode, retryAfter?: number) {
  const details = getPublicErrorDetails(code);
  const headers =
    typeof retryAfter === "number"
      ? { "Retry-After": String(retryAfter) }
      : undefined;
  return jsonNoStore(
    { error: code, message: details.message },
    details.status,
    headers
  );
}

export function secureRoute<TSchema extends z.ZodTypeAny>(
  options: SecureRouteOptions<TSchema>
): (request: Request) => Promise<NextResponse> {
  return async (request: Request) => {
    const ipHash = hashIp(getClientIp(request));
    const userAgentHash = hashUserAgent(
      request.headers.get("user-agent") ?? "unknown"
    );

    try {
      assertSameOrigin(request);

      const session =
        options.roles.length === 1 && options.roles[0] === "super_admin"
          ? await requireReadySuperAdmin(request.headers)
          : await requireReadyUser(request.headers);

      if (
        session.user.role !== "super_admin" &&
        !options.roles.includes((session.user.role as AppRole) ?? "user")
      ) {
        return errorResponse("PERMISSION_DENIED");
      }

      await enforceRateLimit({
        profile: options.rateLimit,
        userId: session.user.id,
        ipHash,
        dailyIntrospectionLimit: session.user.dailyIntrospectionLimit,
      });

      if (options.rateLimit === "introspection") {
        await assertKillSwitchDisabled();
      }

      const rawJson = await readBoundedJson(request);
      if (rawJson === null) {
        return jsonNoStore(
          { error: "INVALID_REQUEST", message: "Invalid JSON payload." },
          400
        );
      }

      const parsed = options.schema.safeParse(rawJson);
      if (!parsed.success) {
        return jsonNoStore(
          { error: "INVALID_REQUEST", message: "Request validation failed." },
          400
        );
      }

      const result = await options.handler({
        request,
        session,
        input: parsed.data,
        ipHash,
        userAgentHash,
      });

      if (options.auditAction) {
        await db.insert(auditLog).values({
          actorUserId: session.user.id,
          action: options.auditAction,
          metadata: { status: "success" },
          ipHash,
          userAgentHash,
        });
      }

      return jsonNoStore(result, 200);
    } catch (err) {
      if (err instanceof OriginValidationError) {
        return errorResponse("PERMISSION_DENIED");
      }
      if (err instanceof AuthGuardError) {
        return jsonNoStore(
          { error: err.code, message: err.message },
          err.statusCode
        );
      }
      if (err instanceof RateLimitError) {
        return jsonNoStore(
          {
            error: "RATE_LIMITED",
            message: getPublicErrorDetails("RATE_LIMITED").message,
          },
          err.statusCode,
          { "Retry-After": String(err.retryAfterSeconds) }
        );
      }

      const code = toErrorCode(err);
      // Never log raw driver error messages; log only coarse error code and hashed IP.
      logger.warn("secure_route_error", {
        code,
        ipHash,
      });
      return errorResponse(code);
    }
  };
}
