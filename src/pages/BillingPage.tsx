import {
  ArrowLeftRight,
  Minus,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  Customer,
  Invoice,
  PaymentMethod,
  PaymentStatus,
  SalonSettings,
  ServiceCategory,
  ServiceItem,
} from '../types';
import { customerService } from '../services/customer.service';
import { invoiceService } from '../services/invoice.service';
import { serviceCatalogService } from '../services/service.service';
import {
  calculateBillTotals,
  canonicalPhoneKey,
  extractIndianMobileDigits,
  formatCurrency,
  formatIndianMobile,
  fromPaise,
  getTodayISO,
  toPaise,
} from '../utils/billing';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';

interface BillingPageProps {
  settings: SalonSettings;
  editingInvoiceId?: number | null;
  onInvoiceSaved: (invoiceId: number, autoPrint?: boolean) => void;
  onCancelEdit: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

interface CartLine {
  service_id: number | null;
  service_name: string;
  category: string;
  unit_price_paise: number;
  quantity: number;
}

const CATEGORIES: Array<'All' | ServiceCategory> = ['All', 'Hair', 'Skin', 'Makeup', 'Nails'];
const METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card'];
const STATUSES: PaymentStatus[] = ['Paid', 'Partial', 'Unpaid'];

export function BillingPage({
  settings,
  editingInvoiceId,
  onInvoiceSaved,
  onCancelEdit,
  onSuccess,
  onError,
}: BillingPageProps) {
  const sym = settings.currency_symbol || '₹';

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  const [serviceSearch, setServiceSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<'All' | ServiceCategory>('All');

  // Two-step workflow: select/create customer first, then bill immediately
  const [step, setStep] = useState<'select-customer' | 'billing'>(
    editingInvoiceId ? 'billing' : 'select-customer',
  );
  const [invoiceDate, setInvoiceDate] = useState(getTodayISO());
  const [customerMode, setCustomerMode] = useState<'registered' | 'walkin'>('registered');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerQuery, setCustomerQuery] = useState('');
  const [walkinName, setWalkinName] = useState('Walk-in Customer');
  const [walkinPhone, setWalkinPhone] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountInput, setDiscountInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [partialPaidInput, setPartialPaidInput] = useState('0');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAutoPrint, setPendingAutoPrint] = useState(false);

