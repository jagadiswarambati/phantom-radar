import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildStoresOverviewCsv, escapeCsvCell } from "../../lib/csv";
import {
  AnalyticsOverviewResponseSchema,
  ChainAnalyticsResponseSchema,
  SnapshotDataSource,
  SnapshotSchema,
  StoreAnalyticsResponseSchema,
} from "../../lib/data";
import { formatReasonDisplay } from "../../lib/reasonDisplay";
import {
  buildThemeCookieString,
  dataThemeAttributeValue,
  normalizeThemePreference,
  parseThemeFromCookieString,
} from "../../lib/theme";

function loadSampleSnapshot(): unknown {
  const fixturePath = path.resolve(
    __dirname,
    "../fixtures/snapshot.sample.json",
  );
  return JSON.parse(readFileSync(fixturePath, "utf-8"));
}

describe("F1 analytics schemas, CSV escaping, theme helpers, and reason formatting", () => {
  it("parses snapshot.sample.json analytics payloads and serves them through SnapshotDataSource", async () => {
    const raw = loadSampleSnapshot();
    const parsed = SnapshotSchema.parse(raw);
    expect(parsed.analytics).toBeDefined();
    expect(
      AnalyticsOverviewResponseSchema.safeParse(parsed.analytics!.overview)
        .success,
    ).toBe(true);
    const firstChain = Object.values(parsed.analytics!.chain)[0];
    expect(ChainAnalyticsResponseSchema.safeParse(firstChain).success).toBe(
      true,
    );

    const ds = new SnapshotDataSource({ data: raw });
    const overview = await ds.getAnalyticsOverview();
    expect(overview.stores.length).toBe(parsed.stores.length);

    const firstStoreId = overview.stores[0]!.store_id;
    const storeDetail = await ds.getAnalyticsStore(firstStoreId);
    expect(StoreAnalyticsResponseSchema.safeParse(storeDetail).success).toBe(
      true,
    );
    expect(storeDetail.store_id).toBe(firstStoreId);

    const chain = await ds.getAnalyticsChain();
    expect(chain.by_format.length).toBeGreaterThan(0);
  });

  it("neutralizes spreadsheet formula prefixes in CSV cells and overview exports", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+1+2")).toBe("'+1+2");
    expect(escapeCsvCell("-42")).toBe("'-42");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("\tleading_tab")).toBe("'\tleading_tab");
    expect(escapeCsvCell('Store, "North"')).toBe('"Store, ""North"""');

    const csv = buildStoresOverviewCsv([
      {
        store_id: "=EVIL",
        name: "+Store, Two",
        store_format: "Hyper",
        region: "South",
        city: "Chennai",
        state: "TN",
        label_split: "dev_labelled",
        units_sold_total: 1200,
        flagged_total: 20,
        phantom: 15,
        misplaced: 3,
        delisted: 2,
        blank: 0,
        mean_confidence: 0.8812,
        flags_per_1000_units: 16.667,
        dev_hit_rate: 0.75,
      },
    ]);
    expect(csv).toContain("'=EVIL");
    expect(csv).toContain('"\'+Store, Two"');
    expect(csv).toContain("0.7500");
  });

  it("parses and normalizes theme cookies safely", () => {
    expect(normalizeThemePreference("DARK")).toBe("dark");
    expect(normalizeThemePreference("light")).toBe("light");
    expect(normalizeThemePreference("invalid")).toBe("system");
    expect(parseThemeFromCookieString("foo=bar; theme=dark; other=123")).toBe(
      "dark",
    );
    expect(parseThemeFromCookieString("")).toBe("system");
    expect(dataThemeAttributeValue("dark")).toBe("dark");
    expect(dataThemeAttributeValue("system")).toBeUndefined();
    expect(buildThemeCookieString("dark")).toBe(
      "theme=dark; SameSite=Lax; path=/; max-age=31536000",
    );
  });

  it("separates trailing score segment only for display", () => {
    expect(
      formatReasonDisplay(
        "No sales 9d despite 3.2/d expected; 7 units on hand; 91.4% score",
      ),
    ).toEqual({
      mainText: "No sales 9d despite 3.2/d expected; 7 units on hand",
      evidenceStrength: "evidence strength 91.4%",
    });
    expect(
      formatReasonDisplay(
        "0 sales for 39d with 1 frozen on hand (~0.5/d, ~24.7 lost; 100% score)",
      ),
    ).toEqual({
      mainText: "0 sales for 39d with 1 frozen on hand (~0.5/d, ~24.7 lost)",
      evidenceStrength: "evidence strength 100%",
    });
    expect(formatReasonDisplay("No sales 5d; usual 2.1/d")).toEqual({
      mainText: "No sales 5d; usual 2.1/d",
      evidenceStrength: null,
    });
  });
});
