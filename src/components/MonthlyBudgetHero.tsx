import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Mic,
  Minus,
  PiggyBank,
  Plus,
  Wallet,
} from 'lucide-react';
import {
  AppLanguage,
  AppSettings,
  BankAccount,
  CaixinhaBox,
  CaixinhaMovement,
  CategoryRow,
  CreditCardAccount,
  CreditCardPurchase,
  MatrixTotals,
  RecurringBill,
  TransactionEntry,
} from '../types/finance';
import {
  computeMonthlyBudgetForecast,
  computeUpcomingCashflowAlerts,
  formatBRL,
  shiftYearMonth,
} from '../utils/financeEngine';
import { getMonthNamesFull, getMonthNamesShort } from '../utils/i18n';

interface MonthlyBudgetHeroProps {
  rows: CategoryRow[];
  entries: TransactionEntry[];
  accounts: BankAccount[];
  recurringBills: RecurringBill[];
  creditCards: CreditCardAccount[];
  cardPurchases: CreditCardPurchase[];
  paidCardInvoices: Record<string, boolean>;
  caixinhas?: CaixinhaBox[];
  caixinhaMovements?: CaixinhaMovement[];
  migratedLegacySavingsRowIds?: string[];
  totals: MatrixTotals;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onFocusRecurrences?: () => void;
  onQuickEntry?: (flowType: 'income' | 'expense') => void;
  onQuickVoiceEntry?: () => void;
  onQuickCardPurchase?: () => void;
}

