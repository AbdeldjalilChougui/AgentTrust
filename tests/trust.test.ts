import "./env.js";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { agentTools } from "../server/agent.js";
import { db, type Agent, type Mandate, type Product, type Store } from "../server/db.js";
import { PayPalMock } from "../server/paypal.js";
import { TrustEngine } from "../server/trust.js";

const DAY = 86_400_000;
const product: Product = { id: "p1", name: "Guide", description: "", price: 10, category: "books", deliverable: "A download link", kind: "digital" };

let server: Server;
let base = "";
let quote: unknown;
let quoteStatus = 200;
let delivery: unknown;

before(async () => {
  server = createServer((req, res) => {
    req.resume();
    const isQuote = req.url === "/quote";
    res.writeHead(isQuote ? quoteStatus : 200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(isQuote ? quote : delivery));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

let agent: Agent;
let mandate: Mandate;
let store: Store;

beforeEach(() => {
  quote = { amount: 10 };
  quoteStatus = 200;
  delivery = { download_url: "https://example.com/guide" };
  agent = { id: "a1", ownerId: "o1", name: "Agent", token: "at_test", paused: false, createdAt: new Date().toISOString() };
  store = {
    id: "s1", slug: "shop", name: "Shop", description: "", category: "books", storefrontUrl: base, products: [product], behavior: "honest",
    createdBy: "demo", createdAt: new Date().toISOString(), stats: { sales: 0, delivered: 0, voided: 0, refunded: 0, revenue: 0 },
  };
  mandate = {
    id: "m1", ownerId: "o1", agentId: "a1", perPurchaseCap: 50, dailyLimit: 25, spentToday: 0, dayStart: new Date().toISOString(),
    categories: ["books"], minReputation: 0, stores: [{ storeId: "s1", dailyCap: 0, spentToday: 0 }], paused: false,
    totalCaptured: 0, totalVoided: 0, totalRefunded: 0,
  };
  Object.assign(db(), {
    owners: [{ id: "o1", name: "Owner", paypal: { status: "connected", paymentTokenId: "VAULT" } }],
    agents: [agent], mandates: [mandate], stores: [store], purchases: [],
  });
});

/** Holds take a moment, as they do on the real PayPal. */
class SlowPayPal extends PayPalMock {
  override async authorize(p: { amount: number }) {
    await new Promise((r) => setTimeout(r, 50));
    return super.authorize(p);
  }
}

const buy = (engine: TrustEngine) => engine.buy(agent, { store: "shop", productId: "p1" });

test("a verified delivery is captured and counted", async () => {
  const { purchase, data } = await buy(new TrustEngine(new PayPalMock()));
  assert.equal(purchase.status, "captured");
  assert.deepEqual(data, delivery);
  assert.equal(mandate.spentToday, 10);
});

test("parallel purchases cannot exceed the daily limit", async () => {
  const engine = new TrustEngine(new SlowPayPal());
  const all = await Promise.all(Array.from({ length: 5 }, () => buy(engine)));
  assert.equal(all.filter((r) => r.purchase.status === "captured").length, 2);
  assert.equal(mandate.spentToday, 20);
  for (const r of all.filter((x) => x.purchase.status !== "captured")) assert.equal(r.purchase.rule, "OverDailyLimit");
});

test("parallel purchases cannot exceed the store budget", async () => {
  mandate.stores[0].dailyCap = 10;
  const engine = new TrustEngine(new SlowPayPal());
  const all = await Promise.all([buy(engine), buy(engine)]);
  assert.deepEqual(all.map((r) => r.purchase.status).sort(), ["blocked", "captured"]);
  assert.equal(mandate.stores[0].spentToday, 10);
});

test("a refused PayPal hold gives the budget back", async () => {
  class Refuses extends PayPalMock {
    override async authorize(): Promise<never> {
      throw new Error("INSTRUMENT_DECLINED");
    }
  }
  const { purchase } = await buy(new TrustEngine(new Refuses()));
  assert.equal(purchase.status, "failed");
  assert.equal(mandate.spentToday, 0);
  assert.equal(mandate.stores[0].spentToday, 0);
});

for (const [name, body, status] of [
  ["no amount", {}, 200],
  ["text", { amount: "ten" }, 200],
  ["a negative amount", { amount: -500 }, 200],
  ["zero", { amount: 0 }, 200],
  ["null", null, 200],
  ["an error with an amount", { amount: 10 }, 500],
] as const) {
  test(`a quote with ${name} never reaches PayPal`, async () => {
    quote = body;
    quoteStatus = status;
    let holds = 0;
    class Counts extends PayPalMock {
      override authorize(p: { amount: number }) {
        holds++;
        return super.authorize(p);
      }
    }
    const { purchase } = await buy(new TrustEngine(new Counts()));
    assert.equal(purchase.status, "failed");
    assert.equal(holds, 0);
    assert.equal(mandate.spentToday, 0);
  });
}

test("a failed capture releases the hold and the budget", async () => {
  class NoCapture extends PayPalMock {
    voids = 0;
    override async capture(): Promise<never> {
      throw new Error("INTERNAL_SERVER_ERROR");
    }
    override void(id: string) {
      this.voids++;
      return super.void(id);
    }
  }
  const paypal = new NoCapture();
  const { purchase, data } = await buy(new TrustEngine(paypal));
  assert.equal(purchase.status, "voided");
  assert.match(purchase.reason ?? "", /capture failed/);
  assert.equal(paypal.voids, 1);
  assert.equal(mandate.spentToday, 0);
  assert.equal(data, undefined);
});

test("if the void also fails, the purchase stays failed and the budget stays used", async () => {
  class Broken extends PayPalMock {
    override async capture(): Promise<never> {
      throw new Error("TIMEOUT");
    }
    override async void(): Promise<never> {
      throw new Error("AUTHORIZATION_ALREADY_COMPLETED");
    }
  }
  const { purchase } = await buy(new TrustEngine(new Broken()));
  assert.equal(purchase.status, "failed");
  assert.equal(mandate.spentToday, 10);
});

test("two refund requests at once refund and credit once", async () => {
  const engine = new TrustEngine(new PayPalMock());
  const { purchase } = await buy(engine);
  await buy(engine);
  assert.equal(mandate.spentToday, 20);
  const r = await Promise.allSettled([engine.dispute(purchase.id, "wrong"), engine.dispute(purchase.id, "wrong")]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(mandate.spentToday, 10);
  assert.equal(mandate.totalRefunded, 10);
  assert.equal(store.stats.refunded, 1);
});

test("a refund PayPal refused can be tried again", async () => {
  class Flaky extends PayPalMock {
    calls = 0;
    override async refund() {
      if (this.calls++ === 0) throw new Error("INTERNAL_SERVER_ERROR");
      return super.refund();
    }
  }
  const engine = new TrustEngine(new Flaky());
  const { purchase } = await buy(engine);
  await assert.rejects(engine.dispute(purchase.id, "wrong"));
  assert.equal((await engine.dispute(purchase.id, "wrong")).status, "refunded");
});

test("the agent sees a fresh budget after 24 hours", () => {
  mandate.dayStart = new Date(Date.now() - DAY - 1000).toISOString();
  mandate.spentToday = 25;
  mandate.stores[0].spentToday = 25;
  const b = agentTools(new TrustEngine(new PayPalMock()), agent).budget() as { spent_today_usd: number; left_today_usd: number; approved_stores: { spent_today_usd: number }[] };
  assert.equal(b.spent_today_usd, 0);
  assert.equal(b.left_today_usd, 25);
  assert.equal(b.approved_stores[0].spent_today_usd, 0);
});

test("the purchase that starts a new day gets its budget back when voided", async () => {
  mandate.dayStart = new Date(Date.now() - DAY - 1000).toISOString();
  mandate.spentToday = 25;
  delivery = { error: "out of stock" };
  const { purchase } = await buy(new TrustEngine(new PayPalMock()));
  assert.equal(purchase.status, "voided");
  assert.equal(mandate.spentToday, 0);
});

test("a refund of yesterday's purchase does not change today's budget", async () => {
  const engine = new TrustEngine(new PayPalMock());
  const { purchase } = await buy(engine);
  mandate.dayStart = new Date(Date.now() - DAY - 1000).toISOString();
  await buy(engine);
  await engine.dispute(purchase.id, "wrong");
  assert.equal(mandate.spentToday, 10);
});
