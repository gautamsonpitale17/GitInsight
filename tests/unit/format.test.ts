import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatActivityDateHeading,
  formatCount,
  formatStarCount,
  formatUserErrorMessage,
} from "@/lib/format";
import { getISOWeekLabel, getLast52ISOWeeks, toUTCDateKey } from "@/lib/date-utils";

describe("format & date-utils", () => {
  it("formats star counts compactly above 1,000", () => {
    assert.equal(formatCount(1234), "1,234");
    assert.equal(formatStarCount(999), "999");
    assert.equal(formatStarCount(1250), "1.3k");
    assert.equal(formatStarCount(14_900), "15k");
  });

  it("formats Today and Yesterday activity headings in UTC", () => {
    const ref = new Date("2026-06-10T10:00:00Z");
    assert.equal(formatActivityDateHeading("2026-06-10", ref), "Today");
    assert.equal(formatActivityDateHeading("2026-06-09", ref), "Yesterday");
  });

  it("formats friendly user error messages", () => {
    assert.match(formatUserErrorMessage("User not found"), /couldn't find/i);
    assert.match(formatUserErrorMessage("GitHub API timeout"), /taking longer/i);
  });

  it("generates UTC date keys and 52 ISO week buckets", () => {
    const date = new Date("2026-06-10T23:59:59Z");
    assert.equal(toUTCDateKey(date), "2026-06-10");
    assert.match(getISOWeekLabel(date), /^2026-W\d{2}$/);
    assert.equal(getLast52ISOWeeks(date).length, 52);
  });
});