export const MonthlyBudgetHero: React.FC<MonthlyBudgetHeroProps> = ({
  rows,
  entries,
  accounts,
  recurringBills,
  creditCards,
  cardPurchases,
  paidCardInvoices,
  caixinhas = [],
  caixinhaMovements = [],
  migratedLegacySavingsRowIds = [],
  totals,
  settings,
  onUpdateSettings,
  onFocusRecurrences,
  onQuickEntry,
  onQuickVoiceEntry,
  onQuickCardPurchase,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [alertsExpanded, setAlertsExpanded] = useState(false);

  const { activeYear, focusMonth, privacyMode, language } = settings;
  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  const leadDays = settings.alertLeadDays ?? 3;

  const monthNamesFull = getMonthNamesFull(language);
  const monthNamesShort = getMonthNamesShort(language);

  const filterableRows = useMemo(
    () =>
      rows
        .filter((r) => !r.hidden && (r.block === 'income' || r.block === 'fixed' || r.block === 'variable'))
        .sort((a, b) => a.block.localeCompare(b.block) || a.order - b.order),
    [rows]
  );

  const forecast = useMemo(
    () =>
      computeMonthlyBudgetForecast({
        rows,
        entries,
        accounts,
        recurringBills,
        creditCards,
        cardPurchases,
        paidCardInvoices,
        caixinhas,
        caixinhaMovements,
        migratedLegacySavingsRowIds,
        totals,
        year: activeYear,
        focusMonth: safeMonth,
        categoryRowId: categoryFilter,
      }),
    [
      rows,
      entries,
      accounts,
      recurringBills,
      creditCards,
      cardPurchases,
      paidCardInvoices,
      caixinhas,
      caixinhaMovements,
      migratedLegacySavingsRowIds,
      totals,
      activeYear,
      safeMonth,
      categoryFilter,
    ]
  );

  const cashflowAlerts = useMemo(
    () =>
      computeUpcomingCashflowAlerts({
        recurringBills,
        entries,
        creditCards,
        cardPurchases,
        paidCardInvoices,
        rows,
        year: activeYear,
        focusMonth: safeMonth,
        leadDays,
      }),
    [recurringBills, entries, creditCards, cardPurchases, paidCardInvoices, rows, activeYear, safeMonth, leadDays]
  );

  const labels = getHeroLabels(language);
  const hasActiveBankAccounts = accounts.some(
    (a) => a.status === 'active' && a.type !== 'Cartão de Crédito'
  );

  return (
    <div className="space-y-3">
      {/* HIERARQUIA PRINCIPAL: LIVRE C/ SALDO ANTERIOR + 3 MÉTRICAS ESSENCIAIS DO MÊS */}
      <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
        {/* Top Control Strip: Navegação Mês/Ano + Filtro + Ações Rápidas */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50/90 dark:bg-[#0D1320] border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] overflow-hidden shrink-0">
              <button
                type="button"
                aria-label="Mês anterior"
                onClick={() => {
                  const prev = shiftYearMonth(activeYear, safeMonth, -1);
                  onUpdateSettings({ activeYear: prev.year, focusMonth: prev.month });
                }}
                className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                title="Mês anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <select
                aria-label="Mês de referência"
                value={safeMonth}
                onChange={(e) => onUpdateSettings({ focusMonth: Number(e.target.value) })}
                className="px-2 py-1.5 text-xs font-semibold bg-transparent text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                {monthNamesFull.map((mName, idx) => (
                  <option key={mName} value={idx} className="bg-white dark:bg-[#111827]">
                    {mName}
                  </option>
                ))}
              </select>

              <div className="flex items-center border-l border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  aria-label="Ano anterior"
                  onClick={() => onUpdateSettings({ activeYear: Math.max(1900, activeYear - 1) })}
                  className="px-1.5 py-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5"
                  title="Ano anterior"
                >
                  −
                </button>
                <span className="px-1.5 py-1.5 text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {activeYear}
                </span>
                <button
                  type="button"
                  aria-label="Próximo ano"
                  onClick={() => onUpdateSettings({ activeYear: activeYear + 1 })}
                  className="px-1.5 py-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5"
                  title="Próximo ano"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                aria-label="Próximo mês"
                onClick={() => {
                  const next = shiftYearMonth(activeYear, safeMonth, 1);
                  onUpdateSettings({ activeYear: next.year, focusMonth: next.month });
                }}
                className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 border-l border-slate-200 dark:border-white/[0.08]"
                title="Próximo mês"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <select
              aria-label="Filtrar resumo por categoria"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="max-w-[190px] px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 truncate"
            >
              <option value="all">{labels.allCategories}</option>
              {filterableRows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {(onQuickEntry || onQuickVoiceEntry || onQuickCardPurchase) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {onQuickEntry && (
                <>
                  <button
                    type="button"
                    onClick={() => onQuickEntry('income')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Entrada</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickEntry('expense')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <Minus className="h-3.5 w-3.5" />
                    <span>Despesa</span>
                  </button>
                </>
              )}
              {onQuickVoiceEntry && (
                <button
                  type="button"
                  onClick={onQuickVoiceEntry}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
                  title="Lançar falando uma frase"
                >
                  <Mic className="h-3.5 w-3.5" />
                  <span>Voz</span>
                </button>
              )}
              {onQuickCardPurchase && (
                <button
                  type="button"
                  onClick={onQuickCardPurchase}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>Cartão</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* DESTAQUE PRINCIPAL: LIVRE C/ SALDO ANTERIOR */}
        <div className="px-5 py-5 sm:px-6 sm:py-6 bg-gradient-to-br from-emerald-50/70 via-white to-white dark:from-emerald-950/20 dark:via-[#111827] dark:to-[#111827] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Wallet className="h-4 w-4 shrink-0" />
              <span>{labels.freeCashTitle}</span>
            </div>
            <div
              className={`text-4xl sm:text-5xl font-bold font-mono tabular-nums tracking-tight ${
                forecast.availableCashWithCarryover >= 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatBRL(
                forecast.availableCashWithCarryover,
                privacyMode,
                forecast.availableCashWithCarryover < 0
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {labels.freeCashShortHint}
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-col sm:items-end gap-x-4 gap-y-1 shrink-0 text-xs font-mono tabular-nums">
            <div className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-300 font-semibold">
              <PiggyBank className="h-3.5 w-3.5 shrink-0" />
              <span>
                {labels.caixinhaTotal}: {formatBRL(forecast.isolatedSavingsTotal, privacyMode)}
              </span>
            </div>
            {!hasActiveBankAccounts && forecast.previousMonthCarryover !== 0 && (
              <div className="text-slate-500 dark:text-slate-400">
                {labels.prevCarryLabel}:{' '}
                <strong
                  className={
                    forecast.previousMonthCarryover >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }
                >
                  {formatBRL(forecast.previousMonthCarryover, privacyMode, true)}
                </strong>
              </div>
            )}
          </div>
        </div>

        {/* RESUMO DIRETO DO MÊS: ENTRADAS DO MÊS · GASTOS À VISTA · TOTAL DE FATURAS */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-white/[0.08] border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#0D1320]/60">
          <div className="px-5 py-4 space-y-0.5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {labels.inflowsTitle} ({monthNamesShort[safeMonth]})
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatBRL(forecast.totalForecastIncome, privacyMode)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {labels.receivedShort}: {formatBRL(forecast.realizedIncome, privacyMode)}
              {forecast.expectedPendingIncome > 0
                ? ` · ${labels.pendingShort}: ${formatBRL(forecast.expectedPendingIncome, privacyMode)}`
                : ''}
            </div>
          </div>

          <div className="px-5 py-4 space-y-0.5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {labels.spotExpensesTitle} ({monthNamesShort[safeMonth]})
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatBRL(forecast.spotExpenseInMonth, privacyMode)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {labels.spotExpensesHint}
            </div>
          </div>

          <div className="px-5 py-4 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {labels.invoicesTitle} ({monthNamesShort[safeMonth]})
              </span>
              <CreditCard className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {formatBRL(forecast.monthInvoicesTotal, privacyMode)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {forecast.monthInvoicesTotal === 0
                ? labels.noInvoices
                : forecast.unpaidCardInvoices > 0
                ? `${labels.openInvoices}: ${formatBRL(forecast.unpaidCardInvoices, privacyMode)}`
                : labels.allInvoicesPaid}
            </div>
          </div>
        </div>
      </section>

      {/* AVISO COMPACTO DE VENCIMENTOS (APENAS SE HOUVER ITENS PRÓXIMOS/ATRASADOS) */}
      {cashflowAlerts.length > 0 && (
        <section className="rounded-xl bg-white dark:bg-[#111827] border border-amber-200/80 dark:border-amber-500/25 px-4 py-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAlertsExpanded((v) => !v)}
              className="flex items-center gap-2 min-w-0 text-left flex-1"
            >
              <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {cashflowAlerts.length} {labels.alertsCompactSuffix}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                · {cashflowAlerts[0].title}
              </span>
              {alertsExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              )}
            </button>

            <div className="flex items-center gap-2 text-xs shrink-0">
              <select
                aria-label="Antecedência dos alertas"
                value={leadDays}
                onChange={(e) => onUpdateSettings({ alertLeadDays: Number(e.target.value) })}
                className="px-2 py-1 rounded-lg text-[11px] font-mono bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200"
              >
                <option value={1}>1d</option>
                <option value={3}>3d</option>
                <option value={5}>5d</option>
                <option value={7}>7d</option>
                <option value={10}>10d</option>
              </select>
              {onFocusRecurrences && (
                <button
                  type="button"
                  onClick={onFocusRecurrences}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {labels.viewAll}
                </button>
              )}
            </div>
          </div>

          {alertsExpanded && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
              {cashflowAlerts.slice(0, 6).map((al) => {
                const isIncome = al.kind === 'income';
                const whenText =
                  al.urgency === 'overdue'
                    ? isIncome
                      ? 'Pendente'
                      : 'Atrasado'
                    : al.urgency === 'today'
                    ? 'Hoje'
                    : `Em ${al.daysDiff}d (Dia ${String(al.day).padStart(2, '0')})`;

                return (
                  <div
                    key={al.id}
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0D1320] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {al.sourceType === 'card_invoice' ? (
                        <CreditCard className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      ) : isIncome ? (
                        <ArrowUpRight className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {al.title}
                        </div>
                        <div
                          className={`text-[11px] ${
                            al.urgency === 'overdue'
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : al.urgency === 'today'
                              ? 'text-amber-700 dark:text-amber-300 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {whenText}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-mono font-semibold tabular-nums shrink-0 ${
                        isIncome
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatBRL(isIncome ? al.amount : -al.amount, privacyMode, isIncome)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

function getHeroLabels(language: AppLanguage) {
  if (language === 'en') {
    return {
      allCategories: 'All categories',
      freeCashTitle: 'Available Cash + Carryover',
      freeCashShortHint: 'Real cash on hand today',
      prevCarryLabel: 'Prior carryover',
      caixinhaTotal: 'In Vaults',
      inflowsTitle: 'Monthly Income',
      receivedShort: 'Received',
      pendingShort: 'Pending',
      spotExpensesTitle: 'Spot Expenses',
      spotExpensesHint: 'Pix · Debit · Cash · Transfer',
      invoicesTitle: 'Total Card Invoices',
      noInvoices: 'No invoices this month',
      openInvoices: 'Open',
      allInvoicesPaid: 'All paid',
      alertsCompactSuffix: 'upcoming or overdue',
      viewAll: 'View',
    };
  }
  if (language === 'es') {
    return {
      allCategories: 'Todas las categorías',
      freeCashTitle: 'Libre c/ Saldo Anterior',
      freeCashShortHint: 'Dinero real disponible hoy',
      prevCarryLabel: 'Saldo anterior',
      caixinhaTotal: 'En Alcancías',
      inflowsTitle: 'Ingresos del Mes',
      receivedShort: 'Recibido',
      pendingShort: 'Pendiente',
      spotExpensesTitle: 'Gastos al Contado',
      spotExpensesHint: 'Pix · Débito · Efectivo · Transf.',
      invoicesTitle: 'Total de Facturas',
      noInvoices: 'Sin facturas este mes',
      openInvoices: 'Pendiente',
      allInvoicesPaid: 'Pagadas',
      alertsCompactSuffix: 'vencimiento(s) cercano(s)',
      viewAll: 'Ver',
    };
  }
  return {
    allCategories: 'Todas as categorias',
    freeCashTitle: 'Livre c/ Saldo Anterior',
    freeCashShortHint: 'Dinheiro real disponível hoje',
    prevCarryLabel: 'Saldo anterior',
    caixinhaTotal: 'Em Caixinhas',
    inflowsTitle: 'Entradas do Mês',
    receivedShort: 'Recebido',
    pendingShort: 'A receber',
    spotExpensesTitle: 'Gastos à Vista',
    spotExpensesHint: 'Pix · Débito · Dinheiro · Transf.',
    invoicesTitle: 'Total de Faturas',
    noInvoices: 'Sem fatura no mês',
    openInvoices: 'Em aberto',
    allInvoicesPaid: 'Faturas pagas',
    alertsCompactSuffix: 'vencimento(s) próximo(s)',
    viewAll: 'Ver',
  };
}
