import "server-only";

export const MAX_URI_LENGTH = 2048;

export class UriValidationError extends Error {
  public readonly code = "INVALID_URI" as const;

  constructor(message = "Invalid database connection URI.") {
    super(message);
    this.name = "UriValidationError";
  }
}

export function assertBasicUriSafety(rawUri: string): void {
  if (typeof rawUri !== "string" || rawUri.length === 0) {
    throw new UriValidationError("Connection URI is required.");
  }
  if (rawUri.length > MAX_URI_LENGTH) {
    throw new UriValidationError("Connection URI exceeds maximum length.");
  }
  // Reject ASCII control chars (0x00-0x1F, 0x7F) and any whitespace.
  if (/[\x00-\x1f\x7f\s]/.test(rawUri)) {
    throw new UriValidationError(
      "Connection URI contains invalid control or whitespace characters."
    );
  }
  if (rawUri.includes("#")) {
    throw new UriValidationError("Connection URI must not contain fragments.");
  }
}

/**
 * Extracts raw authority (userinfo@host[:port]) and validates against
 * multiple-@, backslash, and encoded-slash tricks before WHATWG URL parsing.
 */
export function extractRawAuthority(rawUri: string): {
  scheme: string;
  userinfo: string;
  hostPortPart: string;
} {
  const schemeEnd = rawUri.indexOf("://");
  if (schemeEnd <= 0) {
    throw new UriValidationError("Connection URI scheme is invalid.");
  }
  const scheme = rawUri.slice(0, schemeEnd).toLowerCase();
  const afterScheme = rawUri.slice(schemeEnd + 3);
  const slashIdx = afterScheme.indexOf("/");
  const queryIdx = afterScheme.indexOf("?");
  let authorityEnd = afterScheme.length;
  if (slashIdx !== -1) authorityEnd = Math.min(authorityEnd, slashIdx);
  if (queryIdx !== -1) authorityEnd = Math.min(authorityEnd, queryIdx);

  const authority = afterScheme.slice(0, authorityEnd);
  if (!authority || authority.includes("\\")) {
    throw new UriValidationError("Connection URI authority is invalid.");
  }

  const firstAt = authority.indexOf("@");
  const lastAt = authority.lastIndexOf("@");
  if (firstAt !== lastAt) {
    throw new UriValidationError(
      "Connection URI must contain at most one userinfo separator."
    );
  }

  if (firstAt === -1) {
    return { scheme, userinfo: "", hostPortPart: authority };
  }

  return {
    scheme,
    userinfo: authority.slice(0, firstAt),
    hostPortPart: authority.slice(firstAt + 1),
  };
}

export function validateRawHostname(rawHost: string): string {
  if (!rawHost || rawHost.length > 253) {
    throw new UriValidationError("Target hostname is invalid.");
  }
  // Reject percent-encoding, brackets (IPv6 literals), slashes, backslashes, or non-ASCII.
  if (
    rawHost.includes("%") ||
    rawHost.includes("[") ||
    rawHost.includes("]") ||
    rawHost.includes("/") ||
    rawHost.includes("\\") ||
    !/^[\x21-\x7e]+$/.test(rawHost)
  ) {
    throw new UriValidationError("Target hostname format is not allowed.");
  }

  const lower = rawHost.toLowerCase();
  if (
    lower.startsWith(".") ||
    lower.endsWith(".") ||
    lower.includes("..") ||
    lower === "localhost" ||
    lower.endsWith(".localhost")
  ) {
    throw new UriValidationError("Target hostname is not allowed.");
  }

  // Reject decimal/hex/octal single-label or dotted IPv4-like forms.
  if (/^\d+$/.test(lower) || /^0x[0-9a-f]+$/i.test(lower)) {
    throw new UriValidationError("IP-literal hosts are not allowed.");
  }
  if (/^[\da-fx.]+$/i.test(lower) && lower.split(".").length === 4) {
    throw new UriValidationError("IP-literal hosts are not allowed.");
  }

  // Strict ASCII LDH hostname labels.
  const labels = lower.split(".");
  if (labels.length < 2) {
    throw new UriValidationError("Target hostname must be a FQDN.");
  }
  for (const label of labels) {
    if (
      label.length === 0 ||
      label.length > 63 ||
      label.startsWith("-") ||
      label.endsWith("-") ||
      label.startsWith("xn--") ||
      !/^[a-z0-9-]+$/.test(label)
    ) {
      throw new UriValidationError("Target hostname contains invalid labels.");
    }
  }

  return lower;
}

export function parseStrictPort(rawPort: string, defaultPort: number): number {
  if (!rawPort) return defaultPort;
  if (!/^\d{1,5}$/.test(rawPort)) {
    throw new UriValidationError("Target port is invalid.");
  }
  const port = Number.parseInt(rawPort, 10);
  if (port < 1 || port > 65535) {
    throw new UriValidationError("Target port is out of range.");
  }
  return port;
}

export function decodeCredentialPart(raw: string, label: string): string {
  try {
    const decoded = decodeURIComponent(raw);
    if (!decoded) {
      throw new UriValidationError(`Database ${label} is required.`);
    }
    return decoded;
  } catch (err) {
    if (err instanceof UriValidationError) throw err;
    throw new UriValidationError(`Database ${label} encoding is invalid.`);
  }
}
