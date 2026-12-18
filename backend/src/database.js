import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRODUCTS } from "./products.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const configuredPath = process.env.DATABASE_FILE || "./data/warung-cerdas.sqlite";
const databasePath = path.resolve(process.cwd(), configuredPath);

fs.mkdirSync(path.dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    price INTEGER NOT NULL CHECK(price >= 0),
    category TEXT NOT NULL,
    image TEXT NOT NULL,
    initial_stock INTEGER NOT NULL CHECK(initial_stock >= 0),
    variants_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS stock (
    product_id INTEGER PRIMARY KEY,
    quantity INTEGER NOT NULL CHECK(quantity >= 0),
    FOREIGN KEY(product_id) REFERENCES products(id)
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customer_name TEXT,
    phone TEXT,
    total INTEGER NOT NULL CHECK(total >= 0),
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    variant TEXT,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
    subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
    FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
  );
`);

const upsertProduct = db.prepare(`
  INSERT INTO products
    (id, name, price, category, image, initial_stock, variants_json)
  VALUES
    (@id, @name, @price, @category, @image, @initialStock, @variants)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    price = excluded.price,
    category = excluded.category,
    image = excluded.image,
    initial_stock = excluded.initial_stock,
    variants_json = excluded.variants_json
`);

const upsertStock = db.prepare(`
  INSERT INTO stock (product_id, quantity)
  VALUES (?, ?)
  ON CONFLICT(product_id) DO NOTHING
`);

const seed = db.transaction(() => {
  for (const product of PRODUCTS) {
    upsertProduct.run({
      ...product,
      variants: undefined,
      variants: JSON.stringify(product.variants)
    });
    upsertStock.run(product.id, product.initialStock);
  }
});

seed();
