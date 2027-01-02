import express from 'express';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  clearSessionCookie,
  createSession,
  deleteSession,
  extractTokenFromRequest,
  getEnvUsername,
  getSessionByToken,
  hasAnyDbUser,
  hashPassword,
  isEnvAuthConfigured,
  recordLoginFailure,
  requireAuth,
  setSessionCookie,
  timingSafeStringEqual,
  verifyPassword,
  verifySameOriginOrHeader,
} from './auth';
import { db, generateNextInvoiceNumber } from './db';
import {
  createInvoiceSchema,
  createPaymentSchema,
  customerSchema,
  expenseSchema,
  loginSchema,
  parsePositiveId,
  serviceSchema,
  settingsSchema,
  setupAdminSchema,
  updateInvoiceSchema,
} from './validation';
import {
  calculateBillTotals,
  derivePaymentStatus,
  extractIndianMobileDigits,
  getTodayISO,
  normalizePhone,
  toStoredIndianMobile,
} from '../src/utils/billing';
import type { Invoice, InvoiceItem, PaymentRecord } from '../src/types';

export const apiRouter = express.Router();

// CSRF check on mutating routes
apiRouter.use(verifySameOriginOrHeader);

function getValidationErrorMessage(err: { issues?: Array<{ message: string }> }): string {
  return err.issues?.[0]?.message || 'Invalid request payload';
}

