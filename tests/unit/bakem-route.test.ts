import { describe, it, expect } from "vitest";
import { parseDue, windowLabel, coordsFromText, planRoute } from "@/lib/bakem-route";

const tz = "Asia/Riyadh";
describe("bake^m deliveries", () => {
  it("reads the delivery time the customer picked", () => {
    const ordered = new Date("2026-12-16T09:00:00Z"); // 12:00 in Riyadh
    expect(parseDue("Today, 8 pm", ordered, tz)?.toISOString()).toBe("2026-12-16T17:00:00.000Z");
    expect(parseDue("Tomorrow, 11 am", ordered, tz)?.toISOString()).toBe("2026-12-17T08:00:00.000Z");
    expect(parseDue("Thu 18 Dec, 8 pm", ordered, tz)?.toISOString()).toBe("2026-12-18T17:00:00.000Z");
    expect(parseDue("Fri 2 Jan, 9 am", ordered, tz)?.toISOString()).toBe("2027-01-02T06:00:00.000Z");
    expect(parseDue("whenever", ordered, tz)).toBeNull();
    expect(parseDue("Today, 8–8:30 pm", ordered, tz)?.toISOString()).toBe("2026-12-16T17:00:00.000Z");
    expect(parseDue("Today, between 8 and 8:30 pm", ordered, tz)?.toISOString()).toBe("2026-12-16T17:00:00.000Z");
    expect(parseDue("Tomorrow, 11–11:30 am", ordered, tz)?.toISOString()).toBe("2026-12-17T08:00:00.000Z");
    expect(windowLabel(new Date("2026-12-16T17:00:00Z"), tz)).toBe("8:00–8:30 pm");
    expect(windowLabel(new Date("2026-12-16T08:45:00Z"), tz)).toBe("11:45 am–12:15 pm");
  });
  it("finds coordinates in map links", () => {
    expect(coordsFromText("https://maps.google.com/?q=24.812345,46.71")).toEqual([24.812345, 46.71]);
    expect(coordsFromText("https://www.google.com/maps/place/X/@24.81,46.72,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d24.8123!4d46.7234")).toEqual([24.8123, 46.7234]);
    expect(coordsFromText("https://www.google.com/maps/search/24.8,+46.7?entry=tts")).toEqual([24.8, 46.7]);
    expect(coordsFromText("24.8, 46.7")).toEqual([24.8, 46.7]);
    expect(coordsFromText("https://maps.app.goo.gl/abc")).toBeNull();
  });
  it("orders stops: shortest path, but delivery windows come first", () => {
    const kitchen: [number, number] = [24.80, 46.70];
    const near: [number, number] = [24.805, 46.70], mid: [number, number] = [24.83, 46.70], far: [number, number] = [24.87, 46.70];
    const now = new Date("2026-12-16T14:00:00Z"); // 5 pm
    // no times: nearest to farthest
    expect(planRoute(kitchen, now, [{ id: "far", at: far, dueAt: null }, { id: "near", at: near, dueAt: null }, { id: "mid", at: mid, dueAt: null }])).toEqual(["near", "mid", "far"]);
    // far at 6 pm, near at 7 pm: far first
    const six = new Date("2026-12-16T15:00:00Z"), seven = new Date("2026-12-16T16:00:00Z");
    expect(planRoute(kitchen, now, [{ id: "near", at: near, dueAt: seven }, { id: "far", at: far, dueAt: six }])).toEqual(["far", "near"]);
    // four in the same 8–8:30 window: shortest path
    const eight = new Date("2026-12-16T17:00:00Z");
    expect(planRoute(kitchen, now, [{ id: "c", at: far, dueAt: eight }, { id: "a", at: near, dueAt: eight }, { id: "b", at: mid, dueAt: eight }, { id: "x", at: null, dueAt: eight }])).toEqual(["a", "b", "c", "x"]);
  });
});

import { sitePrices } from "@/lib/bakem-site-prices";
describe("prices from the website", () => {
  it("reads the site's menu and honeycomb table", () => {
    const js = `x;const HC={classic:[18,22,34,64],cheese:[21,27,44,83],nutella:[29,36,62,119]}, SI={};
    const P=[{"id": "honeycomb", "name": "Honeycomb bread", "groups": []},{"id": "garlic", "name": "Garlic bread", "groups": [{"id": "cheese", "label": "Cheese", "options": [{"id": "plain", "label": "No cheese", "price": 35}, {"id": "cheese", "label": "With \\"cheese\\"", "price": 49}]}]}];y`;
    const r = sitePrices(js);
    expect(r.find((x) => x.variant === "Half & half · Round (20 pcs)")?.price).toBe(53);
    expect(r.find((x) => x.product === "Garlic bread" && x.variant === "With cheese")?.price).toBe(49);
    expect(r.length).toBe(26);
  });
});
