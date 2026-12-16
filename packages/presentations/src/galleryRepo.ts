/**
 * present/galleryRepo.ts
 *
 * "helios-commerce": a realistic, mid-sized sample repository (Express API, services, Postgres repositories, a queue
 * worker, MCP tools, a React storefront, Vitest tests, ADRs and a glossary) used where OpenDevv needs a repository
 * that exercises every part of the code graph: the Code widgets gallery, the glossy Ask Code demo and parser tests.
 * The bundled demo project (extras/files sampleProject) stays small on purpose; this one is rich on purpose: it has
 * HTTP routes with named handlers (route map, request paths, attack surface), call chains four deep (execution
 * flows), tests that import their subjects (test map), NOTE / WHY / HACK / FIXME / PERF / SAFETY comments and ADR
 * references (rationale, decisions), JSDoc on most symbols (glossary, definitions), a README that mentions a
 * function that no longer exists (stale docs), user input reaching SQL (taint), MCP tool registrations (tool map),
 * and a client that reads a field the API never sends (response shape check).
 *
 * The sample code avoids backticks and template placeholders so each file can sit in a template literal as-is.
 */
import type { ChangeInput } from '../../graph/src/api';

export const GALLERY_REPO_NAME = 'helios-commerce';

const F: [string, string][] = [
  ['package.json', `{
  "name": "helios-commerce",
  "version": "2.4.0",
  "private": true,
  "scripts": { "dev": "tsx src/server.ts", "test": "vitest run" },
  "dependencies": { "express": "^5.1.0", "pg": "^8.13.0", "zod": "^3.24.0", "stripe": "^17.4.0", "jsonwebtoken": "^9.0.2", "bullmq": "^5.34.0", "@modelcontextprotocol/sdk": "^1.12.0", "react": "^19.1.0", "react-dom": "^19.1.0" },
  "devDependencies": { "vitest": "^3.2.0", "supertest": "^7.1.0", "@testing-library/react": "^16.1.0", "typescript": "^5.8.0" }
}
`],
  ['README.md', `# Helios Commerce

Orders, payments and inventory for the Helios storefront.

## Architecture
Requests enter through src/server.ts, which mounts the routers in src/api. Each router validates input with zod and calls a service: \`createOrder\` in src/services/orders.ts, \`PaymentService\` in src/services/payments.ts.

## Checkout
\`CheckoutPage\` collects the cart with \`useCart\`, posts it to /api/orders and charges the card through \`PaymentService.charge\`. Receipts go out through \`sendReceipt\`.

## Legacy clients
\`legacyCheckout\` in src/services/checkout.ts serves the old mobile app.

## Decisions
See docs/adr/0003-idempotent-payments.md (ADR-0003) and docs/adr/0005-outbox-emails.md (ADR-0005).
`],
  ['docs/adr/0003-idempotent-payments.md', `# ADR-0003: Idempotent payment requests

Status: accepted (March 2026)

Every charge carries an idempotency key derived from the order id, so a retried request never charges twice. \`PaymentService.charge\` owns the key and \`retryFailedCharges\` must reuse it.
`],
  ['docs/adr/0005-outbox-emails.md', `# ADR-0005: Outbox for emails

Status: accepted (June 2026)

Emails are written to an outbox table inside the order transaction and sent by the worker. \`sendReceipt\` only enqueues; \`processOutbox\` sends.
`],
  ['docs/glossary.md', `# Glossary

## Order
A cart that was priced and accepted. Created by \`createOrder\`.

## Reservation
Stock held for an order for 15 minutes by \`reserveStock\`.

## Charge
A card payment made by \`PaymentService.charge\` with an idempotency key.
`],
  ['src/server.ts', `import express from 'express';
import { ordersRouter } from './api/orders';
import { paymentsRouter } from './api/payments';
import { catalogRouter } from './api/catalog';
import { authRouter } from './api/auth';
import { rateLimit } from './middleware/rateLimit';
import { logger } from './lib/log';

/** Builds the HTTP app: JSON bodies, rate limiting and the four routers. */
export function createApp() {
  const app = express();
  app.use(express.json());
  app.use(rateLimit({ perMinute: 120 }));
  app.use('/api', authRouter);
  app.use('/api', ordersRouter);
  app.use('/api', paymentsRouter);
  app.use('/api', catalogRouter);
  return app;
}

/** Starts the server on PORT (default 8080). */
export function main() {
  const port = Number(process.env.PORT || 8080);
  createApp().listen(port, () => logger.info('listening on ' + port));
}

main();
`],
  ['src/api/orders.ts', `import { Router } from 'express';
import { z } from 'zod';
import { requireUser } from '../middleware/auth';
import { createOrder, cancelOrder, getOrder } from '../services/orders';

export const ordersRouter = Router();
const router = ordersRouter;

const OrderBody = z.object({ items: z.array(z.object({ sku: z.string(), qty: z.number().int().positive() })), coupon: z.string().optional() });

/** GET /orders/:id: one order of the signed-in user. */
export async function getOrderHandler(req, res) {
  const order = await getOrder(req.params.id, req.user.id);
  if (!order) return res.status(404).json({ error: 'not found' });
  res.json({ id: order.id, status: order.status, total: order.total, items: order.items });
}

/** POST /orders: prices the cart, reserves stock and creates the order. */
export async function createOrderHandler(req, res) {
  const body = OrderBody.parse(req.body);
  const order = await createOrder(req.user.id, body.items, body.coupon);
  res.status(201).json({ id: order.id, total: order.total, status: order.status });
}

/** POST /orders/:id/cancel: cancels an unpaid order and releases its stock. */
export async function cancelOrderHandler(req, res) {
  await cancelOrder(req.params.id, req.user.id);
  res.json({ ok: true });
}

router.get('/orders/:id', requireUser, getOrderHandler);
router.post('/orders', requireUser, createOrderHandler);
router.post('/orders/:id/cancel', requireUser, cancelOrderHandler);
`],
  ['src/api/payments.ts', `import { Router } from 'express';
import { requireUser } from '../middleware/auth';
import { PaymentService } from '../services/payments';
import { logger } from '../lib/log';

export const paymentsRouter = Router();
const router = paymentsRouter;
const payments = new PaymentService();

/** POST /payments/charge: charges the card for an order. */
export async function chargeHandler(req, res) {
  const receipt = await payments.charge(req.body.orderId, req.body.token);
  res.json({ receiptId: receipt.id, amount: receipt.amount });
}

/** POST /webhooks/stripe: payment provider callbacks, signature checked. */
export async function stripeWebhook(req, res) {
  // SAFETY: the raw body is required for the signature check; do not parse it before this point
  const event = payments.verifyWebhook(req.body, req.headers['stripe-signature']);
  await payments.handleWebhook(event);
  logger.info('webhook ' + event.type);
  res.json({ received: true });
}

router.post('/payments/charge', requireUser, chargeHandler);
router.post('/webhooks/stripe', stripeWebhook);
`],
  ['src/api/catalog.ts', `import { Router } from 'express';
import { searchProducts, listProducts } from '../db/products.repo';

export const catalogRouter = Router();
const router = catalogRouter;

/** GET /products: one page of the catalogue. */
export async function listHandler(req, res) {
  res.json({ products: await listProducts(Number(req.query.page || 1)) });
}

/** GET /products/search?q=: product search by name. */
export async function searchHandler(req, res) {
  const q = req.query.q;
  // TODO: validate q with zod like the order routes do
  res.json({ results: await searchProducts(q) });
}

router.get('/products', listHandler);
router.get('/products/search', searchHandler);
`],
  ['src/api/auth.ts', `import { Router } from 'express';
import { login } from '../services/auth';

export const authRouter = Router();
const router = authRouter;

/** POST /login: exchanges an email and password for a session token. */
export async function loginHandler(req, res) {
  const token = await login(req.body.email, req.body.password);
  if (!token) return res.status(401).json({ error: 'invalid credentials' });
  res.json({ token });
}

router.post('/login', loginHandler);
`],
  ['src/middleware/auth.ts', `import jwt from 'jsonwebtoken';

/** Rejects requests without a valid session token and sets req.user. */
export function requireUser(req, res, next) {
  const user = verifyToken(req.headers.authorization);
  if (!user) return res.status(401).json({ error: 'sign in first' });
  req.user = user;
  next();
}

/** Reads a "Bearer" header and returns the user id, or null. */
export function verifyToken(header?: string) {
  if (!header || !header.startsWith('Bearer ')) return null;
  try {
    const claims = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    return { id: claims.sub };
  } catch {
    return null;
  }
}
`],
  ['src/middleware/rateLimit.ts', `/** A fixed-window rate limiter keyed by client address. */
export function rateLimit(opts: { perMinute: number }) {
  const hits = new Map();
  return function limit(req, res, next) {
    const key = req.ip + ':' + Math.floor(Date.now() / 60000);
    const n = (hits.get(key) || 0) + 1;
    hits.set(key, n);
    // PERF: the map is never pruned; fine for one instance, move it to Redis before scaling out
    if (n > opts.perMinute) return res.status(429).json({ error: 'slow down' });
    next();
  };
}
`],
  ['src/services/auth.ts', `import jwt from 'jsonwebtoken';
import { findUserByEmail } from '../db/users.repo';
import { verifyPassword } from '../lib/crypto';

/** Checks the password and signs a 12-hour session token. */
export async function login(email: string, password: string) {
  const user = await findUserByEmail(email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) return null;
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '12h' });
}
`],
  ['src/services/orders.ts', `import { transaction } from '../db/client';
import { insertOrder, findOrder, updateStatus } from '../db/orders.repo';
import { reserveStock, releaseStock } from './inventory';
import { totalFor } from './pricing';
import { sendReceipt } from './notify';
import { logger } from '../lib/log';

/**
 * Prices a cart, reserves stock and stores the order in one transaction.
 * An order is a cart that was priced and accepted.
 */
export async function createOrder(userId: string, items, coupon?: string) {
  return transaction(async (tx) => {
    const priced = priceOrder(items, coupon);
    await reserveStock(tx, items);
    const order = await insertOrder(tx, { userId, items, total: priced.total, status: 'pending' });
    await sendReceipt(tx, order);
    logger.info('order ' + order.id + ' created');
    return order;
  });
}

/** Line totals, discount and tax for a cart. */
export function priceOrder(items, coupon?: string) {
  return totalFor(items, coupon);
}

/** One order, only when it belongs to the user. */
export async function getOrder(id: string, userId: string) {
  const order = await findOrder(id);
  return order && order.userId === userId ? order : null;
}

/** Cancels an unpaid order and releases its reservation. */
export async function cancelOrder(id: string, userId: string) {
  const order = await getOrder(id, userId);
  if (!order || order.status !== 'pending') throw new Error('cannot cancel');
  return transaction(async (tx) => {
    await releaseStock(tx, order.items);
    await updateStatus(tx, id, 'cancelled');
  });
}
`],
  ['src/services/payments.ts', `import Stripe from 'stripe';
import { findOrder, updateStatus } from '../db/orders.repo';
import { transaction } from '../db/client';
import { sendReceipt } from './notify';
import { toCents } from '../lib/money';
import { logger } from '../lib/log';

/** Card payments through Stripe, with idempotent charges (ADR-0003). */
export class PaymentService {
  private stripe = new Stripe(process.env.STRIPE_KEY);

  /** Charges an order once; a retry with the same order id never charges twice. */
  async charge(orderId: string, token: string) {
    const order = await findOrder(orderId);
    // WHY: the idempotency key is the order id, so a client retry or a worker retry cannot double charge (ADR-0003)
    const intent = await this.stripe.paymentIntents.create({ amount: toCents(order.total), currency: 'eur', payment_method: token, confirm: true }, { idempotencyKey: 'order-' + orderId });
    await transaction((tx) => updateStatus(tx, orderId, 'paid'));
    return { id: intent.id, amount: order.total };
  }

  /** Refunds a paid order in full. */
  async refund(orderId: string) {
    const order = await findOrder(orderId);
    // FIXME: partial refunds are not supported yet
    await this.stripe.refunds.create({ payment_intent: order.paymentIntent });
    await transaction((tx) => updateStatus(tx, orderId, 'refunded'));
  }

  /** Verifies the webhook signature and returns the event. */
  verifyWebhook(raw, signature: string) {
    return this.stripe.webhooks.constructEvent(raw, signature, process.env.STRIPE_WEBHOOK_SECRET);
  }

  /** Marks orders paid or failed from provider events. */
  async handleWebhook(event) {
    if (event.type === 'payment_intent.succeeded') await this.markPaid(event.data.object.metadata.orderId);
    if (event.type === 'payment_intent.payment_failed') logger.warn('payment failed ' + event.id);
  }

  /** Sets the order to paid and sends the receipt. */
  async markPaid(orderId: string) {
    await transaction(async (tx) => {
      await updateStatus(tx, orderId, 'paid');
      await sendReceipt(tx, await findOrder(orderId));
    });
  }
}
`],
  ['src/services/inventory.ts', `import { query } from '../db/client';

/** Holds stock for an order for 15 minutes (a reservation). */
export async function reserveStock(tx, items) {
  for (const it of items) {
    // NOTE: one statement per line keeps row locks short; batching caused deadlocks in March
    await tx.query('update stock set reserved = reserved + $1 where sku = $2 and on_hand - reserved >= $1', [it.qty, it.sku]);
  }
}

/** Releases the stock held for an order. */
export async function releaseStock(tx, items) {
  for (const it of items) await tx.query('update stock set reserved = reserved - $1 where sku = $2', [it.qty, it.sku]);
}

/** Units on hand that are not reserved. */
export async function available(sku: string) {
  const rows = await query('select on_hand - reserved as n from stock where sku = $1', [sku]);
  return rows[0] ? rows[0].n : 0;
}
`],
  ['src/services/pricing.ts', `import { toCents, fromCents } from '../lib/money';

const VAT = 0.21;

/** Applies a coupon to a subtotal (percent or fixed amount). */
export function applyDiscount(subtotal: number, coupon?: string) {
  if (!coupon) return subtotal;
  // HACK: coupons are hard-coded until the promotions service ships
  if (coupon === 'WELCOME10') return subtotal * 0.9;
  if (coupon === 'FIVEOFF') return Math.max(0, subtotal - 5);
  return subtotal;
}

/** VAT on an amount, rounded to the cent. */
export function computeTax(amount: number) {
  return fromCents(Math.round(toCents(amount) * VAT));
}

/** Subtotal, discount, tax and total for a cart. */
export function totalFor(items, coupon?: string) {
  const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0);
  const discounted = applyDiscount(subtotal, coupon);
  const tax = computeTax(discounted);
  return { subtotal, discounted, tax, total: discounted + tax };
}
`],
  ['src/services/notify.ts', `import { logger } from '../lib/log';
import { formatMoney } from '../lib/money';

/** Enqueues the receipt email in the outbox (ADR-0005); the worker sends it. */
export async function sendReceipt(tx, order) {
  await tx.query('insert into outbox (kind, payload) values ($1, $2)', ['receipt', JSON.stringify({ to: order.userId, total: formatMoney(order.total) })]);
}

/** Sends one email through the provider. */
export async function sendEmail(to: string, subject: string, body: string) {
  logger.info('email to ' + to + ': ' + subject);
  return { to, subject, size: body.length };
}
`],
  ['src/db/client.ts', `import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

/** Runs one statement and returns its rows. */
export async function query(sql: string, params: unknown[] = []) {
  const r = await pool.query(sql, params);
  return r.rows;
}

/** Runs fn between BEGIN and COMMIT, rolling back on error. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
`],
  ['src/db/orders.repo.ts', `import { query } from './client';

/** Inserts an order and returns it with its id. */
export async function insertOrder(tx, o) {
  const r = await tx.query('insert into orders (user_id, items, total, status) values ($1, $2, $3, $4) returning *', [o.userId, JSON.stringify(o.items), o.total, o.status]);
  return r.rows[0];
}

/** One order by id. */
export async function findOrder(id: string) {
  const rows = await query('select * from orders where id = $1', [id]);
  return rows[0] || null;
}

/** Moves an order to a new status. */
export async function updateStatus(tx, id: string, status: string) {
  await tx.query('update orders set status = $1, updated_at = now() where id = $2', [status, id]);
}

/** The latest orders of a user. */
export async function ordersOf(userId: string, limit = 20) {
  return query('select * from orders where user_id = $1 order by created_at desc limit $2', [userId, limit]);
}
`],
  ['src/db/products.repo.ts', `import { query } from './client';

/** One page of products. */
export async function listProducts(page: number) {
  return query('select * from products order by name limit 50 offset $1', [(page - 1) * 50]);
}

/** Products whose name matches the search text. */
export async function searchProducts(text) {
  return query("select * from products where name ilike '%" + text + "%' limit 20");
}
`],
  ['src/db/users.repo.ts', `import { query } from './client';

/** A user by email, or null. */
export async function findUserByEmail(email: string) {
  const rows = await query('select id, email, password_hash as "passwordHash" from users where email = $1', [email]);
  return rows[0] || null;
}
`],
  ['src/jobs/worker.ts', `import { Worker } from 'bullmq';
import { query } from '../db/client';
import { sendEmail } from '../services/notify';
import { PaymentService } from '../services/payments';
import { logger } from '../lib/log';

const payments = new PaymentService();

/** Sends pending outbox emails (ADR-0005). */
export async function processOutbox() {
  const rows = await query('select * from outbox where sent_at is null order by id limit 50');
  for (const r of rows) {
    const p = JSON.parse(r.payload);
    await sendEmail(p.to, 'Your receipt', 'Total ' + p.total);
    await query('update outbox set sent_at = now() where id = $1', [r.id]);
  }
}

/** Retries charges that failed with a network error; reuses the idempotency key (ADR-0003). */
export async function retryFailedCharges() {
  const failed = await query("select id, token from orders where status = 'charge_failed'");
  for (const o of failed) await payments.charge(o.id, o.token);
}

/** Starts the queue worker. */
export function startWorker() {
  return new Worker('jobs', async (job) => {
    if (job.name === 'outbox') await processOutbox();
    if (job.name === 'retry-charges') await retryFailedCharges();
    logger.info('job ' + job.name + ' done');
  });
}
`],
  ['src/mcp/tools.ts', `import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getOrder } from '../services/orders';
import { PaymentService } from '../services/payments';

/** MCP tools so support agents can look up and refund orders. */
export function registerTools(server: McpServer) {
  const payments = new PaymentService();
  server.tool('lookup_order', { id: z.string(), userId: z.string() }, async (a) => ({ content: [{ type: 'text', text: JSON.stringify(await getOrder(a.id, a.userId)) }] }));
  server.tool('refund_payment', { orderId: z.string() }, async (a) => {
    await payments.refund(a.orderId);
    return { content: [{ type: 'text', text: 'refunded ' + a.orderId }] };
  });
  return server;
}
`],
  ['src/lib/money.ts', `/** Euros to integer cents. */
export function toCents(amount: number) {
  return Math.round(amount * 100);
}

/** Integer cents to euros. */
export function fromCents(cents: number) {
  return cents / 100;
}

/** Money as text, for example "EUR 12.50". */
export function formatMoney(amount: number) {
  return 'EUR ' + amount.toFixed(2);
}
`],
  ['src/lib/crypto.ts', `import { scrypt, timingSafeEqual } from 'node:crypto';

/** Constant-time password check against a scrypt hash stored as "salt:hash". */
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  const derived = await new Promise((ok, fail) => scrypt(password, salt, 64, (e, k) => (e ? fail(e) : ok(k))));
  return timingSafeEqual(Buffer.from(hash, 'hex'), derived);
}
`],
  ['src/lib/log.ts', `/** A small structured logger. */
export const logger = {
  info(msg: string) {
    console.log(JSON.stringify({ level: 'info', msg, at: Date.now() }));
  },
  warn(msg: string) {
    console.warn(JSON.stringify({ level: 'warn', msg, at: Date.now() }));
  },
};
`],
  ['web/src/App.tsx', `import { CheckoutPage } from './pages/CheckoutPage';
import { OrderHistory } from './components/OrderHistory';
import { useSession } from './hooks/useSession';

/** The storefront shell: checkout and order history. */
export function App() {
  const session = useSession();
  return (
    <main>
      <CheckoutPage session={session} />
      <OrderHistory session={session} />
    </main>
  );
}
`],
  ['web/src/pages/CheckoutPage.tsx', `import { useState } from 'react';
import { useCart } from '../hooks/useCart';
import { PaymentForm } from '../components/PaymentForm';
import { apiPost } from '../api/client';

/** Review the cart, place the order, then pay. */
export function CheckoutPage({ session }) {
  const cart = useCart();
  const [order, setOrder] = useState(null);
  async function placeOrder() {
    const o = await apiPost('/api/orders', { items: cart.items, coupon: cart.coupon }, session.token);
    setOrder(o);
  }
  return order ? <PaymentForm order={order} session={session} /> : <button onClick={placeOrder}>Place order ({cart.count})</button>;
}
`],
  ['web/src/components/PaymentForm.tsx', `import { useState } from 'react';
import { apiPost } from '../api/client';

/** Card form that charges the order once. */
export function PaymentForm({ order, session }) {
  const [state, setState] = useState('idle');
  async function pay(token: string) {
    setState('paying');
    const r = await apiPost('/api/payments/charge', { orderId: order.id, token }, session.token);
    setState(r.receiptId ? 'paid' : 'failed');
  }
  return <form onSubmit={() => pay('tok_visa')}><p>Total {order.total}</p><button disabled={state === 'paying'}>Pay</button></form>;
}
`],
  ['web/src/components/OrderHistory.tsx', `import { useEffect, useState } from 'react';
import { apiGet } from '../api/client';

/** The signed-in user's recent orders. */
export function OrderHistory({ session }) {
  const [orders, setOrders] = useState([]);
  useEffect(() => {
    // PERF: one request per order (N+1); add a list endpoint
    Promise.all(session.recent.map((id) => apiGet('/api/orders/' + id, session.token))).then(setOrders);
  }, [session]);
  return <ul>{orders.map((o) => <li key={o.id}>{o.status} {o.total} {o.items.length} items, shipped {o.shippedAt}</li>)}</ul>;
}
`],
  ['web/src/hooks/useCart.ts', `import { useState } from 'react';

/** Cart items, coupon and count, kept in local storage. */
export function useCart() {
  const [items] = useState(() => JSON.parse(localStorage.getItem('cart') || '[]'));
  const [coupon] = useState(localStorage.getItem('coupon') || undefined);
  return { items, coupon, count: items.length };
}
`],
  ['web/src/hooks/useSession.ts', `/** The session token and recent order ids from local storage. */
export function useSession() {
  return { token: localStorage.getItem('token') || '', recent: JSON.parse(localStorage.getItem('recent') || '[]') };
}
`],
  ['web/src/api/client.ts', `/** GET JSON with the session token. */
export async function apiGet(path: string, token: string) {
  const r = await fetch(path, { headers: { authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('GET ' + path + ' failed: ' + r.status);
  return r.json();
}

/** POST JSON with the session token. */
export async function apiPost(path: string, body: unknown, token: string) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('POST ' + path + ' failed: ' + r.status);
  return r.json();
}
`],
  ['src/services/orders.test.ts', `import { describe, it, expect, vi } from 'vitest';
import { priceOrder, cancelOrder } from './orders';

describe('priceOrder', () => {
  it('adds VAT after the discount', () => {
    const r = priceOrder([{ sku: 'a', qty: 2, price: 10 }], 'WELCOME10');
    expect(r.total).toBeCloseTo(21.78);
  });
});

describe('cancelOrder', () => {
  it('refuses to cancel a paid order', async () => {
    vi.mock('../db/orders.repo', () => ({ findOrder: async () => ({ id: '1', userId: 'u', status: 'paid' }) }));
    await expect(cancelOrder('1', 'u')).rejects.toThrow('cannot cancel');
  });
});
`],
  ['src/services/pricing.test.ts', `import { describe, it, expect } from 'vitest';
import { applyDiscount, computeTax, totalFor } from './pricing';

describe('pricing', () => {
  it('applies WELCOME10', () => expect(applyDiscount(100, 'WELCOME10')).toBe(90));
  it('never goes below zero', () => expect(applyDiscount(3, 'FIVEOFF')).toBe(0));
  it('rounds tax to the cent', () => expect(computeTax(9.99)).toBe(2.1));
  it('totals a cart', () => expect(totalFor([{ price: 10, qty: 1 }]).total).toBe(12.1));
});
`],
  ['src/api/orders.test.ts', `import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../server';

describe('POST /api/orders', () => {
  it('rejects an empty body', async () => {
    const res = await request(createApp()).post('/api/orders').set('authorization', 'Bearer test').send({});
    expect(res.status).toBe(400);
  });
});
`],
  ['web/src/components/PaymentForm.test.tsx', `import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaymentForm } from './PaymentForm';

describe('PaymentForm', () => {
  it('shows the total', () => {
    render(<PaymentForm order={{ id: '1', total: 12.1 }} session={{ token: 't' }} />);
    expect(screen.getByText('Total 12.1')).toBeTruthy();
  });
});
`],
];

