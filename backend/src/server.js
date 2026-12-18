import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { db } from "./database.js";
import { PRODUCTS } from "./products.js";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.ADMIN_KEY || "";

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "100kb" }));

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "")
  .split(",")
  .map(value => value.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // Mengizinkan request tanpa Origin untuk health check / aplikasi lokal.
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin tidak diizinkan oleh CORS."));
  },
  methods: ["GET", "POST", "PUT", "OPTIONS"],
  allowedHeaders: ["Content-Type", "x-admin-key"]
}));

function todayWIB() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const year = parts.find(part => part.type === "year").value;
  const month = parts.find(part => part.type === "month").value;
  const day = parts.find(part => part.type === "day").value;

  return `${year}-${month}-${day}`;
}

const getSetting = db.prepare(
  "SELECT value FROM app_settings WHERE key = ?"
);

const setSetting = db.prepare(`
  INSERT INTO app_settings (key, value)
  VALUES (?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value
`);

const resetStockTransaction = db.transaction(() => {
  for (const product of PRODUCTS) {
    db.prepare(`
      INSERT INTO stock (product_id, quantity)
      VALUES (?, ?)
      ON CONFLICT(product_id) DO UPDATE SET quantity = excluded.quantity
    `).run(product.id, product.initialStock);
  }

  setSetting.run("stock_reset_date", todayWIB());
});

function ensureDailyReset() {
  const savedDate = getSetting.get("stock_reset_date")?.value;
  const currentDate = todayWIB();

  if (savedDate !== currentDate) {
    resetStockTransaction();
    console.log(`[STOCK] Stok harian direset: ${currentDate} WIB`);
  }
}

function getProductsWithStock() {
  return db.prepare(`
    SELECT
      p.id,
      p.name,
      p.price,
      p.category,
      p.image,
      p.initial_stock AS initialStock,
      p.variants_json AS variantsJson,
      COALESCE(s.quantity, 0) AS stock
    FROM products p
    LEFT JOIN stock s ON s.product_id = p.id
    ORDER BY p.id
  `).all().map(product => ({
    id: product.id,
    name: product.name,
    price: product.price,
    category: product.category,
    image: product.image,
    initialStock: product.initialStock,
    stock: product.stock,
    variants: JSON.parse(product.variantsJson)
  }));
}

function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) {
    return res.status(503).json({
      success: false,
      message: "ADMIN_KEY belum diatur pada file .env."
    });
  }

  if (req.get("x-admin-key") !== ADMIN_KEY) {
    return res.status(401).json({
      success: false,
      message: "Kunci admin tidak valid."
    });
  }

  next();
}

app.get("/", (req, res) => {
  res.json({
    name: "Warung Cerdas API",
    status: "online",
    timezone: "Asia/Jakarta",
    endpoints: [
      "GET /api/health",
      "GET /api/products",
      "GET /api/stock",
      "POST /api/orders",
      "GET /api/admin/orders",
      "PUT /api/admin/stock/:productId"
    ]
  });
});

app.get("/api/health", (req, res) => {
  ensureDailyReset();
  res.json({
    success: true,
    status: "online",
    dateWIB: todayWIB()
  });
});

app.get("/api/products", (req, res) => {
  ensureDailyReset();
  res.json({
    success: true,
    products: getProductsWithStock()
  });
});

app.get("/api/stock", (req, res) => {
  ensureDailyReset();
  const rows = db.prepare(`
    SELECT product_id AS productId, quantity
    FROM stock
    ORDER BY product_id
  `).all();

  res.json({
    success: true,
    dateWIB: todayWIB(),
    stock: rows
  });
});

