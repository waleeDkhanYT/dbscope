import "server-only";
import { resolve4, resolve6, resolveCname, resolveSrv } from "node:dns/promises";
import { eq } from "drizzle-orm";
import ipaddr from "ipaddr.js";
import { env } from "@/env";
import { db } from "@/server/db/client";
import { appSetting, hostBlocklist } from "@/server/db/schema";
import { hashHost } from "@/server/security/hash";

const DNS_TIMEOUT_MS = 3000;

export type HostPolicyErrorCode =
  | "HOST_NOT_ALLOWED"
  | "DNS_FAILED"
  | "KILL_SWITCH";

export class HostPolicyError extends Error {
  public readonly code: HostPolicyErrorCode;

  constructor(code: HostPolicyErrorCode, message: string) {
    super(message);
    this.name = "HostPolicyError";
    this.code = code;
  }
}

export interface ValidatedAddress {
  address: string;
  family: 4 | 6;
}

export function matchesAllowedSuffix(
  hostname: string,
  allowedSuffixes: readonly string[]
): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host || ipaddr.isValid(host)) {
    return false;
  }

  for (const rawSuffix of allowedSuffixes) {
    const suffix = rawSuffix.trim().toLowerCase();
    if (!suffix) continue;

    if (suffix.startsWith(".")) {
      // Whole-label match: ".neon.tech" matches "ep.neon.tech" but NOT "evil-neon.tech".
      if (host.length > suffix.length && host.endsWith(suffix)) {
        return true;
      }
    } else if (host === suffix || host.endsWith(`.${suffix}`)) {
      return true;
    }
  }

  return false;
}

const CGNAT_V4 = ipaddr.parseCIDR("100.64.0.0/10");
const LINK_LOCAL_V4 = ipaddr.parseCIDR("169.254.0.0/16");
const UNIQUE_LOCAL_V6 = ipaddr.parseCIDR("fc00::/7");
const LINK_LOCAL_V6 = ipaddr.parseCIDR("fe80::/10");

export function isPublicIpAddress(rawIp: string): boolean {
  let parsed: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    parsed = ipaddr.parse(rawIp);
  } catch {
    return false;
  }

  if (parsed.kind() === "ipv6") {
    const v6 = parsed as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) {
      return isPublicIpAddress(v6.toIPv4Address().toString());
    }
    if (v6.match(UNIQUE_LOCAL_V6) || v6.match(LINK_LOCAL_V6)) {
      return false;
    }
    return v6.range() === "unicast";
  }

  const v4 = parsed as ipaddr.IPv4;
  if (v4.match(CGNAT_V4) || v4.match(LINK_LOCAL_V4)) {
    return false;
  }
  return v4.range() === "unicast";
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new HostPolicyError("DNS_FAILED", "DNS lookup timed out."));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function assertKillSwitchDisabled(): Promise<void> {
  const rows = await db
    .select({ value: appSetting.value })
    .from(appSetting)
    .where(eq(appSetting.key, "kill_switch"))
    .limit(1);

  const first = rows[0];
  if (first && first.value?.enabled === true) {
    throw new HostPolicyError(
      "KILL_SWITCH",
      "Introspection is temporarily disabled."
    );
  }
}

async function assertHostNotBlocklisted(hostname: string): Promise<void> {
  const hostHash = hashHost(hostname);
  const rows = await db
    .select({ hostHash: hostBlocklist.hostHash })
    .from(hostBlocklist)
    .where(eq(hostBlocklist.hostHash, hostHash))
    .limit(1);

  if (rows.length > 0) {
    throw new HostPolicyError("HOST_NOT_ALLOWED", "Target host is blocked.");
  }
}

export function isPrivateHostOverrideEnabled(): boolean {
  // Hard-disabled in production regardless of env configuration.
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return env.ALLOW_PRIVATE_HOSTS_FOR_DEV === true;
}

