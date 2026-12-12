import "server-only";

export interface HeaderGetter {
  get(name: string): string | null;
}

export function extractClientIp(hdrs?: HeaderGetter | null): string {
  if (!hdrs) return "unknown";
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = hdrs.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const cfIp = hdrs.get("cf-connecting-ip")?.trim();
  return cfIp || "unknown";
}

export function parseDeviceName(userAgent?: string | null): string {
  const ua = (userAgent ?? "").trim();
  if (!ua) return "Unknown device";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\//i.test(ua) || /CriOS\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  else if (/curl\//i.test(ua)) return "curl CLI";
  else if (/PostmanRuntime/i.test(ua)) return "Postman";
  else if (/node|undici|axios|got/i.test(ua)) return "Node.js Client";

  let os = "Unknown OS";
  if (/iPhone/i.test(ua)) os = "iPhone (iOS)";
  else if (/iPad/i.test(ua)) os = "iPad (iPadOS)";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} on ${os}`;
}
