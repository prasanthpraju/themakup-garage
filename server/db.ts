import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { formatInvoiceNumber, getTodayISO } from '../src/utils/billing';

const legacyDbPath = path.resolve(process.cwd(), 'data', 'makeup-garage.db');
const defaultDbPath = fs.existsSync(legacyDbPath)
  ? legacyDbPath
  : path.resolve(process.cwd(), 'database', 'salon.db');

export const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : defaultDbPath;

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT 'Administrator',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      token_hash TEXT UNIQUE,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      display_name TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Hair', 'Skin', 'Makeup', 'Nails')),
      description TEXT NOT NULL DEFAULT '',
      price_paise INTEGER NOT NULL CHECK(price_paise >= 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      invoice_date TEXT NOT NULL,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      subtotal_paise INTEGER NOT NULL CHECK(subtotal_paise >= 0),
      discount_paise INTEGER NOT NULL DEFAULT 0 CHECK(discount_paise >= 0),
      total_paise INTEGER NOT NULL CHECK(total_paise >= 0),
      amount_paid_paise INTEGER NOT NULL DEFAULT 0 CHECK(amount_paid_paise >= 0),
      balance_paise INTEGER NOT NULL DEFAULT 0 CHECK(balance_paise >= 0),
      payment_method TEXT NOT NULL CHECK(payment_method IN ('Cash', 'UPI', 'Card', 'Bank Transfer')),
      payment_status TEXT NOT NULL CHECK(payment_status IN ('Paid', 'Partial', 'Unpaid')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      service_id INTEGER,
      service_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      unit_price_paise INTEGER NOT NULL CHECK(unit_price_paise >= 0),
      line_total_paise INTEGER NOT NULL CHECK(line_total_paise >= 0),
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
      FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
      method TEXT NOT NULL CHECK(method IN ('Cash', 'UPI', 'Card', 'Bank Transfer')),
      payment_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Rent', 'Electricity', 'Products', 'Salary', 'Maintenance', 'Other')),
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
      expense_date TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      salon_name TEXT NOT NULL,
      brand_tagline TEXT NOT NULL,
      business_type TEXT NOT NULL,
      services_tagline TEXT NOT NULL,
      audience_tagline TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      instagram TEXT NOT NULL,
      address TEXT NOT NULL,
      invoice_footer TEXT NOT NULL,
      currency_code TEXT NOT NULL DEFAULT 'INR',
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      logo_data_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
    CREATE INDEX IF NOT EXISTS idx_invoices_number ON invoices(invoice_number);
    CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
    CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(payment_status);
    CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
  `);

  runAdditiveMigrations();
  seedInitialData();
}

function getColumnNames(table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
}

function runAdditiveMigrations() {
  const sessionCols = getColumnNames('sessions');
  if (!sessionCols.has('token_hash')) {
    db.exec('ALTER TABLE sessions ADD COLUMN token_hash TEXT;');
    // Clear legacy unhashed sessions so only hashed session tokens remain active
    db.exec('DELETE FROM sessions;');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);');

  const paymentCols = getColumnNames('payments');
  if (!paymentCols.has('idempotency_key')) {
    db.exec('ALTER TABLE payments ADD COLUMN idempotency_key TEXT;');
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency ON payments(idempotency_key) WHERE idempotency_key IS NOT NULL;',
  );
}

export function seedDatabase() {
  seedInitialData();
}

function seedInitialData() {
  const settingsCount = db.prepare('SELECT COUNT(*) as count FROM settings').get() as { count: number };
  if (settingsCount.count === 0) {
    db.prepare(`
      INSERT INTO settings (
        id, salon_name, brand_tagline, business_type, services_tagline,
        audience_tagline, owner_name, phone, instagram, address,
        invoice_footer, currency_code, currency_symbol, logo_data_url
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'MAKEUP GARAGE',
      'by Jezy',
      'SALON & ACADEMY',
      'Hair | Skin | Makeup | Nails',
      'Only For Women',
      'Jezy',
      '+91 98470 00123',
      '@makeupgarage.jezy',
      'Luxury Avenue, 2nd Floor, MG Road, Kochi, Kerala',
      'Thank you for visiting MAKEUP GARAGE!',
      'INR',
      '₹',
      '',
    );
  }

  const serviceCount = db.prepare('SELECT COUNT(*) as count FROM services').get() as { count: number };
  if (serviceCount.count === 0) {
    const insertService = db.prepare(`
      INSERT INTO services (name, category, description, price_paise, status)
      VALUES (?, ?, ?, ?, 'active')
    `);

    const defaultServices: Array<[string, string, string, number]> = [
      // Hair
      ['Hair Cut', 'Hair', 'Signature precision cut with consultation and blow-dry finish.', 60000],
      ['Hair Spa', 'Hair', 'Deep conditioning luxury hair spa ritual with steam therapy.', 120000],
      ['Hair Wash', 'Hair', 'Relaxing salon shampoo wash and scalp massage.', 35000],
      ['Hair Colour', 'Hair', 'Global ammonia-free hair colour with gloss treatment.', 320000],
      ['Hair Straightening', 'Hair', 'Keratin-infused smoothing and permanent straightening.', 550000],
      // Skin
      ['Facial', 'Skin', 'Illuminating luxury gold facial for instant radiance.', 180000],
      ['Cleanup', 'Skin', 'Deep pore cleansing, gentle exfoliation, and hydrating mask.', 90000],
      ['Bleach', 'Skin', 'Mild creme bleach for bright, even skin tone.', 45000],
      ['De-Tan', 'Skin', 'Targeted sun-tan removal therapy for face and neck.', 75000],
      // Makeup
      ['Bridal Makeup', 'Makeup', 'Full HD bridal artistry, hairstyling, and saree draping.', 1800000],
      ['Party Makeup', 'Makeup', 'Elegant soft-glam evening makeup with lashes and hair styling.', 350000],
      ['Engagement Makeup', 'Makeup', 'Luminous airbrush engagement look with complete styling.', 950000],
      // Nails
      ['Nail Art', 'Nails', 'Custom handcrafted nail art designs on natural or gel nails.', 80000],
      ['Nail Extension', 'Nails', 'Gel or acrylic nail extensions with gel polish finish.', 220000],
      ['Nail Polish', 'Nails', 'Express manicure shaping with premium gel polish.', 45000],
    ];

    const seedServicesTx = db.transaction(() => {
      for (const s of defaultServices) {
        insertService.run(...s);
      }
    });
    seedServicesTx();
  }

  // Seed realistic sample salon records only on a brand-new empty DB so dashboard/reports are immediately useful
  const customerCount = db.prepare('SELECT COUNT(*) as count FROM customers').get() as { count: number };
  const invoiceCount = db.prepare('SELECT COUNT(*) as count FROM invoices').get() as { count: number };
  const expenseCount = db.prepare('SELECT COUNT(*) as count FROM expenses').get() as { count: number };

  if (customerCount.count === 0 && invoiceCount.count === 0 && expenseCount.count === 0) {
    const today = getTodayISO();
    const todayObj = new Date();
    const daysAgo = (n: number) => {
      const d = new Date(todayObj);
      d.setDate(d.getDate() - n);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const seedSalonHistoryTx = db.transaction(() => {
      const addCustomer = db.prepare(`
        INSERT INTO customers (name, phone, email, address, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const c1 = Number(
        addCustomer.run('Ananya Nair', '+919847123456', 'ananya.nair@example.com', 'Panampilly Nagar', 'Prefers soft glam makeup', daysAgo(24)).lastInsertRowid,
      );
      const c2 = Number(
        addCustomer.run('Meera Menon', '+919847654321', 'meera.m@example.com', 'Edappally', 'Bridal booking for December', daysAgo(18)).lastInsertRowid,
      );
      const c3 = Number(
        addCustomer.run('Divya Krishnan', '+919895112233', '', 'Kakkanad', 'Sensitive skin — herbal facials only', daysAgo(12)).lastInsertRowid,
      );
      const c4 = Number(
        addCustomer.run('Fathima Sherin', '+919447223344', 'fathima@example.com', 'Aluva', 'Regular hair spa client', daysAgo(5)).lastInsertRowid,
      );
      const c5 = Number(
        addCustomer.run('Kavya Raj', '+919745889900', '', 'Vyttila', 'Loves minimalist nail art', daysAgo(1)).lastInsertRowid,
      );

      const getSvc = (name: string) =>
        db.prepare('SELECT id, name, category, price_paise FROM services WHERE name = ?').get(name) as {
          id: number;
          name: string;
          category: string;
          price_paise: number;
        };

      const insertInvoice = db.prepare(`
        INSERT INTO invoices (
          invoice_number, invoice_date, customer_id, customer_name, customer_phone,
          subtotal_paise, discount_paise, total_paise, amount_paid_paise, balance_paise,
          payment_method, payment_status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertItem = db.prepare(`
        INSERT INTO invoice_items (
          invoice_id, service_id, service_name, category, quantity, unit_price_paise, line_total_paise
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      const insertPayment = db.prepare(`
        INSERT INTO payments (invoice_id, amount_paise, method, payment_date, notes)
        VALUES (?, ?, ?, ?, ?)
      `);

      const year = todayObj.getFullYear();
      let seq = 1;

      const createSeedInvoice = (params: {
        date: string;
        customerId: number;
        customerName: string;
        customerPhone: string;
        services: Array<{ name: string; qty: number }>;
        discountPaise: number;
        paidPaise: number;
        method: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';
        notes?: string;
      }) => {
        const items = params.services.map((s) => {
          const svc = getSvc(s.name);
          return {
            service_id: svc.id,
            service_name: svc.name,
            category: svc.category,
            quantity: s.qty,
            unit_price_paise: svc.price_paise,
            line_total_paise: svc.price_paise * s.qty,
          };
        });
        const subtotal = items.reduce((acc, i) => acc + i.line_total_paise, 0);
        const total = Math.max(0, subtotal - params.discountPaise);
        const paid = Math.min(params.paidPaise, total);
        const balance = total - paid;
        const status = balance === 0 ? 'Paid' : paid === 0 ? 'Unpaid' : 'Partial';
        const invNo = formatInvoiceNumber(year, seq++);
        const invId = Number(
          insertInvoice.run(
            invNo,
            params.date,
            params.customerId,
            params.customerName,
            params.customerPhone,
            subtotal,
            params.discountPaise,
            total,
            paid,
            balance,
            params.method,
            status,
            params.notes || '',
            `${params.date} 11:30:00`,
            `${params.date} 11:30:00`,
          ).lastInsertRowid,
        );
        for (const item of items) {
          insertItem.run(
            invId,
            item.service_id,
            item.service_name,
            item.category,
            item.quantity,
            item.unit_price_paise,
            item.line_total_paise,
          );
        }
        if (paid > 0) {
          insertPayment.run(invId, paid, params.method, params.date, 'Initial payment');
        }
      };

      // Prior months history so the 6-month Dashboard chart looks rich out of the box
      createSeedInvoice({
        date: daysAgo(72),
        customerId: c2,
        customerName: 'Meera Menon',
        customerPhone: '+919847654321',
        services: [
          { name: 'Engagement Makeup', qty: 1 },
          { name: 'Hair Spa', qty: 1 },
        ],
        discountPaise: 50000,
        paidPaise: 1020000,
        method: 'UPI',
      });

      createSeedInvoice({
        date: daysAgo(65),
        customerId: c1,
        customerName: 'Ananya Nair',
        customerPhone: '+919847123456',
        services: [
          { name: 'Hair Straightening', qty: 1 },
          { name: 'Facial', qty: 1 },
        ],
        discountPaise: 30000,
        paidPaise: 700000,
        method: 'Card',
      });

      createSeedInvoice({
        date: daysAgo(45),
        customerId: c3,
        customerName: 'Divya Krishnan',
        customerPhone: '+919895112233',
        services: [{ name: 'Bridal Makeup', qty: 1 }],
        discountPaise: 100000,
        paidPaise: 1700000,
        method: 'Bank Transfer',
      });

      createSeedInvoice({
        date: daysAgo(38),
        customerId: c4,
        customerName: 'Fathima Sherin',
        customerPhone: '+919447223344',
        services: [
          { name: 'Party Makeup', qty: 1 },
          { name: 'Nail Extension', qty: 1 },
        ],
        discountPaise: 20000,
        paidPaise: 550000,
        method: 'Cash',
      });

      createSeedInvoice({
        date: daysAgo(21),
        customerId: c1,
        customerName: 'Ananya Nair',
        customerPhone: '+919847123456',
        services: [
          { name: 'Party Makeup', qty: 1 },
          { name: 'Hair Wash', qty: 1 },
        ],
        discountPaise: 20000,
        paidPaise: 365000,
        method: 'UPI',
      });

      createSeedInvoice({
        date: daysAgo(15),
        customerId: c2,
        customerName: 'Meera Menon',
        customerPhone: '+919847654321',
        services: [{ name: 'Bridal Makeup', qty: 1 }],
        discountPaise: 100000,
        paidPaise: 1000000,
        method: 'Bank Transfer',
        notes: 'Bridal advance paid; balance due on wedding day.',
      });

      createSeedInvoice({
        date: daysAgo(9),
        customerId: c3,
        customerName: 'Divya Krishnan',
        customerPhone: '+919895112233',
        services: [
          { name: 'Facial', qty: 1 },
          { name: 'De-Tan', qty: 1 },
        ],
        discountPaise: 0,
        paidPaise: 255000,
        method: 'Card',
      });

      createSeedInvoice({
        date: daysAgo(5),
        customerId: c2,
        customerName: 'Meera Menon',
        customerPhone: '+919847654321',
        services: [{ name: 'Bridal Makeup', qty: 1 }],
        discountPaise: 50000,
        paidPaise: 1750000,
        method: 'UPI',
      });

      createSeedInvoice({
        date: daysAgo(3),
        customerId: c4,
        customerName: 'Fathima Sherin',
        customerPhone: '+919447223344',
        services: [
          { name: 'Hair Spa', qty: 1 },
          { name: 'Hair Cut', qty: 1 },
        ],
        discountPaise: 10000,
        paidPaise: 170000,
        method: 'Cash',
      });

      createSeedInvoice({
        date: today,
        customerId: c5,
        customerName: 'Kavya Raj',
        customerPhone: '+919745889900',
        services: [
          { name: 'Nail Extension', qty: 1 },
          { name: 'Nail Art', qty: 1 },
        ],
        discountPaise: 15000,
        paidPaise: 285000,
        method: 'UPI',
      });

      createSeedInvoice({
        date: today,
        customerId: c1,
        customerName: 'Ananya Nair',
        customerPhone: '+919847123456',
        services: [
          { name: 'Cleanup', qty: 1 },
          { name: 'Hair Colour', qty: 1 },
        ],
        discountPaise: 20000,
        paidPaise: 390000,
        method: 'Card',
      });

      const addExpense = db.prepare(`
        INSERT INTO expenses (title, category, amount_paise, expense_date, description)
        VALUES (?, ?, ?, ?, ?)
      `);

      addExpense.run('Studio Rent (Prior Month)', 'Rent', 1200000, daysAgo(68), 'Monthly salon lease');
      addExpense.run('Studio Rent (Last Month)', 'Rent', 1200000, daysAgo(40), 'Monthly salon lease');
      addExpense.run('Studio Monthly Rent', 'Rent', 1200000, daysAgo(19), 'Monthly salon space lease');
      addExpense.run('MAC & Kryolan Cosmetics Restock', 'Products', 650000, daysAgo(11), 'Foundation and bridal setting sprays');
      addExpense.run('Electricity Bill', 'Electricity', 320000, daysAgo(6), 'Monthly studio power bill');
      addExpense.run('Loreal Hair Serum & Masks', 'Products', 240000, today, 'Hair spa refill pack');
      addExpense.run('Lighting & AC Servicing', 'Maintenance', 120000, today, 'Routine vanity mirror lighting check');
    });

    seedSalonHistoryTx();
  }
}

export function generateNextInvoiceNumber(invoiceDate?: string): string {
  const year = invoiceDate && /^\d{4}/.test(invoiceDate) ? Number(invoiceDate.slice(0, 4)) : new Date().getFullYear();
  const prefix = `MG-${year}-`;
  const row = db
    .prepare('SELECT invoice_number FROM invoices WHERE invoice_number LIKE ? ORDER BY invoice_number DESC LIMIT 1')
    .get(`${prefix}%`) as { invoice_number: string } | undefined;

  let nextSeq = 1;
  if (row) {
    const parts = row.invoice_number.split('-');
    const lastNum = Number.parseInt(parts[parts.length - 1] || '0', 10);
    if (Number.isFinite(lastNum) && lastNum > 0) {
      nextSeq = lastNum + 1;
    }
  }
  return formatInvoiceNumber(year, nextSeq);
}
