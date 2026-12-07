import "server-only";

export { hashHost, hashIp, hashUserAgent } from "./hash";
export {
  OriginValidationError,
  assertSameOrigin,
  isSameOriginRequest,
} from "./origin";
export {
  RateLimitError,
  enforceRateLimit,
  type RateLimitProfile,
} from "./ratelimit";
export {
  getPublicErrorDetails,
  redactSecrets,
  toErrorCode,
  type RedactHints,
  type SecurityErrorCode,
} from "./redact";
export {
  secureRoute,
  type SecureRouteContext,
  type SecureRouteOptions,
} from "./request-guard";
export {
  HostPolicyError,
  assertKillSwitchDisabled,
  isPrivateHostOverrideEnabled,
  isPublicIpAddress,
  matchesAllowedSuffix,
  resolveAndValidateHost,
  validateMongoTargets,
  validatePostgresTarget,
  type HostPolicyErrorCode,
  type ValidatedAddress,
} from "./ssrf/host-policy";
export { UriValidationError } from "./uri/common";
export {
  parseMongoUri,
  type MongoHostEntry,
  type ParsedMongoConfig,
} from "./uri/parse-mongo";
export {
  parsePostgresUri,
  type ParsePostgresOptions,
  type ParsedPostgresConfig,
} from "./uri/parse-postgres";