/*
  Format request:
  {
    "customerName": "Nama pelanggan",
    "phone": "08xxxxxxxxxx",
    "items": [
      { "id": 1, "qty": 2 },
      { "id": 6, "qty": 1, "variant": "Apel" }
    ]
  }

  Harga selalu dihitung dari database server, bukan dari browser.
*/
app.post("/api/orders", (req, res) => {
  ensureDailyReset();

  const { customerName = "", phone = "", items } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Keranjang pesanan masih kosong."
    });
  }

  if (items.length > 30) {
    return res.status(400).json({
      success: false,
      message: "Jumlah jenis produk dalam pesanan terlalu banyak."
    });
  }

  const normalizedItems = [];
  const seen = new Set();

  for (const item of items) {
    const id = Number(item.id);
    const qty = Number(item.qty);
    const product = PRODUCTS.find(product => product.id === id);

    if (!product || !Number.isInteger(qty) || qty < 1 || qty > 100) {
      return res.status(400).json({
        success: false,
        message: "Data produk atau jumlah pesanan tidak valid."
      });
    }

    const variant = product.variants.length ? item.variant : null;

    if (product.variants.length && !product.variants.includes(variant)) {
      return res.status(400).json({
        success: false,
        message: `Pilih varian ${product.name} yang valid.`
      });
    }

    const key = `${id}:${variant || ""}`;
    if (seen.has(key)) {
      return res.status(400).json({
        success: false,
        message: "Produk yang sama tidak boleh dikirim dua kali. Gabungkan jumlahnya."
      });
    }
    seen.add(key);

    normalizedItems.push({ product, qty, variant });
  }

  const orderId = randomUUID();
  const createdAt = new Date().toISOString();

  try {
    const createOrder = db.transaction(() => {
      let total = 0;

      // Cek seluruh stok terlebih dahulu dalam transaksi.
      for (const item of normalizedItems) {
        const current = db.prepare(
          "SELECT quantity FROM stock WHERE product_id = ?"
        ).get(item.product.id);

        const available = current?.quantity ?? 0;

        if (available < item.qty) {
          const error = new Error(
            `Stok ${item.product.name} tidak mencukupi. Sisa stok: ${available}.`
          );
          error.statusCode = 409;
          throw error;
        }

        total += item.product.price * item.qty;
      }

      // Kurangi stok setelah semua produk lolos pemeriksaan.
      const decrement = db.prepare(`
        UPDATE stock
        SET quantity = quantity - ?
        WHERE product_id = ? AND quantity >= ?
      `);

      for (const item of normalizedItems) {
        const result = decrement.run(
          item.qty,
          item.product.id,
          item.qty
        );

        if (result.changes !== 1) {
          const error = new Error(
            `Stok ${item.product.name} baru saja berubah. Silakan periksa keranjang.`
          );
          error.statusCode = 409;
          throw error;
        }
      }

      db.prepare(`
        INSERT INTO orders (id, customer_name, phone, total, status, created_at)
        VALUES (?, ?, ?, ?, 'pending', ?)
      `).run(
        orderId,
        String(customerName).slice(0, 100),
        String(phone).slice(0, 30),
        total,
        createdAt
      );

      const insertItem = db.prepare(`
        INSERT INTO order_items
          (order_id, product_id, product_name, variant, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of normalizedItems) {
        insertItem.run(
          orderId,
          item.product.id,
          item.product.name,
          item.variant,
          item.qty,
          item.product.price,
          item.product.price * item.qty
        );
      }

      return total;
    });

    const total = createOrder();

    return res.status(201).json({
      success: true,
      message: "Pesanan berhasil dibuat.",
      order: {
        id: orderId,
        total,
        status: "pending",
        createdAt
      },
      products: getProductsWithStock()
    });

  } catch (error) {
    console.error("Gagal membuat pesanan:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Terjadi kesalahan saat membuat pesanan."
    });
  }
});

/* ==========================================
   ADMIN: LIHAT PESANAN
========================================== */

app.get("/api/admin/orders", requireAdmin, (req, res) => {
  const orders = db.prepare(`
    SELECT
      id,
      customer_name AS customerName,
      phone,
      total,
      status,
      created_at AS createdAt
    FROM orders
    ORDER BY created_at DESC
    LIMIT 200
  `).all();

  const getItems = db.prepare(`
    SELECT
      product_id AS productId,
      product_name AS productName,
      variant,
      quantity,
      unit_price AS unitPrice,
      subtotal
    FROM order_items
    WHERE order_id = ?
  `);

  res.json({
    success: true,
    orders: orders.map(order => ({
      ...order,
      items: getItems.all(order.id)
    }))
  });
});

/* ==========================================
   ADMIN: UBAH STOK MANUAL
========================================== */

app.put("/api/admin/stock/:productId", requireAdmin, (req, res) => {
  ensureDailyReset();

  const productId = Number(req.params.productId);
  const quantity = Number(req.body?.quantity);

  const product = PRODUCTS.find(item => item.id === productId);

  if (!product) {
    return res.status(404).json({
      success: false,
      message: "Produk tidak ditemukan."
    });
  }

  if (
    !Number.isInteger(quantity) ||
    quantity < 0 ||
    quantity > 100000
  ) {
    return res.status(400).json({
      success: false,
      message: "Jumlah stok harus bilangan bulat antara 0 dan 100000."
    });
  }

  db.prepare(`
    UPDATE stock
    SET quantity = ?
    WHERE product_id = ?
  `).run(quantity, productId);

  res.json({
    success: true,
    message: `Stok ${product.name} berhasil diperbarui.`,
    productId,
    stock: quantity
  });
});

/* ==========================================
   PENANGANAN ERROR
========================================== */

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint tidak ditemukan."
  });
});

app.use((error, req, res, next) => {
  console.error(error);

  if (error.message?.includes("CORS")) {
    return res.status(403).json({
      success: false,
      message: "Akses dari alamat website ini tidak diizinkan."
    });
  }

  res.status(500).json({
    success: false,
    message: "Terjadi kesalahan pada server."
  });
});

/* ==========================================
   JALANKAN SERVER
========================================== */

ensureDailyReset();

setInterval(() => {
  try {
    ensureDailyReset();
  } catch (error) {
    console.error("Gagal memeriksa reset stok harian:", error);
  }
}, 60_000);

app.listen(PORT, "0.0.0.0", () => {
  console.log("------------------------------------");
  console.log(" WARUNG CERDAS API");
  console.log("------------------------------------");
  console.log(`Server : http://localhost:${PORT}`);
  console.log(`Tanggal: ${todayWIB()} WIB`);
  console.log("Database: SQLite");
  console.log("------------------------------------");
});
