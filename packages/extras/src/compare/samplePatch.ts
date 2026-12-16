/**
 * extras/compare/samplePatch.ts
 *
 * "acme-shop (after review)": the sample project with the fixes a reviewer would ask for, so File Compare can show
 * a meaningful before/after for a single file and for a whole folder.
 */
import { sampleProject, sortFiles, type XProject } from '../files';
import { estimateTokens } from '../tokens';

const PATCHES: Record<string, (t: string) => string> = {
  'server/routes/orders.ts': (t) =>
    t
      .replace(`ordersRouter.get('/:id', requireAuth, async (req: any, res) => {
  // Returns any order by id, whoever owns it.
  const rows = await query("SELECT * FROM orders WHERE id = '" + req.params.id + "'");
  res.json(rows[0] || null);
});`, `ordersRouter.get('/:id', requireAuth, async (req: any, res) => {
  // Parameterised, and scoped to the signed-in user so nobody can read someone else's order.
  const [order] = await query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!order) return res.status(404).json({ error: 'not_found' });
  res.json(order);
});`)
      .replace(`  const items = req.body.items as { id: string; qty: number }[];
  let total = 0;`, `  const items = req.body.items as { id: string; qty: number }[];
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'empty_cart' });
  let total = 0;`)
      .replace(`    total += p.price_cents * it.qty;`, `    if (!p) return res.status(400).json({ error: 'unknown_product', id: it.id });
    total += p.price_cents * Math.max(1, Math.floor(it.qty));`)
      .replace(`  fetch('https://hooks.example.com/new-order', { method: 'POST', body: JSON.stringify(order) });`, `  notifyNewOrder(order).catch((e) => console.error('new-order hook failed', e));`)
      .replace(`import { requireAuth } from '../middleware/requireAuth';`, `import { requireAuth } from '../middleware/requireAuth';
import { notifyNewOrder } from '../hooks';`),
  'server/routes/auth.ts': (t) =>
    t
      .replace(`import jwt from 'jsonwebtoken';`, `import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';`)
      .replace(`  if (!user) return res.status(404).json({ error: 'no such user' });
  // TODO: compare password hashes with bcrypt
  if (user.password_hash !== password) return res.status(401).json({ error: 'wrong password' });
  res.json({ token: jwt.sign({ id: user.id }, process.env.JWT_SECRET || 'change-me', { expiresIn: '30d' }) });`, `  // Same answer for unknown users and wrong passwords, so the endpoint does not reveal who has an account.
  if (!user || !(await bcrypt.compare(String(password || ''), user.password_hash))) return res.status(401).json({ error: 'invalid_credentials' });
  res.json({ token: jwt.sign({ id: user.id }, requireSecret(), { expiresIn: '7d' }) });`)
      .replace(`export const authRouter = Router();`, `export const authRouter = Router();

function requireSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set');
  return s;
}`),
  'src/components/ProductCard.tsx': (t) =>
    t.replace('<img src={product.image} />', '<img src={product.image} alt={product.name} loading="lazy" />').replace('<div onClick={onAdd} className="btn">Add to cart</div>', '<button type="button" onClick={onAdd} className="btn">Add to cart</button>'),
};

const ADDED: [string, string][] = [
  ['server/hooks.ts', `/** Fire-and-forget notifications, with a timeout so a slow hook never delays checkout. */
export async function notifyNewOrder(order: { id: string }) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 3000);
  try {
    await fetch(process.env.ORDER_HOOK_URL || 'https://hooks.example.com/new-order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: order.id }), signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}
`],
  ['tests/orders.test.ts', `import { describe, it, expect } from 'vitest';

describe('orders API', () => {
  it.todo('returns 404 for an order owned by another user');
  it.todo('rejects an empty cart with 400');
  it.todo('rejects unknown product ids with 400');
});
`],
];

export function patchedSample(): XProject {
  const base = sampleProject();
  const files = base.files.map((f) => {
    const p = PATCHES[f.path];
    if (!p) return f;
    const text = p(f.text);
    return { ...f, text, size: text.length, tokens: estimateTokens(text) };
  });
  for (const [path, text] of ADDED) files.push({ path, text, size: text.length, tokens: estimateTokens(text), lang: path.endsWith('.ts') ? 'typescript' : 'text' });
  return { name: 'acme-shop (after review)', kind: 'sample', files: sortFiles(files), skipped: 0 };
}