export async function resolveAndValidateHost(
  hostname: string,
  allowedSuffixes: readonly string[],
  port: number,
  allowedPorts: readonly number[]
): Promise<ValidatedAddress[]> {
  if (!allowedPorts.includes(port)) {
    throw new HostPolicyError("HOST_NOT_ALLOWED", "Target port is not allowed.");
  }

  const devOverride = isPrivateHostOverrideEnabled();
  if (!devOverride && !matchesAllowedSuffix(hostname, allowedSuffixes)) {
    throw new HostPolicyError("HOST_NOT_ALLOWED", "Target host is not allowed.");
  }

  await assertKillSwitchDisabled();
  await assertHostNotBlocklisted(hostname);

  if (devOverride && hostname.toLowerCase() === "localhost") {
    return [{ address: "127.0.0.1", family: 4 }];
  }

  if (!devOverride) {
    // Reject CNAME chains targeting internal/private DNS zones.
    try {
      const cnames = await withTimeout(resolveCname(hostname), DNS_TIMEOUT_MS);
      for (const rawCname of cnames) {
        const cname = rawCname.replace(/\.$/, "").toLowerCase();
        if (
          cname === "localhost" ||
          cname.endsWith(".localhost") ||
          cname.endsWith(".internal") ||
          cname.endsWith(".local") ||
          cname.endsWith(".lan") ||
          cname.endsWith(".home.arpa") ||
          ipaddr.isValid(cname)
        ) {
          throw new HostPolicyError(
            "HOST_NOT_ALLOWED",
            "Target host CNAME points to a disallowed internal domain."
          );
        }
      }
    } catch (err) {
      if (err instanceof HostPolicyError) throw err;
      // ENODATA/ENOTFOUND when no CNAME exists is expected for A/AAAA records.
    }
  }

  const [v4Result, v6Result] = await Promise.allSettled([
    withTimeout(resolve4(hostname), DNS_TIMEOUT_MS),
    withTimeout(resolve6(hostname), DNS_TIMEOUT_MS),
  ]);

  const v4Addrs = v4Result.status === "fulfilled" ? v4Result.value : [];
  const v6Addrs = v6Result.status === "fulfilled" ? v6Result.value : [];

  const combined: ValidatedAddress[] = [
    ...v4Addrs.map((address) => ({ address, family: 4 as const })),
    ...v6Addrs.map((address) => ({ address, family: 6 as const })),
  ];

  if (combined.length === 0) {
    throw new HostPolicyError("DNS_FAILED", "Unable to resolve target host.");
  }

  if (!devOverride) {
    // Reject if ANY resolved address is non-public (prevents partial-private DNS responses).
    for (const entry of combined) {
      if (!isPublicIpAddress(entry.address)) {
        throw new HostPolicyError(
          "HOST_NOT_ALLOWED",
          "Target host resolves to a disallowed network range."
        );
      }
    }
  }

  return combined;
}

export async function validatePostgresTarget(
  hostname: string,
  port: number
): Promise<ValidatedAddress[]> {
  return resolveAndValidateHost(
    hostname,
    env.ALLOWED_PG_HOST_SUFFIXES,
    port,
    env.ALLOWED_PG_PORTS
  );
}

export async function validateMongoTargets(
  srv: boolean,
  hosts: ReadonlyArray<{ host: string; port: number }>
): Promise<Map<string, ValidatedAddress[]>> {
  const results = new Map<string, ValidatedAddress[]>();

  if (srv) {
    const srvHost = hosts[0]?.host;
    if (!srvHost) {
      throw new HostPolicyError("HOST_NOT_ALLOWED", "Target host is required.");
    }
    if (!matchesAllowedSuffix(srvHost, env.ALLOWED_MONGO_HOST_SUFFIXES)) {
      throw new HostPolicyError(
        "HOST_NOT_ALLOWED",
        "Target host is not allowed."
      );
    }
    await assertKillSwitchDisabled();
    await assertHostNotBlocklisted(srvHost);

    let records;
    try {
      records = await withTimeout(
        resolveSrv(`_mongodb._tcp.${srvHost}`),
        DNS_TIMEOUT_MS
      );
    } catch {
      throw new HostPolicyError(
        "DNS_FAILED",
        "Unable to resolve MongoDB SRV records."
      );
    }

    if (records.length === 0) {
      throw new HostPolicyError(
        "DNS_FAILED",
        "No MongoDB SRV records returned."
      );
    }

    // Note: The MongoDB Node driver re-resolves SRV/host records internally.
    // Residual DNS rebinding risk is mitigated by the strict suffix allowlist
    // and mandatory TLS certificate hostname verification (tls: true).
    for (const record of records) {
      const targetHost = record.name.replace(/\.$/, "").toLowerCase();
      const validated = await resolveAndValidateHost(
        targetHost,
        env.ALLOWED_MONGO_HOST_SUFFIXES,
        record.port,
        env.ALLOWED_MONGO_PORTS
      );
      results.set(targetHost, validated);
    }

    return results;
  }

  for (const entry of hosts) {
    const validated = await resolveAndValidateHost(
      entry.host,
      env.ALLOWED_MONGO_HOST_SUFFIXES,
      entry.port,
      env.ALLOWED_MONGO_PORTS
    );
    results.set(entry.host, validated);
  }

  return results;
}
