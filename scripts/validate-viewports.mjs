import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const USER = process.env.AUDIT_USER ?? "torvalds";
const VIEWPORTS = [375, 768, 1024, 1280, 1440, 1920];
const PAGES = ["/", "/about", "/compare", `/${USER}`];
const SCREENSHOT_DIR = path.join(process.cwd(), "scripts", ".validation-screenshots");

const browser = await chromium.launch({ headless: true });
const failures = [];

await mkdir(SCREENSHOT_DIR, { recursive: true });

async function screenshot(page, name) {
  const file = path.join(SCREENSHOT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function loadDashboard(page) {
  await page.goto(`${BASE}/${USER}`, {
    waitUntil: "load",
    timeout: 60_000,
  });
  await page.waitForSelector('[data-testid="dashboard-grid"]', {
    timeout: 90_000,
  });
  await page.waitForTimeout(2000);
}

for (const width of VIEWPORTS) {
  for (const pagePath of PAGES) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: "light",
    });
    const label = `${width}px ${pagePath}`;

    try {
      if (pagePath.includes(USER)) {
        await loadDashboard(page);
      } else {
        await page.goto(`${BASE}${pagePath}`, {
          waitUntil: "load",
          timeout: 60_000,
        });
        await page.waitForTimeout(1000);
      }

      const result = await page.evaluate((vw) => {
        const doc = document.documentElement;
        const clientWidth = doc.clientWidth;
        const scrollWidth = Math.max(doc.scrollWidth, document.body.scrollWidth);
        const hasHorizontalScroll = scrollWidth - clientWidth > 1;

        const sidebar = document.querySelector('[data-testid="dashboard-sidebar"]');
        const sidebarVisible =
          vw < 768
            ? true
            : Boolean(
                sidebar &&
                  getComputedStyle(sidebar).display !== "none" &&
                  sidebar.getBoundingClientRect().width >= 200,
              );

        const tabNav = document.querySelector('[data-testid="profile-tab-nav"]');
        const tabNavVisible = Boolean(tabNav && tabNav.getBoundingClientRect().height > 0);

        const heatmap = document.querySelector(".heatmap-scroll-container");
        const heatmapOk = heatmap
          ? vw < 768 || heatmap.scrollWidth <= heatmap.clientWidth + 2
          : true;

        return {
          hasHorizontalScroll,
          scrollWidth,
          clientWidth,
          sidebarVisible,
          tabNavVisible,
          heatmapOk,
        };
      }, width);

      const checks = [];
      if (result.hasHorizontalScroll) {
        checks.push({
          id: "horizontal-scroll",
          component: "page",
          detail: `${result.scrollWidth} > ${result.clientWidth}`,
        });
      }
      if (pagePath.includes(USER)) {
        if (!result.sidebarVisible) {
          checks.push({ id: "sidebar-visible", component: "dashboard-sidebar" });
        }
        if (!result.tabNavVisible) {
          checks.push({ id: "tab-nav-visible", component: "ProfileTabNav" });
        }
        if (!result.heatmapOk) {
          checks.push({ id: "heatmap-overflow", component: "ContributionHeatmap" });
        }
      }

      if (checks.length > 0) {
        const shot = await screenshot(page, `${width}-${pagePath.replace(/\//g, "_")}-fail`);
        for (const c of checks) {
          failures.push({ viewport: width, page: pagePath, ...c, screenshot: shot });
        }
        console.log(`FAIL ${label}`, checks.map((c) => c.id).join(", "));
      } else {
        console.log(`OK   ${label}`);
      }
    } catch (error) {
      failures.push({
        viewport: width,
        page: pagePath,
        id: "error",
        component: "page",
        detail: error.message,
      });
      console.log(`ERR  ${label}: ${error.message}`);
    } finally {
      await page.close();
    }
  }
}

await browser.close();

const reportPath = path.join(process.cwd(), "scripts", "validation-report.json");
await writeFile(
  reportPath,
  JSON.stringify({ failures, passed: failures.length === 0, ranAt: new Date().toISOString() }, null, 2),
);

if (failures.length > 0) {
  console.error(`\n${failures.length} failure(s). Report: ${reportPath}`);
  process.exit(1);
}

console.log(`\nAll ${VIEWPORTS.length} viewport checks passed. Report: ${reportPath}`);
