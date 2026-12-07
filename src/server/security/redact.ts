import "server-only";
import { HostPolicyError } from "./ssrf/host-policy";
import { UriValidationError } from "./uri/common";

export type SecurityErrorCode =
  | "INVALID_URI"
  | "HOST_NOT_ALLOWED"
  | "DNS_FAILED"
  | "CONNECTION_TIMEOUT"
  | "AUTH_FAILED"
  | "TLS_FAILED"
  | "PERMISSION_DENIED"
  | "TOO_LARGE"
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "KILL_SWITCH"
  | "UNKNOWN";

export interface RedactHints {
  password?: string;
  username?: string;
  host?: string;
}

const PUBLIC_ERROR_MAP: Record<
  SecurityErrorCode,
  { status: number; message: string }
> = {
  INVALID_URI: {
    status: 400,
    message: "The connection string format or parameters are invalid.",
  },
  HOST_NOT_ALLOWED: {
    status: 403,
    message: "The target host or port is not permitted by security policy.",
  },
  DNS_FAILED: {
    status: 502,
    message: "Unable to resolve the target database hostname.",
  },
  CONNECTION_TIMEOUT: {
    status: 504,
    message: "Timed out while connecting to the target database.",
  },
  AUTH_FAILED: {
    status: 401,
    message: "Authentication failed for the target database.",
  },
  TLS_FAILED: {
    status: 502,
    message: "TLS certificate verification failed for the target database.",
  },
  PERMISSION_DENIED: {
    status: 403,
    message: "Permission denied.",
  },
  TOO_LARGE: {
    status: 413,
    message: "Request or response payload exceeds the allowed size limit.",
  },
  TIMEOUT: {
    status: 504,
    message: "The operation exceeded the maximum allowed execution time.",
  },
  RATE_LIMITED: {
    status: 429,
    message: "Too many requests. Please try again later.",
  },
  KILL_SWITCH: {
    status: 503,
    message: "Database introspection is temporarily disabled.",
  },
  UNKNOWN: {
    status: 500,
    message: "An unexpected error occurred.",
  },
};

export function getPublicErrorDetails(code: SecurityErrorCode): {
  status: number;
  message: string;
} {
  switch (code) {
    case "INVALID_URI":
      return PUBLIC_ERROR_MAP.INVALID_URI;
    case "HOST_NOT_ALLOWED":
      return PUBLIC_ERROR_MAP.HOST_NOT_ALLOWED;
    case "DNS_FAILED":
      return PUBLIC_ERROR_MAP.DNS_FAILED;
    case "CONNECTION_TIMEOUT":
      return PUBLIC_ERROR_MAP.CONNECTION_TIMEOUT;
    case "AUTH_FAILED":
      return PUBLIC_ERROR_MAP.AUTH_FAILED;
    case "TLS_FAILED":
      return PUBLIC_ERROR_MAP.TLS_FAILED;
    case "PERMISSION_DENIED":
      return PUBLIC_ERROR_MAP.PERMISSION_DENIED;
    case "TOO_LARGE":
      return PUBLIC_ERROR_MAP.TOO_LARGE;
    case "TIMEOUT":
      return PUBLIC_ERROR_MAP.TIMEOUT;
    case "RATE_LIMITED":
      return PUBLIC_ERROR_MAP.RATE_LIMITED;
    case "KILL_SWITCH":
      return PUBLIC_ERROR_MAP.KILL_SWITCH;
    case "UNKNOWN":
      return PUBLIC_ERROR_MAP.UNKNOWN;
  }
}

function replaceExactSecret(text: string, secret: string | undefined): string {
  if (!secret || secret.length === 0) return text;
  let result = text.split(secret).join("[REDACTED]");
  const encoded = encodeURIComponent(secret);
  if (encoded !== secret) {
    result = result.split(encoded).join("[REDACTED]");
  }
  return result;
}