function getMonthBounds(dateStr: string): { start: string; end: string } {
  const [y, m] = dateStr.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0 = Sun
  const diff = day === 0 ? 6 : day - 1; // Monday start
  dt.setDate(dt.getDate() - diff);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function hydrateInvoice(row: Invoice): Invoice {
  const items = db
    .prepare(
      'SELECT id, invoice_id, service_id, service_name, category, quantity, unit_price_paise, line_total_paise FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC',
    )
    .all(row.id) as InvoiceItem[];
  const payments = db
    .prepare(
      'SELECT id, invoice_id, amount_paise, method, payment_date, notes, created_at FROM payments WHERE invoice_id = ? ORDER BY payment_date DESC, id DESC',
    )
    .all(row.id) as PaymentRecord[];
  return { ...row, items, payments };
}

/* =========================================================
 * AUTH ROUTES
 * ======================================================= */

apiRouter.get('/auth/me', (req, res) => {
  const envAuthEnabled = isEnvAuthConfigured();
  const needsSetup = !envAuthEnabled && !hasAnyDbUser();
  const token = extractTokenFromRequest(req);
  const session = getSessionByToken(token);

  res.json({
    authenticated: Boolean(session),
    needsSetup,
    envAuthEnabled,
    user: session
      ? {
          id: session.userId,
          username: session.username,
          displayName: session.displayName,
        }
      : null,
  });
});

apiRouter.post('/auth/setup', (req, res) => {
  if (isEnvAuthConfigured() || hasAnyDbUser()) {
    res.status(403).json({ error: 'Admin account is already configured.' });
    return;
  }

  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const passwordHash = hashPassword(parsed.data.password);
  const displayName = parsed.data.display_name || 'Jezy — Admin';

  // Atomic check-and-insert to guarantee one-time setup
  const result = db.transaction(() => {
    if (hasAnyDbUser()) {
      return null;
    }
    const info = db
      .prepare('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)')
      .run(parsed.data.username, passwordHash, displayName);
    return Number(info.lastInsertRowid);
  })();

  if (!result) {
    res.status(403).json({ error: 'Admin account was already created.' });
    return;
  }

  const token = createSession(result, parsed.data.username, displayName);
  setSessionCookie(res, token);

  res.status(201).json({
    user: { id: result, username: parsed.data.username, displayName },
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const { username, password } = parsed.data;
  const limit = checkLoginRateLimit(req, username);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.status(429).json({
      error: `Too many failed login attempts. Please wait ${Math.ceil(limit.retryAfterSeconds / 60)} minute(s) and try again.`,
    });
    return;
  }

  // Environment password always takes precedence when configured
  if (isEnvAuthConfigured()) {
    const expectedUser = getEnvUsername();
    const expectedPass = process.env.ADMIN_PASSWORD as string;
    const userOk = timingSafeStringEqual(username.toLowerCase(), expectedUser.toLowerCase());
    const passOk = timingSafeStringEqual(password, expectedPass);
    if (!userOk || !passOk) {
      recordLoginFailure(req, username);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    clearLoginFailures(req, username);
    const token = createSession(0, expectedUser, 'Salon Administrator');
    setSessionCookie(res, token);
    res.json({
      user: { id: 0, username: expectedUser, displayName: 'Salon Administrator' },
    });
    return;
  }

  if (!hasAnyDbUser()) {
    res.status(409).json({ error: 'Please complete first-run admin setup first.' });
    return;
  }

  const user = db
    .prepare('SELECT id, username, password_hash, display_name FROM users WHERE username = ?')
    .get(username) as
    | { id: number; username: string; password_hash: string; display_name: string }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    recordLoginFailure(req, username);
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  clearLoginFailures(req, username);
  const token = createSession(user.id, user.username, user.display_name);
  setSessionCookie(res, token);
  res.json({
    user: { id: user.id, username: user.username, displayName: user.display_name },
  });
});

apiRouter.post('/auth/logout', (req, res) => {
  const token = extractTokenFromRequest(req);
  deleteSession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Public salon branding preview (name/tagline only) so Login screen reflects customized salon name
apiRouter.get('/public/branding', (_req, res) => {
  const row = db
    .prepare(
      'SELECT salon_name, brand_tagline, business_type, services_tagline, audience_tagline, logo_data_url FROM settings WHERE id = 1',
    )
    .get();
  res.json(row || { salon_name: 'MAKEUP GARAGE', brand_tagline: 'by Jezy' });
});

/* =========================================================
 * PROTECTED ROUTES
 * ======================================================= */
apiRouter.use(requireAuth);

/* ---------------- DASHBOARD ---------------- */
apiRouter.get('/dashboard', (_req, res) => {
  const today = getTodayISO();
  const monthBounds = getMonthBounds(today);

  const todayInv = db
    .prepare(
      `SELECT COALESCE(SUM(total_paise), 0) as sales, COUNT(*) as bills
       FROM invoices WHERE invoice_date = ?`,
    )
    .get(today) as { sales: number; bills: number };

  const todayPaid = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as collected
       FROM payments WHERE payment_date = ?`,
    )
    .get(today) as { collected: number };

  const monthInv = db
    .prepare(
      `SELECT COALESCE(SUM(total_paise), 0) as revenue
       FROM invoices WHERE invoice_date BETWEEN ? AND ?`,
    )
    .get(monthBounds.start, monthBounds.end) as { revenue: number };

  const monthPaid = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as collected
       FROM payments WHERE payment_date BETWEEN ? AND ?`,
    )
    .get(monthBounds.start, monthBounds.end) as { collected: number };

  const totalCustomers = db.prepare('SELECT COUNT(*) as count FROM customers').get() as { count: number };

  const todayExp = db
    .prepare('SELECT COALESCE(SUM(amount_paise), 0) as total FROM expenses WHERE expense_date = ?')
    .get(today) as { total: number };

  const monthExp = db
    .prepare(
      'SELECT COALESCE(SUM(amount_paise), 0) as total FROM expenses WHERE expense_date BETWEEN ? AND ?',
    )
    .get(monthBounds.start, monthBounds.end) as { total: number };

  const pendingBalance = db
    .prepare('SELECT COALESCE(SUM(balance_paise), 0) as balance FROM invoices WHERE balance_paise > 0')
    .get() as { balance: number };

  const recentInvoices = db
    .prepare('SELECT * FROM invoices ORDER BY invoice_date DESC, id DESC LIMIT 6')
    .all() as Invoice[];

  const recentCustomers = db
    .prepare(
      `SELECT c.*,
              COUNT(i.id) as bill_count,
              COALESCE(SUM(i.total_paise), 0) as total_spent_paise
       FROM customers c
       LEFT JOIN invoices i ON i.customer_id = c.id
       GROUP BY c.id
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT 5`,
    )
    .all();

  // Last 6 months sales & expenses chart
  const monthlySales: Array<{
    month: string;
    label: string;
    sales_paise: number;
    collected_paise: number;
    expenses_paise: number;
    bills: number;
  }> = [];

  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const monthKey = `${y}-${m}`;
    const label = dt.toLocaleDateString('en-IN', { month: 'short' });
    const bounds = getMonthBounds(`${monthKey}-01`);

    const s = db
      .prepare(
        `SELECT COALESCE(SUM(total_paise), 0) as sales, COUNT(*) as bills
         FROM invoices WHERE invoice_date BETWEEN ? AND ?`,
      )
      .get(bounds.start, bounds.end) as { sales: number; bills: number };

    const p = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) as collected
         FROM payments WHERE payment_date BETWEEN ? AND ?`,
      )
      .get(bounds.start, bounds.end) as { collected: number };

    const e = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) as exp
         FROM expenses WHERE expense_date BETWEEN ? AND ?`,
      )
      .get(bounds.start, bounds.end) as { exp: number };

    monthlySales.push({
      month: monthKey,
      label,
      sales_paise: s.sales,
      collected_paise: p.collected,
      expenses_paise: e.exp,
      bills: s.bills,
    });
  }

  const methodRows = db
    .prepare(
      `SELECT method, COALESCE(SUM(amount_paise), 0) as amount_paise, COUNT(*) as count
       FROM payments
       WHERE payment_date BETWEEN ? AND ?
       GROUP BY method`,
    )
    .all(monthBounds.start, monthBounds.end) as Array<{
    method: 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';
    amount_paise: number;
    count: number;
  }>;

  const allMethods: Array<'Cash' | 'UPI' | 'Card' | 'Bank Transfer'> = [
    'Cash',
    'UPI',
    'Card',
    'Bank Transfer',
  ];
  const paymentSummary = allMethods.map((method) => {
    const found = methodRows.find((r) => r.method === method);
    return {
      method,
      amount_paise: found?.amount_paise || 0,
      count: found?.count || 0,
    };
  });

  res.json({
    summary: {
      today_sales_paise: todayInv.sales,
      today_collected_paise: todayPaid.collected,
      today_bills_count: todayInv.bills,
      total_customers: totalCustomers.count,
      month_revenue_paise: monthInv.revenue,
      month_collected_paise: monthPaid.collected,
      today_expenses_paise: todayExp.total,
      month_expenses_paise: monthExp.total,
      pending_balance_paise: pendingBalance.balance,
    },
    recent_invoices: recentInvoices,
    recent_customers: recentCustomers,
    monthly_sales: monthlySales,
    payment_summary: paymentSummary,
  });
});

/* ---------------- SERVICES ---------------- */
apiRouter.get('/services', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (search) {
    conditions.push('(name LIKE ? OR description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (category && category !== 'All') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (status && status !== 'All') {
    conditions.push('status = ?');
    params.push(status);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM services ${where} ORDER BY category ASC, name ASC`)
    .all(...params);
  res.json(rows);
});

apiRouter.post('/services', (req, res) => {
  const parsed = serviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO services (name, category, description, price_paise, status)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      parsed.data.name,
      parsed.data.category,
      parsed.data.description,
      parsed.data.price_paise,
      parsed.data.status,
    );

  const created = db.prepare('SELECT * FROM services WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

apiRouter.put('/services/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid service ID' });
    return;
  }

  const parsed = serviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const existing = db.prepare('SELECT id FROM services WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Service not found' });
    return;
  }

  db.prepare(
    `UPDATE services
     SET name = ?, category = ?, description = ?, price_paise = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    parsed.data.name,
    parsed.data.category,
    parsed.data.description,
    parsed.data.price_paise,
    parsed.data.status,
    id,
  );

  const updated = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  res.json(updated);
});

apiRouter.delete('/services/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid service ID' });
    return;
  }
  const result = db.prepare('DELETE FROM services WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Service not found' });
    return;
  }
  res.json({ ok: true });
});