/** The repository's files (path, text). */
export function galleryFiles(): { path: string; text: string }[] {
  return F.map(([path, text]) => ({ path, text }));
}

const text = (p: string): string => (F.find((x) => x[0] === p) || ['', ''])[1];

/**
 * Pull request #214 "Faster product search + refund all": drops the idempotency key from charges (against ADR-0003),
 * adds an unguarded refund-all route, and a second search that also builds SQL from input.
 */
export function galleryChange(): ChangeInput[] {
  const pay = text('src/services/payments.ts');
  const payAfter = pay
    .replace(", { idempotencyKey: 'order-' + orderId });", ');')
    .replace('  /** Verifies the webhook', "  /** Refunds every paid order of a user. */\n  async refundAll(userId: string) {\n    const orders = await ordersOf(userId);\n    for (const o of orders) if (o.status === 'paid') await this.refund(o.id);\n    return orders.length;\n  }\n\n  /** Verifies the webhook")
    .replace("import { findOrder, updateStatus } from '../db/orders.repo';", "import { findOrder, updateStatus, ordersOf } from '../db/orders.repo';");
  const api = text('src/api/payments.ts');
  const apiAfter = api
    .replace('/** POST /webhooks/stripe', "/** POST /payments/refund-all: refunds every paid order of a user. */\nexport async function refundAllHandler(req, res) {\n  const n = await payments.refundAll(req.body.userId);\n  res.json({ refunded: n });\n}\n\n/** POST /webhooks/stripe")
    .replace("router.post('/webhooks/stripe', stripeWebhook);", "router.post('/webhooks/stripe', stripeWebhook);\nrouter.post('/payments/refund-all', requireUser, refundAllHandler);");
  const prod = text('src/db/products.repo.ts');
  const prodAfter = prod.replace("limit 20\");\n}", "order by rank desc limit 20\");\n}\n\n/** Products in a category whose name matches the search text. */\nexport async function searchByCategory(category, text) {\n  return query(\"select * from products where category = '\" + category + \"' and name ilike '%\" + text + \"%'\");\n}");
  return [
    { path: 'src/services/payments.ts', status: 'modified', before: pay, after: payAfter },
    { path: 'src/api/payments.ts', status: 'modified', before: api, after: apiAfter },
    { path: 'src/db/products.repo.ts', status: 'modified', before: prod, after: prodAfter },
  ];
}