export function redactSecrets(input: unknown, hints?: RedactHints): string {
  let raw: string;
  if (input instanceof Error) {
    raw = input.message || input.name;
  } else if (typeof input === "string") {
    raw = input;
  } else {
    try {
      raw = JSON.stringify(input) ?? String(input);
    } catch {
      raw = "[unserializable]";
    }
  }

  let out = raw;
  // Remove exact known secrets first (including URL-encoded variants).
  out = replaceExactSecret(out, hints?.password);
  out = replaceExactSecret(out, hints?.username);
  out = replaceExactSecret(out, hints?.host);

  // Remove full URI-looking substrings.
  out = out.replace(
    /\b(?:postgres(?:ql)?|mongodb(?:\+srv)?|https?|rediss?):\/\/[^\s"'`<>]+/gi,
    "[REDACTED_URI]"
  );

  // Remove user:password@ credentials in any remaining authority fragments.
  out = out.replace(
    /[^\s:@/"'`]+:[^\s@/"'`]+@[^\s/"'`]+/g,
    "[REDACTED_CREDENTIALS]"
  );

  // Remove common key=value / Bearer secret shapes.
  out = out.replace(
    /\b(password|passwd|pwd|secret|token|api_key|apikey)\s*[:=]\s*[^\s,;]+/gi,
    "$1=[REDACTED]"
  );
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");

  return out;
}

function readErrorString(err: unknown, key: "code" | "name" | "message"): string {
  if (typeof err !== "object" || err === null) return "";
  const val = Object.getOwnPropertyDescriptor(err, key)?.value;
  return typeof val === "string" ? val : "";
}

function readErrorNumber(err: unknown, key: string): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const val = Object.getOwnPropertyDescriptor(err, key)?.value;
  return typeof val === "number" ? val : undefined;
}

export function toErrorCode(err: unknown): SecurityErrorCode {
  if (err instanceof UriValidationError) {
    return "INVALID_URI";
  }
  if (err instanceof HostPolicyError) {
    return err.code;
  }

  const code = readErrorString(err, "code").toUpperCase();
  const numCode = readErrorNumber(err, "code");
  const name = readErrorString(err, "name");
  const msg = readErrorString(err, "message").toLowerCase();

  if (code === "TOO_LARGE" || msg.includes("too large")) {
    return "TOO_LARGE";
  }
  if (code === "RATE_LIMITED") {
    return "RATE_LIMITED";
  }
  if (code === "KILL_SWITCH") {
    return "KILL_SWITCH";
  }

  // DNS failures
  if (
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "ENODATA" ||
    code === "ESERVFAIL"
  ) {
    return "DNS_FAILED";
  }

  // TLS failures
  if (
    code.startsWith("ERR_TLS") ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "CERT_HAS_EXPIRED" ||
    code === "ERR_SSL_WRONG_VERSION_NUMBER" ||
    msg.includes("certificate") ||
    msg.includes("tls") ||
    msg.includes("ssl")
  ) {
    return "TLS_FAILED";
  }

  // Auth failures (Postgres 28P01/28000, Mongo 18)
  if (
    code === "28P01" ||
    code === "28000" ||
    numCode === 18 ||
    msg.includes("authentication failed") ||
    msg.includes("password authentication failed")
  ) {
    return "AUTH_FAILED";
  }

  // Permission denied (Postgres 42501, Mongo 13)
  if (
    code === "42501" ||
    numCode === 13 ||
    msg.includes("permission denied") ||
    msg.includes("not authorized")
  ) {
    return "PERMISSION_DENIED";
  }

  // Query/operation timeout (Postgres 57014, Mongo 50)
  if (
    code === "57014" ||
    numCode === 50 ||
    msg.includes("statement timeout") ||
    msg.includes("maxtimems") ||
    msg.includes("exceeded time limit")
  ) {
    return "TIMEOUT";
  }

  // Connection timeout / unreachable
  if (
    code === "ETIMEDOUT" ||
    code === "ESOCKETTIMEDOUT" ||
    code === "ECONNREFUSED" ||
    code === "EHOSTUNREACH" ||
    code === "ENETUNREACH" ||
    name === "MongoServerSelectionError" ||
    msg.includes("connection terminated") ||
    msg.includes("timeout")
  ) {
    return "CONNECTION_TIMEOUT";
  }

  return "UNKNOWN";
}