/* ---------------- CUSTOMERS ---------------- */
apiRouter.get('/customers', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (search) {
    conditions.push('(c.name LIKE ? OR c.phone LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT c.*,
              COUNT(i.id) as bill_count,
              COALESCE(SUM(i.total_paise), 0) as total_spent_paise
       FROM customers c
       LEFT JOIN invoices i ON i.customer_id = c.id
       ${where}
       GROUP BY c.id
       ORDER BY c.name ASC`,
    )
    .all(...params);
  res.json(rows);
});

apiRouter.get('/customers/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid customer ID' });
    return;
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!customer) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }

  const invoices = db
    .prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY invoice_date DESC, id DESC')
    .all(id) as Invoice[];

  const totals = invoices.reduce(
    (acc, inv) => ({
      billed: acc.billed + inv.total_paise,
      paid: acc.paid + inv.amount_paid_paise,
      balance: acc.balance + inv.balance_paise,
    }),
    { billed: 0, paid: 0, balance: 0 },
  );

  res.json({
    ...customer,
    invoices: invoices.map(hydrateInvoice),
    total_billed_paise: totals.billed,
    total_paid_paise: totals.paid,
    total_balance_paise: totals.balance,
  });
});

apiRouter.post('/customers', (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const tenDigits = extractIndianMobileDigits(parsed.data.phone);
  if (!tenDigits) {
    res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number (starting with 6–9).',
    });
    return;
  }
  const storedPhone = toStoredIndianMobile(tenDigits) as string;

  const duplicate = db
    .prepare(
      'SELECT id, name FROM customers WHERE phone IN (?, ?, ?, ?)',
    )
    .get(storedPhone, tenDigits, `91${tenDigits}`, `0${tenDigits}`) as
    | { id: number; name: string }
    | undefined;
  if (duplicate) {
    res.status(409).json({
      error: `A customer with this mobile number already exists (${duplicate.name}).`,
    });
    return;
  }

  try {
    const info = db
      .prepare(
        `INSERT INTO customers (name, phone, email, address, notes)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        parsed.data.name,
        storedPhone,
        parsed.data.email,
        parsed.data.address,
        parsed.data.notes,
      );

    const created = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      res.status(409).json({ error: 'A customer with this mobile number already exists.' });
      return;
    }
    throw err;
  }
});

