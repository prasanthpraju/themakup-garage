import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Expense, ExpenseCategory, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDisplayDate, fromPaise, getTodayISO, toPaise } from '../utils/billing';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';

interface ExpensesPageProps {
  settings: SalonSettings;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const UI_CATEGORIES: ExpenseCategory[] = ['Rent', 'Electricity', 'Products', 'Other'];

export function ExpensesPage({ settings, onSuccess, onError }: ExpensesPageProps) {
  const sym = settings.currency_symbol || '₹';
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Products');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayISO());

  const fetchExpenses = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const res = await apiRequest<Expense[]>(`/api/expenses?${qs.toString()}`);
      setExpenses(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load expenses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchExpenses();
  }, [fromDate, toDate]);

  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount_paise, 0);

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setCategory('Products');
    setAmount('');
    setExpenseDate(getTodayISO());
    setModalOpen(true);
  };

  const openEdit = (exp: Expense) => {
    setEditing(exp);
    setTitle(exp.title);
    setCategory(UI_CATEGORIES.includes(exp.category) ? exp.category : 'Other');
    setAmount(String(fromPaise(exp.amount_paise)));
    setExpenseDate(exp.expense_date);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const amountPaise = toPaise(amount);
    if (!title.trim()) {
      onError('Expense name is required.');
      return;
    }
    if (amountPaise <= 0) {
      onError('Please enter an amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        category,
        amount_paise: amountPaise,
        expense_date: expenseDate,
        description: editing?.description || '',
      };
      if (editing) {
        await apiRequest(`/api/expenses/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onSuccess('Expense updated.');
      } else {
        await apiRequest('/api/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSuccess('Expense added.');
      }
      setModalOpen(false);
      await fetchExpenses();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/expenses/${deleteTarget.id}`, { method: 'DELETE' });
      onSuccess(`Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await fetchExpenses();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete expense.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
            Expenses
          </h1>
          <p className="text-sm text-[#78716C] mt-0.5 tabular-nums">
            Total shown:{' '}
            <span className="font-mono font-semibold text-[#292524]">
              {formatCurrency(totalExpenses, sym)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      {/* Date Filters */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-4 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 text-xs text-[#78716C]">
          <label htmlFor="exp-from">From</label>
          <input
            id="exp-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-[#78716C]">
          <label htmlFor="exp-to">To</label>
          <input
            id="exp-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
          />
        </div>
        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className="text-xs font-medium text-[#C58D87] hover:underline"
          >
            Clear dates
          </button>
        )}
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 rounded bg-[#F9F7F6]" />
            ))}
          </div>
        ) : expenses.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-[#292524] font-medium">No expenses recorded for this range.</p>
            <button
              type="button"
              onClick={openAdd}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C58D87] text-white"
            >
              Add First Expense
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#78716C] border-b border-[#EAE5E2] bg-[#F9F7F6]">
                  <th className="py-3 px-6 font-medium">Expense Name</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((exp) => (
                  <tr
                    key={exp.id}
                    className="border-b border-[#EAE5E2] last:border-b-0 hover:bg-[#F9F7F6]/70 transition-colors"
                  >
                    <td className="py-3 px-6 font-medium text-[#292524]">{exp.title}</td>
                    <td className="py-3 px-4 text-[#57534E]">{exp.category}</td>
                    <td className="py-3 px-4 text-[#78716C] tabular-nums whitespace-nowrap">
                      {formatDisplayDate(exp.expense_date)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-[#292524] tabular-nums">
                      {formatCurrency(exp.amount_paise, sym)}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(exp)}
                          aria-label={`Edit ${exp.title}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F9F7F6]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          aria-label={`Delete ${exp.title}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Expense' : 'Add Expense'}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="exp-title" className="block text-sm font-medium text-[#292524] mb-1.5">
              Expense Name
            </label>
            <input
              id="exp-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g. Hair serum restock"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="exp-cat" className="block text-sm font-medium text-[#292524] mb-1.5">
                Category
              </label>
              <select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
              >
                {UI_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exp-amount" className="block text-sm font-medium text-[#292524] mb-1.5">
                Amount ({sym})
              </label>
              <input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                placeholder="1200"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] font-mono tabular-nums focus:outline-none focus:border-[#C58D87]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="exp-date" className="block text-sm font-medium text-[#292524] mb-1.5">
              Date
            </label>
            <input
              id="exp-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm text-[#57534E] border border-[#EAE5E2] rounded-lg hover:bg-[#F9F7F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C58D87] hover:bg-[#B67B75] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}" (${formatCurrency(deleteTarget.amount_paise, sym)})?`
            : ''
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
