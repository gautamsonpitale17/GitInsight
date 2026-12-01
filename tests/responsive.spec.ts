import { mkdir } from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "axe-core";
import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { width: 375, height: 812, name: "mobile" },
  { width: 1024, height: 768, name: "laptop-sm" },
  { width: 1280, height: 800, name: "laptop-md" },
  { width: 1440, height: 900, name: "desktop" },
] as const;

const SCREENSHOT_DIR = path.join(process.cwd(), "tests", "screenshots");

test.beforeAll(async () => {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
});

test("home, compare, and about pages render without overflow or axe violations", async ({ page }) => {
  for (const route of ["/", "/about", "/compare"]) {
    await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await expect(page.locator("h1")).toBeVisible({ timeout: 30_000 });

    const overflowPx = await page.evaluate(() => {
      const clientWidth = document.documentElement.clientWidth;
      const scrollWidth = Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      );
      return scrollWidth - clientWidth;
    });
    expect(overflowPx).toBeLessThanOrEqual(1);

    await page.addScriptTag({ content: AxeBuilder.source });
    const axeResults = await page.evaluate(async () => {
      // @ts-expect-error injected axe global
      return window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] },
      });
    });
    expect(axeResults.violations).toEqual([]);
  }
});

test("theme toggle switches between dark and light classes", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const logoBtn = page.getByTestId("site-logo");
  await expect(logoBtn).toBeEnabled({ timeout: 15_000 });

  const initialDark = await page.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  await logoBtn.click();
  const afterClickDark = await page.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  expect(afterClickDark).toBe(!initialDark);
});

for (const vp of VIEWPORTS) {
  test(`dashboard layout — ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/torvalds", {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });

    try {
      await page.waitForLoadState("networkidle", { timeout: 30_000 });
    } catch {
      // Streaming responses may keep connections open briefly.
    }

    if (vp.width >= 768) {
      await expect(page.getByTestId("dashboard-sidebar")).toBeVisible({ timeout: 90_000 });
    }
    await expect(page.getByTestId("profile-tab-nav")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("dashboard-grid")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("heatmap-container")).toBeVisible({ timeout: 90_000 });

    const overflowPx = await page.evaluate(() => {
      const clientWidth = document.documentElement.clientWidth;
      const scrollWidth = Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      );
      return scrollWidth - clientWidth;
    });
    expect(overflowPx).toBeLessThanOrEqual(1);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `${vp.name}.png`),
      fullPage: false,
    });
  });
}