apiRouter.put('/customers/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid customer ID' });
    return;
  }

  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }

  const tenDigits = extractIndianMobileDigits(parsed.data.phone);
  if (!tenDigits) {
    res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number (starting with 6–9).',
    });
    return;
  }
  const storedPhone = toStoredIndianMobile(tenDigits) as string;

  const duplicate = db
    .prepare(
      'SELECT id, name FROM customers WHERE phone IN (?, ?, ?, ?) AND id != ?',
    )
    .get(storedPhone, tenDigits, `91${tenDigits}`, `0${tenDigits}`, id) as
    | { id: number; name: string }
    | undefined;
  if (duplicate) {
    res.status(409).json({
      error: `Another customer already uses this mobile number (${duplicate.name}).`,
    });
    return;
  }

  try {
    db.prepare(
      `UPDATE customers
       SET name = ?, phone = ?, email = ?, address = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      parsed.data.name,
      storedPhone,
      parsed.data.email,
      parsed.data.address,
      parsed.data.notes,
      id,
    );

    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    res.json(updated);
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      res.status(409).json({ error: 'Another customer already uses this mobile number.' });
      return;
    }
    throw err;
  }
});

apiRouter.delete('/customers/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid customer ID' });
    return;
  }
  const result = db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Customer not found' });
    return;
  }
  res.json({ ok: true });
});

/* ---------------- INVOICES ---------------- */
apiRouter.get('/invoices', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (search) {
    conditions.push('(invoice_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (status && status !== 'All') {
    conditions.push('payment_status = ?');
    params.push(status);
  }
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    conditions.push('invoice_date >= ?');
    params.push(from);
  }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    conditions.push('invoice_date <= ?');
    params.push(to);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM invoices ${where} ORDER BY invoice_date DESC, id DESC`)
    .all(...params) as Invoice[];

  res.json(rows.map(hydrateInvoice));
});

apiRouter.get('/invoices/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid invoice ID' });
    return;
  }

  const row = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as Invoice | undefined;
  if (!row) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  res.json(hydrateInvoice(row));
});

