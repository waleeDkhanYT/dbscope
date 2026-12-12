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
import { extractClientIp, parseDeviceName } from "./client-info";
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
  clientIp: string;
  deviceName: string;
  ipHash: string;
  userAgentHash: string;
}

export interface SecureRouteOptions<
  TSchema extends z.ZodTypeAny,
  TResult,
> {
  roles: ReadonlyArray<AppRole>;
  schema: TSchema;
  rateLimit: RateLimitProfile;
  auditAction?: string;
  auditMetadata?: (
    result: NoInfer<TResult>,
    input: z.infer<TSchema>
  ) => Record<string, string | number | boolean | null>;
  handler: (ctx: SecureRouteContext<z.infer<TSchema>>) => Promise<TResult>;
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

export function secureRoute<
  TSchema extends z.ZodTypeAny,
  TResult,
>(
  options: SecureRouteOptions<TSchema, TResult>
): (request: Request) => Promise<NextResponse> {
  return async (request: Request) => {
    const clientIp = extractClientIp(request.headers);
    const deviceName = parseDeviceName(request.headers.get("user-agent"));
    const ipHash = hashIp(clientIp);
    const userAgentHash = hashUserAgent(
      request.headers.get("user-agent") ?? "unknown"
    );
    const requestPath = (() => {
      try {
        return new URL(request.url).pathname;
      } catch {
        return "/";
      }
    })();
    let authenticatedUserId: string | null = null;

    try {
      assertSameOrigin(request);

      const session =
        options.roles.length === 1 && options.roles[0] === "super_admin"
          ? await requireReadySuperAdmin(request.headers)
          : await requireReadyUser(request.headers);
      authenticatedUserId = session.user.id;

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
        if (options.auditAction) {
          await db
            .insert(auditLog)
            .values({
              actorUserId: session.user.id,
              action: `${options.auditAction}.failed`,
              metadata: {
                status: "error",
                errorCode: "INVALID_REQUEST",
                reason: "invalid_json",
                method: request.method,
                path: requestPath,
                ip: clientIp,
                device: deviceName,
              },
              ipHash,
              userAgentHash,
            })
            .catch(() => {});
        }
        return jsonNoStore(
          { error: "INVALID_REQUEST", message: "Invalid JSON payload." },
          400
        );
      }

      const parsed = options.schema.safeParse(rawJson);
      if (!parsed.success) {
        if (options.auditAction) {
          await db
            .insert(auditLog)
            .values({
              actorUserId: session.user.id,
              action: `${options.auditAction}.failed`,
              metadata: {
                status: "error",
                errorCode: "INVALID_REQUEST",
                reason: "validation_failed",
                method: request.method,
                path: requestPath,
                ip: clientIp,
                device: deviceName,
              },
              ipHash,
              userAgentHash,
            })
            .catch(() => {});
        }
        return jsonNoStore(
          { error: "INVALID_REQUEST", message: "Request validation failed." },
          400
        );
      }

      const result = await options.handler({
        request,
        session,
        input: parsed.data,
        clientIp,
        deviceName,
        ipHash,
        userAgentHash,
      });

      if (options.auditAction) {
        const extraMeta = options.auditMetadata
          ? options.auditMetadata(result, parsed.data)
          : {};
        await db.insert(auditLog).values({
          actorUserId: session.user.id,
          action: options.auditAction,
          metadata: {
            status: "success",
            method: request.method,
            path: requestPath,
            ip: clientIp,
            device: deviceName,
            ...extraMeta,
          },
          ipHash,
          userAgentHash,
        });
      }

      return jsonNoStore(result, 200);
    } catch (err) {
      if (options.auditAction) {
        const failureCode =
          err instanceof OriginValidationError
            ? "ORIGIN_DENIED"
            : err instanceof AuthGuardError
              ? err.code
              : err instanceof RateLimitError
                ? err.code
                : toErrorCode(err);
        await db
          .insert(auditLog)
          .values({
            actorUserId: authenticatedUserId,
            action: `${options.auditAction}.failed`,
            metadata: {
              status: "error",
              errorCode: failureCode,
              method: request.method,
              path: requestPath,
              ip: clientIp,
              device: deviceName,
            },
            ipHash,
            userAgentHash,
          })
          .catch(() => {});
      }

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
