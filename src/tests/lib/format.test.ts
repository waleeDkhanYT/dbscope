import { describe, expect, it } from "vitest";
import { formatBytes, formatCount, formatDurationMs } from "@/lib/format";

describe("format utilities", () => {
  it("formats counts with grouping", () => {
    expect(formatCount(1234567)).toBe("1,234,567");
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.00 KB");
    expect(formatBytes(15 * 1024 * 1024)).toBe("15.0 MB");
  });

  it("formats durations in ms or seconds", () => {
    expect(formatDurationMs(420)).toBe("420 ms");
    expect(formatDurationMs(2500)).toBe("2.50 s");
  });
});