apiRouter.post('/invoices', (req, res) => {
  const parsed = createInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const data = parsed.data;

  const createTx = db.transaction(() => {
    // Always resolve authoritative service prices from SQLite — never trust client prices or totals
    const resolvedItems: Array<{
      service_id: number;
      service_name: string;
      category: string;
      quantity: number;
      unit_price_paise: number;
    }> = [];

    const findService = db.prepare(
      'SELECT id, name, category, price_paise, status FROM services WHERE id = ?',
    );

    for (const item of data.items) {
      if (!item.service_id) {
        throw new Error('BAD_REQUEST:Each bill item must reference a valid salon service.');
      }
      const svc = findService.get(item.service_id) as
        | { id: number; name: string; category: string; price_paise: number; status: string }
        | undefined;
      if (!svc) {
        throw new Error('BAD_REQUEST:One or more selected services no longer exist.');
      }
      if (svc.status !== 'active') {
        throw new Error(`BAD_REQUEST:Service "${svc.name}" is inactive and cannot be billed.`);
      }
      resolvedItems.push({
        service_id: svc.id,
        service_name: svc.name,
        category: svc.category,
        quantity: item.quantity,
        unit_price_paise: svc.price_paise,
      });
    }

    const calc = calculateBillTotals({
      items: resolvedItems,
      discount_paise: data.discount_paise,
      requested_status: data.payment_status,
      amount_paid_paise: data.amount_paid_paise,
    });

    if (data.discount_paise > calc.subtotal_paise) {
      throw new Error('BAD_REQUEST:Discount cannot exceed the subtotal amount.');
    }

    if (data.payment_status === 'Partial' && data.amount_paid_paise > calc.total_paise) {
      throw new Error('BAD_REQUEST:Amount paid cannot exceed the final total.');
    }

    // Use authoritative customer name/phone from SQLite when customer_id is provided
    let customerId: number | null = data.customer_id ?? null;
    let customerName = data.customer_name;
    let customerPhone = normalizePhone(data.customer_phone || '');

    if (customerId) {
      const cust = db
        .prepare('SELECT id, name, phone FROM customers WHERE id = ?')
        .get(customerId) as { id: number; name: string; phone: string } | undefined;
      if (!cust) {
        throw new Error('BAD_REQUEST:Selected customer record was not found.');
      }
      customerName = cust.name;
      customerPhone = cust.phone;
    }

    const invoiceNumber = generateNextInvoiceNumber(data.invoice_date);
    const invInfo = db
      .prepare(
        `INSERT INTO invoices (
          invoice_number, invoice_date, customer_id, customer_name, customer_phone,
          subtotal_paise, discount_paise, total_paise, amount_paid_paise, balance_paise,
          payment_method, payment_status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        invoiceNumber,
        data.invoice_date,
        customerId,
        customerName,
        customerPhone,
        calc.subtotal_paise,
        calc.discount_paise,
        calc.total_paise,
        calc.amount_paid_paise,
        calc.balance_paise,
        data.payment_method,
        calc.payment_status,
        data.notes,
      );

    const invoiceId = Number(invInfo.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO invoice_items (
        invoice_id, service_id, service_name, category, quantity, unit_price_paise, line_total_paise
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of resolvedItems) {
      insertItem.run(
        invoiceId,
        item.service_id,
        item.service_name,
        item.category,
        item.quantity,
        item.unit_price_paise,
        item.unit_price_paise * item.quantity,
      );
    }

    if (calc.amount_paid_paise > 0) {
      db.prepare(
        `INSERT INTO payments (invoice_id, amount_paise, method, payment_date, notes)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        invoiceId,
        calc.amount_paid_paise,
        data.payment_method,
        data.invoice_date,
        calc.payment_status === 'Paid' ? 'Full payment at billing' : 'Initial partial payment',
      );
    }

    return invoiceId;
  });

  try {
    const newId = createTx();
    const created = db.prepare('SELECT * FROM invoices WHERE id = ?').get(newId) as Invoice;
    res.status(201).json(hydrateInvoice(created));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save invoice.';
    res.status(400).json({ error: msg.replace(/^BAD_REQUEST:/, '') });
  }
});

apiRouter.put('/invoices/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid invoice ID' });
    return;
  }

  const parsed = updateInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const existing = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as Invoice | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  const updateTx = db.transaction(() => {
    const data = parsed.data;
    const currentItems = db
      .prepare('SELECT * FROM invoice_items WHERE invoice_id = ?')
      .all(id) as InvoiceItem[];

    let resolvedItems: Array<{
      service_id: number | null;
      service_name: string;
      category: string;
      quantity: number;
      unit_price_paise: number;
    }>;

    if (data.items) {
      const findService = db.prepare(
        'SELECT id, name, category, price_paise FROM services WHERE id = ?',
      );
      resolvedItems = data.items.map((item) => {
        if (item.service_id) {
          const svc = findService.get(item.service_id) as
            | { id: number; name: string; category: string; price_paise: number }
            | undefined;
          if (svc) {
            return {
              service_id: svc.id,
              service_name: svc.name,
              category: svc.category,
              quantity: item.quantity,
              unit_price_paise: svc.price_paise,
            };
          }
        }
        // Fallback only for historical snapshot lines whose original service was deleted
        const prev = currentItems.find(
          (ci) =>
            ci.service_id === (item.service_id ?? null) &&
            ci.service_name === (item.service_name ?? ci.service_name),
        );
        if (!prev) {
          throw new Error('Each bill item must reference a valid salon service.');
        }
        return {
          service_id: prev.service_id,
          service_name: prev.service_name,
          category: prev.category,
          quantity: item.quantity,
          unit_price_paise: prev.unit_price_paise,
        };
      });
    } else {
      resolvedItems = currentItems.map((i) => ({
        service_id: i.service_id,
        service_name: i.service_name,
        category: i.category,
        quantity: i.quantity,
        unit_price_paise: i.unit_price_paise,
      }));
    }

    const subtotal = resolvedItems.reduce((sum, i) => sum + i.unit_price_paise * i.quantity, 0);
    const discount = data.discount_paise ?? existing.discount_paise;
    if (discount > subtotal) {
      throw new Error('Discount cannot exceed subtotal.');
    }

    const total = subtotal - discount;
    const paidSumRow = db
      .prepare('SELECT COALESCE(SUM(amount_paise), 0) as paid FROM payments WHERE invoice_id = ?')
      .get(id) as { paid: number };

    const amountPaid = Math.min(paidSumRow.paid, total);
    const balance = Math.max(0, total - amountPaid);
    const status = derivePaymentStatus(total, paidSumRow.paid);

    if (data.items) {
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id);
      const insertItem = db.prepare(
        `INSERT INTO invoice_items (
          invoice_id, service_id, service_name, category, quantity, unit_price_paise, line_total_paise
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const item of resolvedItems) {
        insertItem.run(
          id,
          item.service_id,
          item.service_name,
          item.category,
          item.quantity,
          item.unit_price_paise,
          item.unit_price_paise * item.quantity,
        );
      }
    }

    let customerId = data.customer_id !== undefined ? data.customer_id : existing.customer_id;
    let customerName = data.customer_name ?? existing.customer_name;
    let customerPhone =
      data.customer_phone !== undefined ? normalizePhone(data.customer_phone) : existing.customer_phone;
    if (customerId) {
      const cust = db
        .prepare('SELECT id, name, phone FROM customers WHERE id = ?')
        .get(customerId) as { id: number; name: string; phone: string } | undefined;
      if (cust) {
        customerName = cust.name;
        customerPhone = cust.phone;
      } else {
        customerId = null;
      }
    }

    db.prepare(
      `UPDATE invoices
       SET invoice_date = ?,
           customer_id = ?,
           customer_name = ?,
           customer_phone = ?,
           subtotal_paise = ?,
           discount_paise = ?,
           total_paise = ?,
           amount_paid_paise = ?,
           balance_paise = ?,
           payment_method = ?,
           payment_status = ?,
           notes = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      data.invoice_date ?? existing.invoice_date,
      customerId,
      customerName,
      customerPhone,
      subtotal,
      discount,
      total,
      amountPaid,
      balance,
      data.payment_method ?? existing.payment_method,
      status,
      data.notes !== undefined ? data.notes : existing.notes,
      id,
    );
  });

  try {
    updateTx();
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update invoice' });
    return;
  }

  const updated = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as Invoice;
  res.json(hydrateInvoice(updated));
});

