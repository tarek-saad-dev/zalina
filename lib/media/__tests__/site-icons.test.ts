import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const layout = readFileSync("app/[locale]/layout.tsx", "utf8");

describe("site icon metadata", () => {
  it.each([["icon", 32, 5000], ["apple", 180, 25000]] as const)(
    "serves a fingerprinted %s PNG at its declared size", (kind, size, limit) => {
      const match = layout.match(new RegExp(`${kind}:\\s*\\{\\s*url: "(/assets/zalina-${kind}-${size}\\.([a-f0-9]{12})\\.png)",\\s*sizes: "${size}x${size}",\\s*type: "image/png"`));
      expect(match).not.toBeNull();
      const bytes = readFileSync(`public${match![1]}`);
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(bytes.toString("ascii", 12, 16)).toBe("IHDR");
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
      expect(bytes.length).toBeLessThanOrEqual(limit);
      expect(createHash("sha256").update(bytes).digest("hex").slice(0, 12)).toBe(match![2]);
    },
  );
  it("does not reference the full logo or a redundant shortcut as an icon", () => {
    const icons = layout.slice(layout.indexOf("  icons: {"), layout.indexOf("  robots:"));
    expect(icons).not.toContain("zalina-logo-full.png");
    expect(icons).not.toContain("shortcut:");
  });
});