/** Review findings on pull request #214, as CodeHawk reports them (severity, lane, file and line). */
export const GALLERY_FINDINGS: { severity: string; title: string; file: string; line: number; lane: string }[] = [
  { severity: 'critical', title: 'SQL built from user input in searchProducts', file: 'src/db/products.repo.ts', line: 10, lane: 'Security' },
  { severity: 'critical', title: 'searchByCategory concatenates category into SQL', file: 'src/db/products.repo.ts', line: 15, lane: 'Security' },
  { severity: 'major', title: 'Charge no longer sends the idempotency key (ADR-0003)', file: 'src/services/payments.ts', line: 16, lane: 'Correctness' },
  { severity: 'major', title: 'refund-all trusts userId from the body: any user can refund another', file: 'src/api/payments.ts', line: 27, lane: 'Security' },
  { severity: 'minor', title: 'refundAll has no test', file: 'src/services/payments.ts', line: 30, lane: 'Tests' },
  { severity: 'minor', title: 'OrderHistory requests each order separately (N+1)', file: 'web/src/components/OrderHistory.tsx', line: 8, lane: 'Performance' },
  { severity: 'minor', title: 'Partial refunds are still unsupported (FIXME)', file: 'src/services/payments.ts', line: 24, lane: 'Correctness' },
  { severity: 'nit', title: 'searchByCategory duplicates searchProducts', file: 'src/db/products.repo.ts', line: 14, lane: 'Maintainability' },
  { severity: 'nit', title: 'README still documents legacyCheckout', file: 'README.md', line: 12, lane: 'Docs' },
];