  // Quick Create New Customer modal (only Name + Mobile Number)
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustError, setNewCustError] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const creatingCustomerRef = useRef(false);
  const newCustNameInputRef = useRef<HTMLInputElement | null>(null);

  const [editingNumber, setEditingNumber] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [svcList, custList] = await Promise.all([
          serviceCatalogService.list({ status: 'active' }),
          customerService.list(),
        ]);
        setServices(svcList);
        setCustomers(custList);

        if (editingInvoiceId) {
          const inv = await invoiceService.getById(editingInvoiceId);
          setEditingNumber(inv.invoice_number);
          setInvoiceDate(inv.invoice_date);
          if (inv.customer_id) {
            const match = custList.find((c) => c.id === inv.customer_id) || null;
            if (match) {
              setCustomerMode('registered');
              setSelectedCustomer(match);
            } else {
              setCustomerMode('walkin');
              setWalkinName(inv.customer_name);
              setWalkinPhone(inv.customer_phone);
            }
          } else {
            setCustomerMode('walkin');
            setWalkinName(inv.customer_name);
            setWalkinPhone(inv.customer_phone);
          }
          setCart(
            (inv.items || []).map((i) => ({
              service_id: i.service_id,
              service_name: i.service_name,
              category: i.category,
              unit_price_paise: i.unit_price_paise,
              quantity: i.quantity,
            })),
          );
          setDiscountInput(String(fromPaise(inv.discount_paise)));
          setPaymentMethod(inv.payment_method === 'Bank Transfer' ? 'UPI' : inv.payment_method);
          setPaymentStatus(inv.payment_status);
          setPartialPaidInput(String(fromPaise(inv.amount_paid_paise)));
          setNotes(inv.notes || '');
          setStep('billing');
        } else {
          setEditingNumber(null);
        }
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Unable to load billing data.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [editingInvoiceId]);

  useEffect(() => {
    if (addCustomerOpen) {
      const timer = window.setTimeout(() => {
        newCustNameInputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [addCustomerOpen]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (activeCategory !== 'All' && s.category !== activeCategory) return false;
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, serviceSearch, activeCategory]);

  const filteredCustomers = useMemo(() => {
    const raw = customerQuery.trim();
    if (!raw) return customers.slice(0, 12);
    const qLower = raw.toLowerCase();
    const qDigits = raw.replace(/\D/g, '');
    return customers.filter((c) => {
      const nameMatch = c.name.toLowerCase().includes(qLower);
      const phoneMatch =
        c.phone.toLowerCase().includes(qLower) ||
        (qDigits.length > 0 && c.phone.replace(/\D/g, '').includes(qDigits));
      return nameMatch || phoneMatch;
    });
  }, [customers, customerQuery]);

  const discountPaise = Math.max(0, toPaise(discountInput || '0'));
  const partialPaidPaise = Math.max(0, toPaise(partialPaidInput || '0'));

  const totals = useMemo(
    () =>
      calculateBillTotals({
        items: cart,
        discount_paise: discountPaise,
        requested_status: paymentStatus,
        amount_paid_paise: partialPaidPaise,
      }),
    [cart, discountPaise, paymentStatus, partialPaidPaise],
  );

  const openNewCustomerModal = () => {
    const trimmedQuery = customerQuery.trim();
    const looksLikeDigits = /^[\d\s+\-()]+$/.test(trimmedQuery) && trimmedQuery.replace(/\D/g, '').length >= 3;
    setNewCustName(trimmedQuery && !looksLikeDigits ? trimmedQuery : '');
    setNewCustPhone(looksLikeDigits ? trimmedQuery.replace(/[^\d+]/g, '') : '');
    setNewCustError('');
    setAddCustomerOpen(true);
  };

  const closeNewCustomerModal = () => {
    if (creatingCustomer) return;
    setAddCustomerOpen(false);
    setNewCustError('');
  };

  const selectExistingCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setCustomerMode('registered');
    setCustomerQuery('');
    setStep('billing');
  };

  const startWalkinBill = () => {
    setSelectedCustomer(null);
    setCustomerMode('walkin');
    setWalkinName('Walk-in Customer');
    setWalkinPhone('');
    setStep('billing');
  };

  const handleQuickAddCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (creatingCustomerRef.current) return;

    const trimmedName = newCustName.trim();
    const trimmedPhone = newCustPhone.trim();

    if (!trimmedName) {
      setNewCustError('Customer name is required.');
      return;
    }
    if (!trimmedPhone) {
      setNewCustError('Mobile number is required.');
      return;
    }

    const tenDigits = extractIndianMobileDigits(trimmedPhone);
    if (!tenDigits) {
      setNewCustError('Enter a valid 10-digit Indian mobile number (starting with 6–9).');
      return;
    }

    const existingDuplicate = customers.find((c) => canonicalPhoneKey(c.phone) === tenDigits);
    if (existingDuplicate) {
      setNewCustError(
        `A customer with this mobile number already exists (${existingDuplicate.name}).`,
      );
      return;
    }

    creatingCustomerRef.current = true;
    setCreatingCustomer(true);
    setNewCustError('');
    try {
      const created = await customerService.create({
        name: trimmedName,
        phone: tenDigits,
      });

      setCustomers((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setSelectedCustomer(created);
      setCustomerMode('registered');
      setCustomerQuery('');
      setNewCustName('');
      setNewCustPhone('');
      setNewCustError('');
      setAddCustomerOpen(false);
      setStep('billing');
      onSuccess(`Customer "${created.name}" created. Ready to bill.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create customer.';
      setNewCustError(msg);
      onError(msg);
    } finally {
      creatingCustomerRef.current = false;
      setCreatingCustomer(false);
    }
  };

  const addServiceToCart = (svc: ServiceItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.service_id === svc.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          service_id: svc.id,
          service_name: svc.name,
          category: svc.category,
          unit_price_paise: svc.price_paise,
          quantity: 1,
        },
      ];
    });
  };

  const updateQty = (index: number, delta: number) => {
    setCart((prev) => {
      const next = [...prev];
      const newQty = next[index].quantity + delta;
      if (newQty <= 0) next.splice(index, 1);
      else next[index] = { ...next[index], quantity: newQty };
      return next;
    });
  };

  const removeLine = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const clearBill = () => {
    setCart([]);
    setDiscountInput('0');
    setPartialPaidInput('0');
    setPaymentStatus('Paid');
    setPaymentMethod('UPI');
    setNotes('');
  };

  const requestSaveConfirmation = (autoPrint: boolean) => {
    if (cart.length === 0) {
      onError('Please add at least one service to the bill.');
      return;
    }
    if (discountPaise > totals.subtotal_paise) {
      onError('Discount cannot exceed the subtotal.');
      return;
    }
    if (!editingInvoiceId && paymentStatus === 'Partial' && partialPaidPaise > totals.total_paise) {
      onError('Amount received cannot exceed the total amount.');
      return;
    }
    setPendingAutoPrint(autoPrint);
    setConfirmOpen(true);
  };

  const confirmAndSaveBill = async () => {
    if (savingRef.current) return;

    const customerName =
      customerMode === 'registered' && selectedCustomer
        ? selectedCustomer.name
        : walkinName.trim() || 'Walk-in Customer';
    const customerPhone =
      customerMode === 'registered' && selectedCustomer
        ? selectedCustomer.phone
        : walkinPhone.trim();
    const customerId = customerMode === 'registered' && selectedCustomer ? selectedCustomer.id : null;

    savingRef.current = true;
    setSaving(true);
    try {
      const payload = {
        invoice_date: invoiceDate,
        customer_id: customerId,
        customer_name: customerName,
        customer_phone: customerPhone,
        items: cart.map((i) => ({
          service_id: i.service_id,
          quantity: i.quantity,
        })),
        discount_paise: discountPaise,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        amount_paid_paise:
          paymentStatus === 'Partial'
            ? partialPaidPaise
            : paymentStatus === 'Paid'
              ? totals.total_paise
              : 0,
        notes: notes.trim(),
      };

      const saved = editingInvoiceId
        ? await invoiceService.update(editingInvoiceId, {
            invoice_date: payload.invoice_date,
            customer_id: payload.customer_id,
            customer_name: payload.customer_name,
            customer_phone: payload.customer_phone,
            items: payload.items,
            discount_paise: payload.discount_paise,
            payment_method: payload.payment_method,
            notes: payload.notes,
          })
        : await invoiceService.create(payload);

      setConfirmOpen(false);
      onSuccess(
        editingInvoiceId
          ? `Updated invoice ${saved.invoice_number}.`
          : `Saved invoice ${saved.invoice_number}.`,
      );
      onInvoiceSaved(saved.id, pendingAutoPrint);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save bill.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-9 w-48 rounded bg-[#EAE5E2]" />
        <div className="h-80 rounded-xl bg-white border border-[#EAE5E2]" />
      </div>
    );
  }

  const activeCustomerName =
    customerMode === 'registered' && selectedCustomer
      ? selectedCustomer.name
      : walkinName.trim() || 'Walk-in Customer';
  const activeCustomerPhone =
    customerMode === 'registered' && selectedCustomer
      ? selectedCustomer.phone
      : walkinPhone.trim();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
            {editingNumber ? `Edit Bill · ${editingNumber}` : 'New Bill'}
          </h1>
          <p className="text-sm text-[#78716C] mt-0.5">
            {step === 'select-customer'
              ? 'Search for an existing customer or create a new one to start billing.'
              : 'Add salon services, review totals, and save or print the invoice.'}
          </p>
        </div>
        {editingInvoiceId && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="px-4 py-2 text-sm text-[#57534E] border border-[#EAE5E2] rounded-lg hover:bg-white whitespace-nowrap"
          >
            Cancel Editing
          </button>
        )}
      </div>

      {/* STEP 1: Select existing customer or create a new one */}
      {step === 'select-customer' ? (
        <section className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="Search customer by name or mobile number..."
                aria-label="Search customer by name or mobile number"
                autoFocus
                className="w-full pl-10 pr-4 py-3 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
              />
            </div>
            <button
              type="button"
              onClick={openNewCustomerModal}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              New Customer
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#78716C]">
                {customerQuery.trim() ? 'Matching Customers' : 'Existing Customers'}
              </h2>
              <span className="text-xs text-[#78716C]">
                {filteredCustomers.length}{' '}
                {filteredCustomers.length === 1 ? 'customer' : 'customers'}
              </span>
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-lg border border-dashed border-[#EAE5E2] bg-[#F9F7F6] space-y-3">
                <p className="text-sm text-[#57534E]">
                  No customer found matching &ldquo;{customerQuery.trim()}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={openNewCustomerModal}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  Create New Customer
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectExistingCustomer(c)}
                    className="group text-left p-4 rounded-xl bg-[#F9F7F6] border border-[#EAE5E2] hover:border-[#C58D87] hover:bg-[#FDF9F8] transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#292524] truncate group-hover:text-[#9F635D]">
                        {c.name}
                      </span>
                      <span className="text-[11px] font-medium text-[#C58D87] shrink-0">
                        Select →
                      </span>
                    </div>
                    <p className="text-xs text-[#57534E] font-mono tabular-nums inline-flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-[#B58B62]" />
                      {formatIndianMobile(c.phone)}
                    </p>
                    {typeof c.bill_count === 'number' && c.bill_count > 0 && (
                      <p className="text-[11px] text-[#78716C]">
                        {c.bill_count} {c.bill_count === 1 ? 'visit' : 'visits'}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#EAE5E2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#78716C]">
              Quick billing without saving a customer record?
            </p>
            <button
              type="button"
              onClick={startWalkinBill}
              className="text-xs font-medium text-[#57534E] hover:text-[#292524] px-3.5 py-2 rounded-lg border border-[#EAE5E2] hover:bg-[#F9F7F6] transition-colors whitespace-nowrap"
            >
              Continue as Walk-in Customer
            </button>
          </div>
        </section>
      ) : (
        /* STEP 2: Active Billing Interface */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT SIDE: Customer Info & Service Selection */}
          <div className="xl:col-span-7 space-y-5">
            {/* Customer Information */}
            <section className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#F7EEEC] border border-[#C58D87]/40 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-[#C58D87]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
                      Customer Information
                    </p>
                    <h2 className="text-base font-semibold text-[#292524] truncate">
                      {activeCustomerName}
                    </h2>
                    {customerMode === 'registered' && selectedCustomer ? (
                      <p className="text-xs text-[#57534E] font-mono tabular-nums mt-0.5">
                        {formatIndianMobile(selectedCustomer.phone)}
                      </p>
                    ) : (
                      <p className="text-xs text-[#78716C] mt-0.5">Walk-in Customer</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('select-customer')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#EAE5E2] bg-white hover:bg-[#F9F7F6] text-xs font-medium text-[#57534E] hover:text-[#292524] whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Change Customer
                </button>
              </div>

              {customerMode === 'walkin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-[#EAE5E2]">
                  <div>
                    <label
                      htmlFor="walkin-name"
                      className="block text-xs font-medium text-[#57534E] mb-1"
                    >
                      Customer Name
                    </label>
                    <input
                      id="walkin-name"
                      type="text"
                      value={walkinName}
                      onChange={(e) => setWalkinName(e.target.value)}
                      placeholder="Walk-in Customer"
                      className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="walkin-phone"
                      className="block text-xs font-medium text-[#57534E] mb-1"
                    >
                      Mobile Number (Optional)
                    </label>
                    <input
                      id="walkin-phone"
                      type="tel"
                      value={walkinPhone}
                      onChange={(e) => setWalkinPhone(e.target.value)}
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] font-mono focus:outline-none focus:border-[#C58D87]"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Service Selection */}
            <section className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-[#292524]">
                  Select Services
                </h2>
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search services..."
                    aria-label="Search services"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activeCategory === cat
                        ? 'bg-[#C58D87] text-white'
                        : 'bg-[#F9F7F6] text-[#57534E] border border-[#EAE5E2] hover:text-[#292524]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredServices.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#78716C]">
                  No active services found in this category.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {filteredServices.map((svc) => {
                    const inCart = cart.find((i) => i.service_id === svc.id);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => addServiceToCart(svc)}
                        className={`text-left p-3.5 rounded-lg border transition-colors flex flex-col justify-between gap-2 min-h-[78px] ${
                          inCart
                            ? 'bg-[#F7EEEC] border-[#C58D87]'
                            : 'bg-[#F9F7F6] border-[#EAE5E2] hover:border-[#C58D87]/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-medium text-[#292524] leading-snug">
                            {svc.name}
                          </span>
                          {inCart && (
                            <span className="text-xs font-mono font-semibold text-[#C58D87] shrink-0">
                              ×{inCart.quantity}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#78716C]">{svc.category}</span>
                          <span className="font-mono font-medium text-[#292524] tabular-nums">
                            {formatCurrency(svc.price_paise, sym)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT SIDE: Selected Services & Payment Summary */}
          <aside className="xl:col-span-5 rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5 space-y-5 xl:sticky xl:top-6">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EAE5E2]">
              <h2 className="font-display text-xl font-semibold text-[#292524]">Bill Summary</h2>
              <input
                id="bill-date"
                aria-label="Invoice date"
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2] text-xs text-[#292524] focus:outline-none focus:border-[#C58D87]"
              />
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#78716C] border border-dashed border-[#EAE5E2] rounded-lg">
                Select services on the left to add them to this bill.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {cart.map((item, idx) => (
                  <div
                    key={`${item.service_id ?? 'custom'}-${idx}`}
                    className="p-3 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#292524] truncate">
                          {item.service_name}
                        </p>
                        <p className="text-xs text-[#78716C]">{item.category}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        aria-label={`Remove ${item.service_name}`}
                        className="text-[#78716C] hover:text-[#DC2626] p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="inline-flex items-center bg-white border border-[#EAE5E2] rounded-md overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateQty(idx, -1)}
                          aria-label={`Decrease quantity for ${item.service_name}`}
                          className="px-2 py-1 text-[#57534E] hover:bg-[#F9F7F6]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 py-1 text-xs font-mono text-[#292524] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(idx, 1)}
                          aria-label={`Increase quantity for ${item.service_name}`}
                          className="px-2 py-1 text-[#57534E] hover:bg-[#F9F7F6]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono text-[#78716C] tabular-nums">
                          {formatCurrency(item.unit_price_paise, sym)} each
                        </span>
                        <span className="font-mono text-sm font-medium text-[#292524] tabular-nums w-20 text-right">
                          {formatCurrency(item.unit_price_paise * item.quantity, sym)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Totals */}
            <div className="space-y-2.5 pt-3 border-t border-[#EAE5E2] text-sm">
              <div className="flex items-center justify-between text-[#57534E]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-[#292524]">
                  {formatCurrency(totals.subtotal_paise, sym)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="bill-discount" className="text-[#57534E]">
                  Discount ({sym})
                </label>
                <input
                  id="bill-discount"
                  type="number"
                  min="0"
                  step="1"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="w-28 px-3 py-1.5 text-right rounded-lg bg-white border border-[#EAE5E2] text-[#292524] font-mono text-sm tabular-nums focus:outline-none focus:border-[#C58D87]"
                />
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[#C58D87]/50 text-lg font-semibold">
                <span className="text-[#292524]">Total Amount</span>
                <span className="font-mono text-[#292524] tabular-nums">
                  {formatCurrency(totals.total_paise, sym)}
                </span>
              </div>
            </div>

            {/* Payment Method & Status */}
            <div className="space-y-3.5 pt-3 border-t border-[#EAE5E2]">
              <div>
                <span className="block text-xs font-medium text-[#57534E] mb-1.5">
                  Payment Method
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                        paymentMethod === m
                          ? 'bg-[#C58D87] text-white border-[#C58D87]'
                          : 'bg-white text-[#57534E] border-[#EAE5E2] hover:bg-[#F9F7F6]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {!editingInvoiceId && (
                <div>
                  <span className="block text-xs font-medium text-[#57534E] mb-1.5">
                    Payment Status
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {STATUSES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setPaymentStatus(s);
                          if (s === 'Partial' && partialPaidPaise === 0) {
                            setPartialPaidInput(
                              String(Math.round(fromPaise(totals.total_paise) / 2)),
                            );
                          }
                        }}
                        className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                          paymentStatus === s
                            ? 'bg-[#292524] text-white border-[#292524]'
                            : 'bg-white text-[#57534E] border-[#EAE5E2] hover:bg-[#F9F7F6]'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!editingInvoiceId && paymentStatus === 'Partial' && (
                <div className="p-3.5 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2] space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="partial-paid" className="text-xs font-medium text-[#292524]">
                      Amount Received ({sym})
                    </label>
                    <input
                      id="partial-paid"
                      type="number"
                      min="0"
                      max={fromPaise(totals.total_paise)}
                      step="1"
                      value={partialPaidInput}
                      onChange={(e) => setPartialPaidInput(e.target.value)}
                      className="w-28 px-3 py-1.5 text-right rounded-md bg-white border border-[#EAE5E2] text-[#292524] font-mono text-sm tabular-nums focus:outline-none focus:border-[#C58D87]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#78716C]">Balance</span>
                    <span className="font-mono font-semibold text-[#B58B62] tabular-nums">
                      {formatCurrency(totals.balance_paise, sym)}
                    </span>
                  </div>
                </div>
              )}

              {!editingInvoiceId && paymentStatus !== 'Partial' && (
                <div className="flex items-center justify-between text-xs text-[#78716C] px-1">
                  <span>
                    Amount Received:{' '}
                    <strong className="font-mono text-[#16A34A] tabular-nums">
                      {formatCurrency(totals.amount_paid_paise, sym)}
                    </strong>
                  </span>
                  <span>
                    Balance:{' '}
                    <strong className="font-mono text-[#292524] tabular-nums">
                      {formatCurrency(totals.balance_paise, sym)}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            {/* Action buttons: Clear Bill, Save Bill, Save & Print */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving || cart.length === 0}
                  onClick={() => requestSaveConfirmation(false)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#292524] hover:bg-[#1C1917] text-white text-sm font-medium transition-colors disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {editingInvoiceId ? 'Update Bill' : 'Save Bill'}
                </button>
                <button
                  type="button"
                  disabled={saving || cart.length === 0}
                  onClick={() => requestSaveConfirmation(true)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  Save &amp; Print
                </button>
              </div>
              <button
                type="button"
                disabled={saving || (cart.length === 0 && discountPaise === 0)}
                onClick={clearBill}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-[#EAE5E2] text-[#57534E] hover:text-[#292524] hover:bg-[#F9F7F6] text-xs font-medium transition-colors disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear Bill
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Confirmation before saving */}
      <ConfirmDialog
        open={confirmOpen}
        title={
          editingInvoiceId
            ? 'Confirm Bill Update'
            : pendingAutoPrint
              ? 'Confirm, Save & Print'
              : 'Confirm & Save Bill'
        }
        tone="primary"
        confirmLabel={
          editingInvoiceId
            ? 'Yes, Update Bill'
            : pendingAutoPrint
              ? 'Yes, Save & Print'
              : 'Yes, Save Bill'
        }
        loading={saving}
        description={`Save bill for ${activeCustomerName} totaling ${formatCurrency(totals.total_paise, sym)} (${paymentStatus} · ${paymentMethod})? Amount received: ${formatCurrency(totals.amount_paid_paise, sym)}. Balance: ${formatCurrency(totals.balance_paise, sym)}.`}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmAndSaveBill()}
      />

      {/* Quick Create New Customer Modal (Name & Mobile Number only) */}
      <Modal
        open={addCustomerOpen}
        title="Create New Customer"
        onClose={closeNewCustomerModal}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleQuickAddCustomer(e)} noValidate className="space-y-4">
          {newCustError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#DC2626]"
            >
              {newCustError}
            </div>
          )}
          <div>
            <label
              htmlFor="quick-cust-name"
              className="block text-sm font-medium text-[#292524] mb-1.5"
            >
              Customer Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              ref={newCustNameInputRef}
              id="quick-cust-name"
              type="text"
              value={newCustName}
              onChange={(e) => {
                setNewCustName(e.target.value);
                if (newCustError) setNewCustError('');
              }}
              placeholder="e.g. Priya Menon"
              disabled={creatingCustomer}
              autoComplete="name"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87] disabled:bg-[#F9F7F6]"
            />
          </div>
          <div>
            <label
              htmlFor="quick-cust-phone"
              className="block text-sm font-medium text-[#292524] mb-1.5"
            >
              Mobile Number <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="quick-cust-phone"
              type="tel"
              inputMode="numeric"
              value={newCustPhone}
              onChange={(e) => {
                setNewCustPhone(e.target.value);
                if (newCustError) setNewCustError('');
              }}
              placeholder="10-digit mobile number"
              disabled={creatingCustomer}
              autoComplete="tel"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] font-mono placeholder:text-[#A8A29E] placeholder:font-sans focus:outline-none focus:border-[#C58D87] disabled:bg-[#F9F7F6]"
            />
            <p className="text-[11px] text-[#78716C] mt-1">
              Enter a valid 10-digit Indian mobile number (e.g. 9876543210).
            </p>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={creatingCustomer}
              onClick={closeNewCustomerModal}
              className="px-4 py-2 text-sm text-[#57534E] border border-[#EAE5E2] rounded-lg hover:bg-[#F9F7F6] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingCustomer}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C58D87] hover:bg-[#B67B75] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {creatingCustomer ? 'Saving...' : 'Save & Continue to Bill'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
