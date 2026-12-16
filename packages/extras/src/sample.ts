/**
 * extras/sample.ts
 *
 * A small, realistic project that every Extras tool can open with one click: "acme-shop", a React storefront with an
 * Express API and a Postgres schema. It contains a few deliberate problems (string-built SQL, a missing ownership
 * check, an unhandled promise, untyped values) so review, insight and test tools have real findings to show.
 */
export const SAMPLE_NAME = 'acme-shop (sample)';

export const SAMPLE_FILES: [path: string, text: string][] = [
  ['package.json', `{
  "name": "acme-shop",
  "version": "0.4.2",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "server": "tsx server/index.ts",
    "test": "vitest run",
    "build": "tsc -b && vite build"
  },
  "dependencies": {
    "express": "^4.19.2",
    "jsonwebtoken": "^9.0.2",
    "pg": "^8.12.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "typescript": "^5.5.4",
    "vite": "^5.4.2",
    "vitest": "^2.0.5"
  }
}
`],
  ['README.md', `# acme-shop

A small storefront: product grid, cart drawer and checkout, backed by an Express API and Postgres.

## Run

\`\`\`bash
npm install
cp .env.example .env
npm run server   # API on :4000
npm run dev      # web on :5173
\`\`\`
`],
  ['.env.example', `DATABASE_URL=postgres://acme:acme@localhost:5432/acme
JWT_SECRET=change-me
STRIPE_SECRET_KEY=sk_test_xxx
`],
  ['src/App.tsx', `import { useEffect, useState } from 'react';
import { ProductCard } from './components/ProductCard';
import { CartDrawer } from './components/CartDrawer';
import { useCart } from './hooks/useCart';
import { api, type Product } from './api/client';

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState(false);
  const cart = useCart();

  useEffect(() => {
    api.products().then(setProducts);
  }, []);

  return (
    <main className="shop">
      <header>
        <h1>Acme</h1>
        <button onClick={() => setOpen(true)}>Cart ({cart.count})</button>
      </header>
      <section className="grid">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} onAdd={() => cart.add(p)} />
        ))}
      </section>
      <CartDrawer open={open} cart={cart} onClose={() => setOpen(false)} />
    </main>
  );
}
`],
  ['src/components/ProductCard.tsx', `import type { Product } from '../api/client';

export function ProductCard({ product, onAdd }: { product: Product; onAdd: () => void }) {
  return (
    <article className="card">
      <img src={product.image} />
      <h2>{product.name}</h2>
      <p>{(product.priceCents / 100).toFixed(2)} USD</p>
      <div onClick={onAdd} className="btn">Add to cart</div>
    </article>
  );
}
`],
  ['src/components/CartDrawer.tsx', `import type { Cart } from '../hooks/useCart';
import { api } from '../api/client';

export function CartDrawer({ open, cart, onClose }: { open: boolean; cart: Cart; onClose: () => void }) {
  if (!open) return null;
  const checkout = async () => {
    const { url } = await api.checkout(cart.items);
    window.location.href = url;
  };
  return (
    <aside className="drawer">
      <button onClick={onClose}>Close</button>
      {cart.items.map((i) => (
        <div key={i.id}>{i.name} × {i.qty}</div>
      ))}
      <strong>Total: {(cart.totalCents / 100).toFixed(2)} USD</strong>
      <button onClick={checkout} disabled={!cart.items.length}>Checkout</button>
    </aside>
  );
}
`],
  ['src/hooks/useCart.ts', `import { useMemo, useState } from 'react';
import type { Product } from '../api/client';

export interface CartItem extends Product { qty: number }
export interface Cart { items: CartItem[]; count: number; totalCents: number; add(p: Product): void; remove(id: string): void }

export function useCart(): Cart {
  const [items, setItems] = useState<CartItem[]>([]);
  const add = (p: Product) =>
    setItems((xs) => {
      const hit = xs.find((x) => x.id === p.id);
      return hit ? xs.map((x) => (x.id === p.id ? { ...x, qty: x.qty + 1 } : x)) : [...xs, { ...p, qty: 1 }];
    });
  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  const totalCents = useMemo(() => items.reduce((n, i) => n + i.priceCents * i.qty, 0), [items]);
  return { items, count: items.reduce((n, i) => n + i.qty, 0), totalCents, add, remove };
}
`],
  ['src/api/client.ts', `export interface Product { id: string; name: string; priceCents: number; image: string }

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000';

async function get<T>(path: string): Promise<T> {
  const r = await fetch(BASE + path, { credentials: 'include' });
  return r.json();
}

export const api = {
  products: () => get<Product[]>('/products'),
  order: (id: string) => get<any>('/orders/' + id),
  checkout: async (items: { id: string; qty: number }[]) => {
    const r = await fetch(BASE + '/orders', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });
    return r.json();
  },
};
`],
  ['server/index.ts', `import express from 'express';
import { authRouter } from './routes/auth';
import { ordersRouter } from './routes/orders';
import { productsRouter } from './routes/products';

const app = express();
app.use(express.json());
app.use('/auth', authRouter);
app.use('/products', productsRouter);
app.use('/orders', ordersRouter);

app.listen(4000, () => console.log('API on :4000'));
`],
  ['server/db.ts', `import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function query(sql: string, params: unknown[] = []) {
  const { rows } = await pool.query(sql, params);
  return rows;
}
`],
  ['server/middleware/requireAuth.ts', `import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';

export function requireAuth(req: Request & { user?: any }, res: Response, next: NextFunction) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'change-me');
    next();
  } catch {
    res.status(401).json({ error: 'unauthorized' });
  }
}
`],
  ['server/routes/auth.ts', `import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../db';

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const [user] = await query('SELECT id, password_hash FROM users WHERE email = $1', [email]);
  if (!user) return res.status(404).json({ error: 'no such user' });
  // TODO: compare password hashes with bcrypt
  if (user.password_hash !== password) return res.status(401).json({ error: 'wrong password' });
  res.json({ token: jwt.sign({ id: user.id }, process.env.JWT_SECRET || 'change-me', { expiresIn: '30d' }) });
});
`],
  ['server/routes/orders.ts', `import { Router } from 'express';
import { query } from '../db';
import { requireAuth } from '../middleware/requireAuth';

export const ordersRouter = Router();

ordersRouter.get('/:id', requireAuth, async (req: any, res) => {
  // Returns any order by id, whoever owns it.
  const rows = await query("SELECT * FROM orders WHERE id = '" + req.params.id + "'");
  res.json(rows[0] || null);
});

ordersRouter.post('/', requireAuth, async (req: any, res) => {
  const items = req.body.items as { id: string; qty: number }[];
  let total = 0;
  for (const it of items) {
    const [p] = await query('SELECT price_cents FROM products WHERE id = $1', [it.id]);
    total += p.price_cents * it.qty;
  }
  const [order] = await query('INSERT INTO orders (user_id, total_cents) VALUES ($1, $2) RETURNING id', [req.user.id, total]);
  fetch('https://hooks.example.com/new-order', { method: 'POST', body: JSON.stringify(order) });
  res.json({ id: order.id, url: '/checkout/' + order.id });
});
`],
  ['server/routes/products.ts', `import { Router } from 'express';
import { query } from '../db';

export const productsRouter = Router();

productsRouter.get('/', async (_req, res) => {
  res.json(await query('SELECT id, name, price_cents AS "priceCents", image FROM products ORDER BY name'));
});
`],
  ['server/db/schema.sql', `CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  image TEXT
);

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  total_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`],
  ['tests/cart.test.ts', `import { describe, it, expect } from 'vitest';

describe('cart totals', () => {
  it('adds up line items', () => {
    const items = [{ priceCents: 1250, qty: 2 }, { priceCents: 499, qty: 1 }];
    expect(items.reduce((n, i) => n + i.priceCents * i.qty, 0)).toBe(2999);
  });
});
`],
];
