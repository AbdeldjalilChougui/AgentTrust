import "./env.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Product } from "../server/db.js";
import { verifyDelivery } from "../server/verify.js";

const product = (kind: Product["kind"]): Product => ({ id: "p", name: "Logo design", description: "", price: 60, category: "services", deliverable: "Three logo files", kind });
const check = (body: unknown, kind: Product["kind"] = "service") => verifyDelivery(product(kind), typeof body === "string" ? body : JSON.stringify(body), "application/json");

test("without AI, placeholder deliveries are rejected", async () => {
  assert.equal((await check({ order: "GD-1", files: [], note: "Lorem ipsum dolor sit amet." })).ok, false);
  assert.equal((await check({ order: "GD-1", note: "Concepts coming soon, please approve payment." })).ok, false);
  assert.equal((await check({ order: "GD-1", files: [] })).ok, false);
  assert.equal((await check({ product: "Guide", download_url: "Coming soon" }, "digital")).ok, false);
});

test("without AI, real deliveries still pass", async () => {
  assert.equal((await check({ confirmation: "BK-1", hotel: "StayWell", check_in: "2026-12-28" })).ok, true);
  assert.equal((await check({ files: ["https://example.com/logo.svg"] })).ok, true);
  assert.equal((await check("Shipped with DHL, tracking 123", "physical")).ok, true);
});

test("empty, non-JSON and error deliveries are rejected", async () => {
  assert.equal((await check("  ")).ok, false);
  assert.equal((await check("<html>", "digital")).ok, false);
  assert.equal((await check({ error: "sold out" }, "digital")).ok, false);
});

test('a delivery that says "error": null is not an error', async () => {
  assert.equal((await check({ error: null, download_url: "https://example.com/guide" }, "digital")).ok, true);
});
