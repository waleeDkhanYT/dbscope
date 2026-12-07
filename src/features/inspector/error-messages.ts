export interface CoarseErrorDisplay {
  code: string;
  title: string;
  guidance: string;
}

export function describeInspectorError(
  code: string,
  retryAfterSeconds?: number
): CoarseErrorDisplay {
  switch (code) {
    case "INVALID_URI":
    case "INVALID_REQUEST":
      return {
        code,
        title: "Invalid connection string",
        guidance:
          "Check the URI scheme, required credentials, database name, and allowed TLS query parameters.",
      };
    case "HOST_NOT_ALLOWED":
      return {
        code,
        title: "Host or port blocked by policy",
        guidance:
          "Only approved cloud database host suffixes (such as .neon.tech or .mongodb.net) and default engine ports are permitted.",
      };
    case "DNS_FAILED":
      return {
        code,
        title: "Hostname lookup failed",
        guidance:
          "Verify the database hostname is spelled correctly and resolvable from public DNS.",
      };
    case "CONNECTION_TIMEOUT":
      return {
        code,
        title: "Connection timed out",
        guidance:
          "The database did not respond in time. If using a serverless database waking from idle, retry once.",
      };
    case "AUTH_FAILED":
      return {
        code,
        title: "Authentication failed",
        guidance:
          "Verify the database username, password, and authSource (for MongoDB). Use a dedicated read-only user.",
      };
    case "TLS_FAILED":
      return {
        code,
        title: "TLS verification failed",
        guidance:
          "The server certificate could not be verified. Connections require valid TLS with certificate verification enabled.",
      };
    case "PERMISSION_DENIED":
      return {
        code,
        title: "Permission denied",
        guidance:
          "The database role lacks catalog or metadata read privileges. See /read-only-setup for the minimum grants.",
      };
    case "TOO_LARGE":
      return {
        code,
        title: "Response size limit exceeded",
        guidance:
          "The database metadata exceeded the maximum payload cap for a single introspection request.",
      };
    case "TIMEOUT":
      return {
        code,
        title: "Query timed out",
        guidance:
          "The metadata query exceeded the server execution timeout. Try reducing sample size or retrying when load is lower.",
      };
    case "RATE_LIMITED":
      return {
        code,
        title: "Rate limit reached",
        guidance:
          typeof retryAfterSeconds === "number" && retryAfterSeconds > 0
            ? `Wait ${retryAfterSeconds} seconds before trying again.`
            : "Wait a moment before sending another introspection request.",
      };
    case "KILL_SWITCH":
      return {
        code,
        title: "Introspection temporarily disabled",
        guidance:
          "An administrator has paused database introspection. Try again later.",
      };
    default:
      return {
        code: "UNKNOWN",
        title: "Introspection failed",
        guidance:
          "An unexpected error occurred while reading metadata. Verify the connection and try again.",
      };
  }
}