/* ---------------- PAYMENTS ---------------- */
apiRouter.get('/payments', (req, res) => {
  const invoiceIdRaw = typeof req.query.invoice_id === 'string' ? req.query.invoice_id : '';
  if (invoiceIdRaw) {
    const invoiceId = parsePositiveId(invoiceIdRaw);
    if (!invoiceId) {
      res.status(400).json({ error: 'Invalid invoice_id' });
      return;
    }
    const rows = db
      .prepare(
        `SELECT p.*, i.invoice_number, i.customer_name
         FROM payments p
         JOIN invoices i ON i.id = p.invoice_id
         WHERE p.invoice_id = ?
         ORDER BY p.payment_date DESC, p.id DESC`,
      )
      .all(invoiceId);
    res.json(rows);
    return;
  }

  const rows = db
    .prepare(
      `SELECT p.*, i.invoice_number, i.customer_name
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT 200`,
    )
    .all();
  res.json(rows);
});

apiRouter.post('/payments', (req, res) => {
  const parsed = createPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const data = parsed.data;
  const headerKey =
    typeof req.headers['idempotency-key'] === 'string'
      ? req.headers['idempotency-key'].trim()
      : '';
  const idempotencyKey = (headerKey || data.idempotency_key || '').slice(0, 128) || null;

  const paymentTx = db.transaction(() => {
    if (idempotencyKey) {
      const existingPay = db
        .prepare('SELECT id, invoice_id FROM payments WHERE idempotency_key = ?')
        .get(idempotencyKey) as { id: number; invoice_id: number } | undefined;
      if (existingPay) {
        return {
          paymentId: existingPay.id,
          invoiceId: existingPay.invoice_id,
          deduplicated: true,
        };
      }
    }

    const invoice = db
      .prepare('SELECT * FROM invoices WHERE id = ?')
      .get(data.invoice_id) as Invoice | undefined;

    if (!invoice) {
      throw new Error('NOT_FOUND:Invoice not found.');
    }
    if (invoice.balance_paise <= 0) {
      throw new Error('BAD_REQUEST:This invoice is already fully paid.');
    }
    if (data.amount_paise > invoice.balance_paise) {
      throw new Error('BAD_REQUEST:Payment amount exceeds the remaining balance due.');
    }

    const payInfo = db
      .prepare(
        `INSERT INTO payments (invoice_id, amount_paise, method, payment_date, notes, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        data.invoice_id,
        data.amount_paise,
        data.method,
        data.payment_date,
        data.notes,
        idempotencyKey,
      );

    const newPaid = invoice.amount_paid_paise + data.amount_paise;
    const newBalance = Math.max(0, invoice.total_paise - newPaid);
    const newStatus = derivePaymentStatus(invoice.total_paise, newPaid);

    db.prepare(
      `UPDATE invoices
       SET amount_paid_paise = ?,
           balance_paise = ?,
           payment_status = ?,
           payment_method = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(newPaid, newBalance, newStatus, data.method, data.invoice_id);

    return {
      paymentId: Number(payInfo.lastInsertRowid),
      invoiceId: data.invoice_id,
      deduplicated: false,
    };
  });

  try {
    const result = paymentTx();
    const updatedInvoice = db
      .prepare('SELECT * FROM invoices WHERE id = ?')
      .get(result.invoiceId) as Invoice;
    res.status(result.deduplicated ? 200 : 201).json({
      invoice: hydrateInvoice(updatedInvoice),
      payment_id: result.paymentId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to record payment';
    if (msg.startsWith('NOT_FOUND:')) {
      res.status(404).json({ error: msg.slice('NOT_FOUND:'.length) });
      return;
    }
    res.status(400).json({ error: msg.replace(/^BAD_REQUEST:/, '') });
  }
});

/* ---------------- EXPENSES ---------------- */
apiRouter.get('/expenses', (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    conditions.push('expense_date >= ?');
    params.push(from);
  }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    conditions.push('expense_date <= ?');
    params.push(to);
  }
  if (category && category !== 'All') {
    conditions.push('category = ?');
    params.push(category);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM expenses ${where} ORDER BY expense_date DESC, id DESC`)
    .all(...params);

  res.json(rows);
});

apiRouter.post('/expenses', (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO expenses (title, category, amount_paise, expense_date, description)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      parsed.data.title,
      parsed.data.category,
      parsed.data.amount_paise,
      parsed.data.expense_date,
      parsed.data.description,
    );

  const created = db.prepare('SELECT * FROM expenses WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

apiRouter.put('/expenses/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid expense ID' });
    return;
  }

  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const existing = db.prepare('SELECT id FROM expenses WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }

  db.prepare(
    `UPDATE expenses
     SET title = ?, category = ?, amount_paise = ?, expense_date = ?, description = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    parsed.data.title,
    parsed.data.category,
    parsed.data.amount_paise,
    parsed.data.expense_date,
    parsed.data.description,
    id,
  );

  const updated = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
  res.json(updated);
});

apiRouter.delete('/expenses/:id', (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid expense ID' });
    return;
  }
  const result = db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Expense not found' });
    return;
  }
  res.json({ ok: true });
});

/* ---------------- REPORTS ---------------- */
apiRouter.get('/reports', (req, res) => {
  const today = getTodayISO();
  const defaultMonth = getMonthBounds(today);

  const from =
    typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
      ? req.query.from
      : defaultMonth.start;
  const to =
    typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
      ? req.query.to
      : today;

  const weekStart = getWeekStart(today);

  const dailySales = db
    .prepare('SELECT COALESCE(SUM(total_paise), 0) as total FROM invoices WHERE invoice_date = ?')
    .get(today) as { total: number };

  const weeklySales = db
    .prepare(
      'SELECT COALESCE(SUM(total_paise), 0) as total FROM invoices WHERE invoice_date BETWEEN ? AND ?',
    )
    .get(weekStart, today) as { total: number };

  const monthlySales = db
    .prepare(
      'SELECT COALESCE(SUM(total_paise), 0) as total FROM invoices WHERE invoice_date BETWEEN ? AND ?',
    )
    .get(defaultMonth.start, defaultMonth.end) as { total: number };

  const rangeSales = db
    .prepare(
      `SELECT COALESCE(SUM(total_paise), 0) as billed, COUNT(*) as count
       FROM invoices WHERE invoice_date BETWEEN ? AND ?`,
    )
    .get(from, to) as { billed: number; count: number };

  const rangePaid = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as paid
       FROM payments WHERE payment_date BETWEEN ? AND ?`,
    )
    .get(from, to) as { paid: number };

  const rangeExpenses = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as total
       FROM expenses WHERE expense_date BETWEEN ? AND ?`,
    )
    .get(from, to) as { total: number };

  const outstandingBalance = db
    .prepare('SELECT COALESCE(SUM(balance_paise), 0) as total FROM invoices WHERE balance_paise > 0')
    .get() as { total: number };

  const netIncome = rangePaid.paid - rangeExpenses.total;

  // Daily series across range
  const salesByDate = db
    .prepare(
      `SELECT invoice_date as date, COALESCE(SUM(total_paise), 0) as sales_paise
       FROM invoices WHERE invoice_date BETWEEN ? AND ?
       GROUP BY invoice_date`,
    )
    .all(from, to) as Array<{ date: string; sales_paise: number }>;

  const paidByDate = db
    .prepare(
      `SELECT payment_date as date, COALESCE(SUM(amount_paise), 0) as paid_paise
       FROM payments WHERE payment_date BETWEEN ? AND ?
       GROUP BY payment_date`,
    )
    .all(from, to) as Array<{ date: string; paid_paise: number }>;

  const expByDate = db
    .prepare(
      `SELECT expense_date as date, COALESCE(SUM(amount_paise), 0) as expenses_paise
       FROM expenses WHERE expense_date BETWEEN ? AND ?
       GROUP BY expense_date`,
    )
    .all(from, to) as Array<{ date: string; expenses_paise: number }>;

  const dateSet = new Set<string>([
    ...salesByDate.map((r) => r.date),
    ...paidByDate.map((r) => r.date),
    ...expByDate.map((r) => r.date),
  ]);
  const sortedDates = Array.from(dateSet).sort();

  const dailySeries = sortedDates.map((date) => {
    const [y, m, d] = date.split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
    });
    return {
      date,
      label,
      sales_paise: salesByDate.find((r) => r.date === date)?.sales_paise || 0,
      paid_paise: paidByDate.find((r) => r.date === date)?.paid_paise || 0,
      expenses_paise: expByDate.find((r) => r.date === date)?.expenses_paise || 0,
    };
  });

  const popularServices = db
    .prepare(
      `SELECT ii.service_name, ii.category,
              SUM(ii.quantity) as quantity,
              SUM(ii.line_total_paise) as revenue_paise
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.invoice_date BETWEEN ? AND ?
       GROUP BY ii.service_name, ii.category
       ORDER BY quantity DESC, revenue_paise DESC
       LIMIT 10`,
    )
    .all(from, to);

  const customerBilling = db
    .prepare(
      `SELECT customer_name, customer_phone,
              COUNT(*) as bill_count,
              COALESCE(SUM(total_paise), 0) as total_billed_paise,
              COALESCE(SUM(amount_paid_paise), 0) as total_paid_paise,
              COALESCE(SUM(balance_paise), 0) as balance_paise
       FROM invoices
       WHERE invoice_date BETWEEN ? AND ?
       GROUP BY customer_name, customer_phone
       ORDER BY total_billed_paise DESC
       LIMIT 25`,
    )
    .all(from, to);

  const salesRecords = db
    .prepare(
      `SELECT * FROM invoices WHERE invoice_date BETWEEN ? AND ? ORDER BY invoice_date DESC, id DESC`,
    )
    .all(from, to) as Invoice[];

  const expenseRecords = db
    .prepare(
      `SELECT * FROM expenses WHERE expense_date BETWEEN ? AND ? ORDER BY expense_date DESC, id DESC`,
    )
    .all(from, to);

  res.json({
    range: { from, to },
    summary: {
      daily_sales_paise: dailySales.total,
      weekly_sales_paise: weeklySales.total,
      monthly_sales_paise: monthlySales.total,
      range_billed_paise: rangeSales.billed,
      range_paid_revenue_paise: rangePaid.paid,
      range_expenses_paise: rangeExpenses.total,
      outstanding_payments_paise: outstandingBalance.total,
      net_income_paise: netIncome,
      invoice_count: rangeSales.count,
    },
    daily_series: dailySeries,
    popular_services: popularServices,
    customer_billing: customerBilling,
    sales_records: salesRecords,
    expense_records: expenseRecords,
  });
});

/* ---------------- SETTINGS ---------------- */
apiRouter.get('/settings', (_req, res) => {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  res.json(row);
});

apiRouter.put('/settings', (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: getValidationErrorMessage(parsed.error) });
    return;
  }

  const d = parsed.data;
  db.prepare(
    `UPDATE settings
     SET salon_name = ?,
         brand_tagline = ?,
         business_type = ?,
         services_tagline = ?,
         audience_tagline = ?,
         owner_name = ?,
         phone = ?,
         instagram = ?,
         address = ?,
         invoice_footer = ?,
         currency_code = ?,
         currency_symbol = ?,
         logo_data_url = ?,
         updated_at = datetime('now')
     WHERE id = 1`,
  ).run(
    d.salon_name,
    d.brand_tagline,
    d.business_type,
    d.services_tagline,
    d.audience_tagline,
    d.owner_name,
    d.phone,
    d.instagram,
    d.address,
    d.invoice_footer,
    d.currency_code,
    d.currency_symbol,
    d.logo_data_url,
  );

  const updated = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  res.json(updated);
});
