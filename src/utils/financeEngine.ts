import {
  AlertItem,
  AppSettings,
  BankAccount,
  BlockType,
  CaixinhaBox,
  CaixinhaMovement,
  CategoryRow,
  CreditCardAccount,
  CreditCardPurchase,
  EntryNature,
  MatrixTotals,
  PaymentMethod,
  RecurringBill,
  RecurringBillStatus,
  SavingsGoal,
  TransactionEntry,
} from '../types/finance';
import { MONTH_NAMES_SHORT } from '../data/initialData';
import {
  computeAllCreditCardsOverview,
  expandPurchaseIntoSlices,
} from './creditCardsEngine';
import { getSavingsEntrySignedAmount, isSavingsWithdrawEntry } from './caixinhaSync';

export interface InstallmentParsedInfo {
  isInstallment: boolean;
  current: number;
  total: number;
  remainingCount: number;
  installmentAmount: number;
  remainingTotalAmount: number;
  shortLabel: string;
}

export function isDeduplicatedEntry(entry: TransactionEntry): boolean {
  return entry.entryNature === 'internal_transfer' || entry.entryNature === 'invoice_payment';
}

export function parseInstallmentInfo(entry: TransactionEntry): InstallmentParsedInfo {
  let current = entry.installmentCurrent;
  let total = entry.installmentTotal;

  if ((!current || !total) && entry.installments) {
    const match = entry.installments.match(/(\d+)\s*\/\s*(\d+)/);
    if (match) {
      current = parseInt(match[1], 10);
      total = parseInt(match[2], 10);
    }
  }

  const validCurrent = Number.isFinite(current) && (current ?? 0) >= 1 ? Math.trunc(current!) : 1;
  const validTotal = Number.isFinite(total) && (total ?? 0) >= 1 ? Math.trunc(total!) : 1;

  if (validTotal <= 1) {
    return {
      isInstallment: false,
      current: 1,
      total: 1,
      remainingCount: 0,
      installmentAmount: entry.amount,
      remainingTotalAmount: 0,
      shortLabel: 'À vista',
    };
  }

  const clampedCurrent = Math.min(validCurrent, validTotal);
  const remainingCount = Math.max(0, validTotal - clampedCurrent);
  const safeAmount = Number.isFinite(entry.amount) ? entry.amount : 0;

  return {
    isInstallment: true,
    current: clampedCurrent,
    total: validTotal,
    remainingCount,
    installmentAmount: safeAmount,
    remainingTotalAmount: Number((remainingCount * safeAmount).toFixed(2)),
    shortLabel: `${clampedCurrent}/${validTotal}`,
  };
}

export function formatBRL(value: number, privacyMode = false, showSign = false): string {
  if (privacyMode) {
    return 'R$ ••••••';
  }
  const safeValue = Number.isFinite(value) ? value : 0;
  const absFormatted = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safeValue));

  if (safeValue < 0) return `-${absFormatted}`;
  if (showSign && safeValue > 0) return `+${absFormatted}`;
  return absFormatted;
}

export function formatCompactDay(refDay?: number): string {
  if (!refDay) return 'Sem dia fixo';
  return `D/${String(refDay).padStart(2, '0')}`;
}

export function formatPaymentMethodLabel(method?: PaymentMethod): string {
  switch (method) {
    case 'credit':
      return 'Crédito';
    case 'debit':
      return 'Débito';
    case 'pix':
      return 'Pix';
    case 'transfer':
      return 'Transferência';
    case 'cash':
      return 'Dinheiro';
    default:
      return 'Débito / Manual';
  }
}

export function computeMatrixTotals(
  rows: CategoryRow[],
  entries: TransactionEntry[],
  year: number
): MatrixTotals {
  const rowMonthly: Record<string, number[]> = {};
  const rowAnnual: Record<string, number> = {};
  const rowAverage: Record<string, number> = {};

  rows.forEach((row) => {
    rowMonthly[row.id] = Array(12).fill(0);
  });

  const rowMap = new Map(rows.map((r) => [r.id, r]));

  entries.forEach((entry) => {
    if (entry.year !== year) return;
    const row = rowMap.get(entry.rowId);
    if (!row || !rowMonthly[entry.rowId]) return;
    if (!Number.isInteger(entry.month) || entry.month < 0 || entry.month > 11) return;
    if (!Number.isFinite(entry.amount)) return;
    // Open Finance anti-duplicidade: transferências internas e pagamentos de fatura
    // não inflam receitas/despesas reais da matriz consolidada.
    if (isDeduplicatedEntry(entry)) return;
    const signedAmt =
      row.block === 'savings' ? getSavingsEntrySignedAmount(entry) : entry.amount;
    rowMonthly[entry.rowId][entry.month] += signedAmt;
  });

  rows.forEach((row) => {
    const arr = rowMonthly[row.id];
    const total = arr.reduce((sum, v) => sum + v, 0);
    rowAnnual[row.id] = Number(total.toFixed(2));
    const activeMonths = arr.filter((v) => v !== 0).length || 1;
    rowAverage[row.id] = Number((total / activeMonths).toFixed(2));
  });

  const sumBlockMonthly = (block: BlockType) => {
    const monthly = Array(12).fill(0);
    rows
      .filter((r) => r.block === block && !r.hidden)
      .forEach((r) => {
        for (let m = 0; m < 12; m++) {
          monthly[m] += rowMonthly[r.id]?.[m] ?? 0;
        }
      });
    return monthly.map((v) => Number(v.toFixed(2)));
  };

  const incomeMonthly = sumBlockMonthly('income');
  const fixedMonthly = sumBlockMonthly('fixed');
  const variableMonthly = sumBlockMonthly('variable');
  const savingsMonthly = sumBlockMonthly('savings');

  const totalExpenseMonthly = Array.from({ length: 12 }, (_, m) =>
    Number((fixedMonthly[m] + variableMonthly[m]).toFixed(2))
  );
  const resultMonthly = Array.from({ length: 12 }, (_, m) =>
    Number((incomeMonthly[m] - totalExpenseMonthly[m]).toFixed(2))
  );

  const sumArr = (arr: number[]) => Number(arr.reduce((a, b) => a + b, 0).toFixed(2));

  return {
    rowMonthly,
    rowAnnual,
    rowAverage,
    incomeMonthly,
    incomeAnnual: sumArr(incomeMonthly),
    fixedMonthly,
    fixedAnnual: sumArr(fixedMonthly),
    variableMonthly,
    variableAnnual: sumArr(variableMonthly),
    totalExpenseMonthly,
    totalExpenseAnnual: sumArr(totalExpenseMonthly),
    resultMonthly,
    resultAnnual: sumArr(resultMonthly),
    savingsMonthly,
    savingsAnnual: sumArr(savingsMonthly),
  };
}

export interface MonthSpotlightData {
  month: number;
  year: number;
  income: number;
  fixedExpense: number;
  variableExpense: number;
  totalExpense: number;
  result: number;
  savings: number;
  creditSpent: number;
  debitSpent: number;
  pixSpent: number;
  otherSpent: number;
  spotSpent: number;
  installmentSpent: number;
  installmentRemainingTotal: number;
  excludedTransfersCount: number;
  excludedTransfersTotal: number;
  cardInvoices: {
    id: string;
    name: string;
    closingDay?: number;
    dueDay?: number;
    amount: number;
    creditLimit?: number;
    availableLimit?: number;
    accountLabel: string;
    status: string;
    needsReconnect?: boolean;
  }[];
  totalCardInvoices: number;
  transactions: {
    id: string;
    day: number;
    merchant: string;
    description: string;
    categoryName: string;
    rowId: string;
    block: BlockType;
    caixinhaOperation?: 'deposit' | 'withdraw';
    paymentMethod: PaymentMethod;
    entryNature: EntryNature;
    isDeduplicated: boolean;
    isInstallment: boolean;
    installmentLabel: string;
    installmentRemainingAmount: number;
    accountId: string;
    accountLabel: string;
    amount: number;
    status: string;
    source: string;
  }[];
}

export function computeMonthSpotlight(
  rows: CategoryRow[],
  entries: TransactionEntry[],
  accounts: BankAccount[],
  totals: MatrixTotals,
  year: number,
  month: number
): MonthSpotlightData {
  const safeMonth = Math.min(11, Math.max(0, Number.isFinite(month) ? Math.trunc(month) : 10));
  const rowMap = new Map(rows.map((r) => [r.id, r]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  const monthEntries = entries
    .filter((e) => e.year === year && e.month === safeMonth)
    .filter((e) => {
      const r = rowMap.get(e.rowId);
      return r && !r.hidden;
    })
    .sort((a, b) => b.day - a.day);

  let creditSpent = 0;
  let debitSpent = 0;
  let pixSpent = 0;
  let otherSpent = 0;
  let spotSpent = 0;
  let installmentSpent = 0;
  let installmentRemainingTotal = 0;
  let excludedTransfersCount = 0;
  let excludedTransfersTotal = 0;

  monthEntries.forEach((e) => {
    const r = rowMap.get(e.rowId);
    if (!r) return;
    const amt = Number.isFinite(e.amount) ? e.amount : 0;

    if (isDeduplicatedEntry(e)) {
      excludedTransfersCount += 1;
      excludedTransfersTotal += amt;
      return;
    }

    if (r.block !== 'fixed' && r.block !== 'variable') return;

    const pm = e.paymentMethod ?? (r.id.includes('cartao') ? 'credit' : 'debit');
    if (pm === 'credit') creditSpent += amt;
    else if (pm === 'debit') debitSpent += amt;
    else if (pm === 'pix') pixSpent += amt;
    else otherSpent += amt;

    if (pm !== 'credit') {
      spotSpent += amt;
    }

    const inst = parseInstallmentInfo({ ...e, amount: amt });
    if (inst.isInstallment) {
      installmentSpent += amt;
      installmentRemainingTotal += inst.remainingTotalAmount;
    }
  });

  // Card Invoices for the selected month
  const cardRows = rows.filter(
    (r) =>
      !r.hidden &&
      (r.id.includes('cartao') || r.name.toUpperCase().includes('CARTÃO'))
  );

  const cardInvoices = cardRows.map((r) => {
    const amount = totals.rowMonthly[r.id]?.[safeMonth] ?? 0;
    const matchingEntry = monthEntries.find((e) => e.rowId === r.id && !isDeduplicatedEntry(e));
    const acc =
      (matchingEntry ? accMap.get(matchingEntry.accountId) : undefined) ??
      accounts.find((a) => a.defaultRowId === r.id && a.type === 'Cartão de Crédito');

    const availableLimit =
      acc?.creditLimit !== undefined
        ? Number(
            Math.max(
              0,
              acc.availableLimit !== undefined ? acc.availableLimit : acc.creditLimit - amount
            ).toFixed(2)
          )
        : undefined;

    let statusText = 'Sem fatura';
    if (acc?.status === 'paused') {
      statusText = 'Pausada';
    } else if (acc?.currentInvoiceStatus === 'paid') {
      statusText = 'Paga / Conciliada';
    } else if (acc?.currentInvoiceStatus === 'closed') {
      statusText = 'Fechada';
    } else if (acc?.currentInvoiceStatus === 'open' || matchingEntry?.status === 'projected') {
      statusText = 'Em aberto';
    } else if (amount > 0) {
      statusText = matchingEntry?.status === 'paid' ? 'Fechada / Conciliada' : 'Em aberto';
    }

    return {
      id: r.id,
      name: r.name,
      closingDay: acc?.invoiceClosingDay,
      dueDay: acc?.invoiceDueDay ?? r.refDay,
      amount,
      creditLimit: acc?.creditLimit,
      availableLimit,
      accountLabel: acc ? `${acc.institution} (${acc.maskedAccount})` : 'Cartão Vinculado',
      status: statusText,
      needsReconnect: false,
    };
  });

  const totalCardInvoices = cardInvoices.reduce((s, c) => s + (Number.isFinite(c.amount) ? c.amount : 0), 0);

  const transactions = monthEntries.map((e) => {
    const r = rowMap.get(e.rowId)!;
    const acc = accMap.get(e.accountId);
    const pm: PaymentMethod =
      e.paymentMethod ?? (r.id.includes('cartao') ? 'credit' : r.block === 'income' ? 'pix' : 'debit');
    const amt = Number.isFinite(e.amount) ? e.amount : 0;
    const inst = parseInstallmentInfo({ ...e, amount: amt });
    const entryNature: EntryNature = e.entryNature ?? 'standard';
    return {
      id: e.id,
      day: e.day,
      merchant: e.merchant?.trim() || e.description,
      description: e.description,
      categoryName: r.name,
      rowId: r.id,
      block: r.block,
      caixinhaOperation:
        r.block === 'savings'
          ? isSavingsWithdrawEntry(e)
            ? ('withdraw' as const)
            : ('deposit' as const)
          : undefined,
      paymentMethod: pm,
      entryNature,
      isDeduplicated: isDeduplicatedEntry(e),
      isInstallment: inst.isInstallment,
      installmentLabel: inst.shortLabel,
      installmentRemainingAmount: inst.remainingTotalAmount,
      accountId: e.accountId,
      accountLabel: acc ? acc.institution : 'Manual',
      amount: amt,
      status: e.status,
      source: e.source,
    };
  });

  return {
    month: safeMonth,
    year,
    income: totals.incomeMonthly[safeMonth] ?? 0,
    fixedExpense: totals.fixedMonthly[safeMonth] ?? 0,
    variableExpense: totals.variableMonthly[safeMonth] ?? 0,
    totalExpense: totals.totalExpenseMonthly[safeMonth] ?? 0,
    result: totals.resultMonthly[safeMonth] ?? 0,
    savings: totals.savingsMonthly[safeMonth] ?? 0,
    creditSpent: Number(creditSpent.toFixed(2)),
    debitSpent: Number(debitSpent.toFixed(2)),
    pixSpent: Number(pixSpent.toFixed(2)),
    otherSpent: Number(otherSpent.toFixed(2)),
    spotSpent: Number(spotSpent.toFixed(2)),
    installmentSpent: Number(installmentSpent.toFixed(2)),
    installmentRemainingTotal: Number(installmentRemainingTotal.toFixed(2)),
    excludedTransfersCount,
    excludedTransfersTotal: Number(excludedTransfersTotal.toFixed(2)),
    cardInvoices,
    totalCardInvoices: Number(totalCardInvoices.toFixed(2)),
    transactions,
  };
}

export interface GoalProgressResult {
  goal: SavingsGoal;
  currentAmount: number;
  pct: number;
  remaining: number;
  status: 'achieved' | 'ontrack' | 'behind';
  statusLabel: string;
}

export function computeGoalProgress(
  goal: SavingsGoal,
  totals: MatrixTotals,
  activeYear: number
): GoalProgressResult {
  let currentAmount = 0;
  const clampedDeadlineMonth = Math.min(
    11,
    Math.max(0, Number.isFinite(goal.deadlineMonth) ? Math.trunc(goal.deadlineMonth) : 11)
  );
  const maxMonth = goal.deadlineYear === activeYear ? clampedDeadlineMonth : 11;
  const safeTarget = Number.isFinite(goal.targetAmount) && goal.targetAmount > 0 ? goal.targetAmount : 0;

  if (goal.trackingMode === 'savings') {
    currentAmount = totals.savingsMonthly
      .slice(0, maxMonth + 1)
      .reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  } else if (goal.trackingMode === 'result') {
    currentAmount = totals.resultMonthly
      .slice(0, maxMonth + 1)
      .reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  } else {
    const sav = totals.savingsMonthly
      .slice(0, maxMonth + 1)
      .reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    const res = totals.resultMonthly
      .slice(0, maxMonth + 1)
      .reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    currentAmount = sav + Math.max(0, res);
  }

  currentAmount = Number((Number.isFinite(currentAmount) ? currentAmount : 0).toFixed(2));
  const rawPct = safeTarget > 0 ? (currentAmount / safeTarget) * 100 : 0;
  const pct = Number.isFinite(rawPct) ? Math.min(100, Math.max(0, Number(rawPct.toFixed(1)))) : 0;
  const remaining = safeTarget > 0 ? Math.max(0, Number((safeTarget - currentAmount).toFixed(2))) : 0;

  let status: GoalProgressResult['status'] = 'ontrack';
  let statusLabel = 'Em andamento';
  if (safeTarget > 0 && currentAmount >= safeTarget) {
    status = 'achieved';
    statusLabel = 'Meta Atingida';
  } else if (pct < 40) {
    status = 'behind';
    statusLabel = 'Atenção ao ritmo';
  } else {
    status = 'ontrack';
    statusLabel = 'Ritmo Saudável';
  }

  return { goal, currentAmount, pct, remaining, status, statusLabel };
}

export function computeAlerts(
  rows: CategoryRow[],
  entries: TransactionEntry[],
  totals: MatrixTotals,
  settings: AppSettings
): AlertItem[] {
  const alerts: AlertItem[] = [];

  rows.forEach((row) => {
    if (row.hidden) return;
    const monthly = totals.rowMonthly[row.id] ?? [];
    const avg = totals.rowAverage[row.id] ?? 0;

    let latestMonth = -1;
    for (let m = 11; m >= 0; m--) {
      if (monthly[m] > 0) {
        latestMonth = m;
        break;
      }
    }

    if (row.block === 'fixed' || row.block === 'variable') {
      if (row.alertLimit && latestMonth >= 0 && monthly[latestMonth] > row.alertLimit) {
        alerts.push({
          id: `alert-limit-${row.id}-${latestMonth}`,
          severity: monthly[latestMonth] > row.alertLimit * 1.2 ? 'critical' : 'warning',
          type: 'ceiling',
          title: `${row.name} acima do teto em ${MONTH_NAMES_SHORT[latestMonth]}`,
          description: `Gasto de ${formatBRL(monthly[latestMonth])} superou o teto definido de ${formatBRL(row.alertLimit)}.`,
          rowId: row.id,
          month: latestMonth,
          amount: monthly[latestMonth],
        });
      }

      if (avg > 0) {
        let peakMonth = -1;
        let peakVal = 0;
        monthly.forEach((v, m) => {
          if (v > peakVal) {
            peakVal = v;
            peakMonth = m;
          }
        });
        const thresholdPct = row.alertPctThreshold ?? settings.anomalyThresholdPct;
        if (peakMonth >= 0 && peakVal > avg * (1 + thresholdPct / 100) && peakVal > 200) {
          alerts.push({
            id: `alert-spike-${row.id}-${peakMonth}`,
            severity: 'warning',
            type: 'anomaly',
            title: `Pico atípico em ${row.name} (${MONTH_NAMES_SHORT[peakMonth]})`,
            description: `Atingiu ${formatBRL(peakVal)}, ${Math.round(((peakVal - avg) / avg) * 100)}% acima da média (${formatBRL(avg)}).`,
            rowId: row.id,
            month: peakMonth,
            amount: peakVal,
          });
        }
      }
    } else if (row.block === 'income' && avg > 0) {
      monthly.forEach((v, m) => {
        if (v > avg * 2.5 && v > 2500) {
          alerts.push({
            id: `alert-inflow-${row.id}-${m}`,
            severity: 'info',
            type: 'extraordinary',
            title: `Entrada extraordinária em ${row.name} (${MONTH_NAMES_SHORT[m]})`,
            description: `Recebimento de ${formatBRL(v)} muito acima da média mensal (${formatBRL(avg)}).`,
            rowId: row.id,
            month: m,
            amount: v,
          });
        }
      });
    }
  });

  totals.resultMonthly.forEach((res, m) => {
    if (totals.incomeMonthly[m] === 0 && totals.totalExpenseMonthly[m] === 0) return;
    if (res < 0) {
      alerts.push({
        id: `alert-neg-result-${m}`,
        severity: 'critical',
        type: 'cashflow',
        title: `Déficit mensal em ${MONTH_NAMES_SHORT[m]}`,
        description: `Despesas superaram receitas em ${formatBRL(Math.abs(res))} no fechamento de ${MONTH_NAMES_SHORT[m]}.`,
        month: m,
        amount: res,
      });
    }
  });

  const weight = { critical: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => weight[a.severity] - weight[b.severity]);
}

export interface MonthComparisonData {
  currentYear: number;
  currentMonth: number;
  prevYear: number;
  prevMonth: number;
  hasPrevData: boolean;
  income: {
    current: number;
    previous: number;
    delta: number;
    deltaPct: number | null;
  };
  expense: {
    current: number;
    previous: number;
    delta: number;
    deltaPct: number | null;
  };
  result: {
    current: number;
    previous: number;
    delta: number;
    deltaPct: number | null;
  };
}

function safeDeltaPct(current: number, previous: number): number | null {
  if (Math.abs(previous) < 0.01) {
    return null;
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  return Number.isFinite(pct) ? Number(pct.toFixed(1)) : null;
}

export function computeMonthComparison(
  rows: CategoryRow[],
  entries: TransactionEntry[],
  totals: MatrixTotals,
  year: number,
  focusMonth: number
): MonthComparisonData {
  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  const prevMonth = safeMonth === 0 ? 11 : safeMonth - 1;
  const prevYear = safeMonth === 0 ? year - 1 : year;

  const curIncome = totals.incomeMonthly[safeMonth] ?? 0;
  const curExpense = totals.totalExpenseMonthly[safeMonth] ?? 0;
  const curResult = totals.resultMonthly[safeMonth] ?? 0;

  let prevIncome = 0;
  let prevExpense = 0;
  let prevResult = 0;

  if (prevYear === year) {
    prevIncome = totals.incomeMonthly[prevMonth] ?? 0;
    prevExpense = totals.totalExpenseMonthly[prevMonth] ?? 0;
    prevResult = totals.resultMonthly[prevMonth] ?? 0;
  } else {
    const prevTotals = computeMatrixTotals(rows, entries, prevYear);
    prevIncome = prevTotals.incomeMonthly[prevMonth] ?? 0;
    prevExpense = prevTotals.totalExpenseMonthly[prevMonth] ?? 0;
    prevResult = prevTotals.resultMonthly[prevMonth] ?? 0;
  }

  const hasPrevData = prevIncome > 0 || prevExpense > 0;

  return {
    currentYear: year,
    currentMonth: safeMonth,
    prevYear,
    prevMonth,
    hasPrevData,
    income: {
      current: curIncome,
      previous: prevIncome,
      delta: Number((curIncome - prevIncome).toFixed(2)),
      deltaPct: safeDeltaPct(curIncome, prevIncome),
    },
    expense: {
      current: curExpense,
      previous: prevExpense,
      delta: Number((curExpense - prevExpense).toFixed(2)),
      deltaPct: safeDeltaPct(curExpense, prevExpense),
    },
    result: {
      current: curResult,
      previous: prevResult,
      delta: Number((curResult - prevResult).toFixed(2)),
      deltaPct: safeDeltaPct(curResult, prevResult),
    },
  };
}

export interface CategoryLimitProgressItem {
  row: CategoryRow;
  spent: number;
  limit: number | null;
  pct: number;
  remaining: number | null;
  status: 'over' | 'near' | 'ok' | 'no_limit';
}

export function computeCategoryLimitProgress(
  rows: CategoryRow[],
  totals: MatrixTotals,
  focusMonth: number
): CategoryLimitProgressItem[] {
  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));

  const items: CategoryLimitProgressItem[] = rows
    .filter((r) => (r.block === 'fixed' || r.block === 'variable') && !r.hidden)
    .map((row) => {
      const spent = Number((totals.rowMonthly[row.id]?.[safeMonth] ?? 0).toFixed(2));
      const limit =
        typeof row.alertLimit === 'number' && Number.isFinite(row.alertLimit) && row.alertLimit > 0
          ? Number(row.alertLimit.toFixed(2))
          : null;

      if (!limit) {
        return {
          row,
          spent,
          limit: null,
          pct: 0,
          remaining: null,
          status: 'no_limit' as const,
        };
      }

      const rawPct = (spent / limit) * 100;
      const pct = Number.isFinite(rawPct) ? Math.round(rawPct) : 0;
      const remaining = Number((limit - spent).toFixed(2));
      const status: CategoryLimitProgressItem['status'] =
        spent > limit ? 'over' : rawPct >= 80 ? 'near' : 'ok';

      return {
        row,
        spent,
        limit,
        pct,
        remaining,
        status,
      };
    });

  // Sort: over first, then near, then ok with limits, then by spent desc
  const priority: Record<CategoryLimitProgressItem['status'], number> = {
    over: 0,
    near: 1,
    ok: 2,
    no_limit: 3,
  };

  return items.sort((a, b) => {
    if (priority[a.status] !== priority[b.status]) {
      return priority[a.status] - priority[b.status];
    }
    if (a.limit && b.limit) {
      return b.pct - a.pct;
    }
    return b.spent - a.spent;
  });
}

export interface InstallmentTrackerItem {
  id: string;
  source: 'entry' | 'card';
  title: string;
  categoryName: string;
  rowId: string;
  cardId?: string;
  accountLabel: string;
  year: number;
  month: number;
  day: number;
  current: number;
  total: number;
  remainingCount: number;
  installmentAmount: number;
  remainingTotalAmount: number;
  shortLabel: string;
}

export interface UpcomingMonthCommitment {
  offset: number;
  year: number;
  month: number;
  amount: number;
  count: number;
}

export interface InstallmentsSummary {
  items: InstallmentTrackerItem[];
  activePlansCount: number;
  totalPaidInstallments: number;
  totalRemainingInstallments: number;
  totalRemainingAmount: number;
  nextMonthCommitment: number;
  upcomingMonths: UpcomingMonthCommitment[];
}

export function computeInstallmentsSummary(
  entries: TransactionEntry[],
  rows: CategoryRow[],
  accounts: BankAccount[],
  activeYear: number,
  focusMonth: number,
  creditCards: CreditCardAccount[] = [],
  cardPurchases: CreditCardPurchase[] = [],
  paidCardInvoices: Record<string, boolean> = {}
): InstallmentsSummary {
  const rowMap = new Map(rows.map((r) => [r.id, r]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const cardMap = new Map(creditCards.map((c) => [c.id, c]));
  const safeFocusMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  const focusAbs = Math.trunc(activeYear) * 12 + safeFocusMonth;

  const items: InstallmentTrackerItem[] = [];
  const cardUpcomingSlices: { year: number; month: number; amount: number }[] = [];

  entries.forEach((entry) => {
    if (isDeduplicatedEntry(entry)) return;
    const inst = parseInstallmentInfo(entry);
    if (!inst.isInstallment) return;

    const row = rowMap.get(entry.rowId);
    const acc = accMap.get(entry.accountId);

    items.push({
      id: entry.id,
      source: 'entry',
      title: entry.merchant || entry.description,
      categoryName: row?.name ?? 'Geral',
      rowId: entry.rowId,
      accountLabel: acc ? `${acc.institution} (${acc.maskedAccount})` : 'Lançamento Manual',
      year: entry.year,
      month: entry.month,
      day: entry.day,
      current: inst.current,
      total: inst.total,
      remainingCount: inst.remainingCount,
      installmentAmount: inst.installmentAmount,
      remainingTotalAmount: inst.remainingTotalAmount,
      shortLabel: inst.shortLabel,
    });
  });

  cardPurchases.forEach((purchase) => {
    if (purchase.installments <= 1) return;
    const card = cardMap.get(purchase.cardId);
    if (!card) return;
    const slices = expandPurchaseIntoSlices(purchase, card, paidCardInvoices);
    const unpaidSlices = slices.filter((s) => !s.isPaid);
    if (unpaidSlices.length === 0) return;

    const futureAfterFocus = unpaidSlices.filter(
      (s) => s.billYear * 12 + s.billMonth > focusAbs
    );
    const activeFromFocus = unpaidSlices.filter(
      (s) => s.billYear * 12 + s.billMonth >= focusAbs
    );
    if (activeFromFocus.length === 0) return;

    futureAfterFocus.forEach((s) => {
      cardUpcomingSlices.push({ year: s.billYear, month: s.billMonth, amount: s.amount });
    });

    const elapsedOrCurrentCount = Math.min(
      purchase.installments,
      Math.max(1, purchase.installments - futureAfterFocus.length)
    );
    const remainingTotalAmount = Number(
      futureAfterFocus.reduce((sum, s) => sum + s.amount, 0).toFixed(2)
    );
    const firstSlice = slices[0];
    const parts = String(purchase.purchaseDate || '').split('-');
    const pYear = Number(parts[0]) || activeYear;
    const pMonth = Number(parts[1]) ? Number(parts[1]) - 1 : safeFocusMonth;
    const pDay = Number(parts[2]) || 15;

    items.push({
      id: `card-pur-${purchase.id}`,
      source: 'card',
      title: purchase.description,
      categoryName: purchase.category || 'Cartão de Crédito',
      rowId: '',
      cardId: card.id,
      accountLabel: card.nickname ? `${card.bankName} · ${card.nickname}` : card.bankName,
      year: pYear,
      month: Math.min(11, Math.max(0, pMonth)),
      day: Math.min(31, Math.max(1, pDay)),
      current: elapsedOrCurrentCount,
      total: purchase.installments,
      remainingCount: futureAfterFocus.length,
      installmentAmount: firstSlice ? firstSlice.amount : Number((purchase.totalAmount / purchase.installments).toFixed(2)),
      remainingTotalAmount,
      shortLabel: `${elapsedOrCurrentCount}/${purchase.installments}`,
    });
  });

  // Sort by remaining total amount descending, then most recent
  items.sort((a, b) => {
    if (b.remainingTotalAmount !== a.remainingTotalAmount) {
      return b.remainingTotalAmount - a.remainingTotalAmount;
    }
    return b.year * 12 + b.month - (a.year * 12 + a.month);
  });

  const upcomingMonths: UpcomingMonthCommitment[] = Array.from({ length: 6 }, (_, idx) => {
    const offset = idx + 1;
    const absMonth = activeYear * 12 + safeFocusMonth + offset;
    const targetYear = Math.floor(absMonth / 12);
    const targetMonth = absMonth % 12;

    let amount = 0;
    let count = 0;

    items.forEach((item) => {
      if (item.source !== 'entry') return;
      const startAbs = item.year * 12 + item.month;
      const diff = absMonth - startAbs;
      if (diff >= 1 && diff <= item.remainingCount) {
        amount += item.installmentAmount;
        count += 1;
      }
    });

    cardUpcomingSlices.forEach((sl) => {
      if (sl.year === targetYear && sl.month === targetMonth) {
        amount += sl.amount;
        count += 1;
      }
    });

    return {
      offset,
      year: targetYear,
      month: targetMonth,
      amount: Number(amount.toFixed(2)),
      count,
    };
  });

  const activeItems = items.filter((it) => it.remainingCount > 0 || it.source === 'card');
  const totalPaidInstallments = items.reduce((s, it) => s + it.current, 0);
  const totalRemainingInstallments = items.reduce((s, it) => s + it.remainingCount, 0);
  const totalRemainingAmount = Number(
    items.reduce((s, it) => s + it.remainingTotalAmount, 0).toFixed(2)
  );

  return {
    items,
    activePlansCount: activeItems.length,
    totalPaidInstallments,
    totalRemainingInstallments,
    totalRemainingAmount,
    nextMonthCommitment: upcomingMonths[0]?.amount ?? 0,
    upcomingMonths,
  };
}

export function getRecurringMonthKey(year: number, month: number): string {
  return `${year}-${String(Math.min(11, Math.max(0, Math.trunc(month)))).padStart(2, '0')}`;
}

export function getEffectiveRecurringStatus(
  bill: RecurringBill,
  year: number,
  month: number,
  referenceDate: Date = new Date(),
  leadDays = 3
): { status: RecurringBillStatus; isDueSoon: boolean; daysUntilDue: number | null } {
  const key = getRecurringMonthKey(year, month);
  const stored = bill.statusByMonth?.[key];
  const safeLead = Math.max(0, Math.min(30, Number.isFinite(leadDays) ? Math.trunc(leadDays) : 3));

  if (bill.active === false) {
    return {
      status: stored ?? 'pending',
      isDueSoon: false,
      daysUntilDue: null,
    };
  }

  if (stored === 'paid') {
    return { status: 'paid', isDueSoon: false, daysUntilDue: null };
  }

  const todayYear = referenceDate.getFullYear();
  const todayMonth = referenceDate.getMonth();
  const todayDay = referenceDate.getDate();

  if (stored === 'overdue') {
    return { status: 'overdue', isDueSoon: false, daysUntilDue: bill.dueDay - todayDay };
  }

  const isPastMonth = year < todayYear || (year === todayYear && month < todayMonth);
  const isCurrentMonth = year === todayYear && month === todayMonth;

  if (isPastMonth || (isCurrentMonth && bill.dueDay < todayDay)) {
    return { status: 'overdue', isDueSoon: false, daysUntilDue: bill.dueDay - todayDay };
  }

  if (isCurrentMonth) {
    const diff = bill.dueDay - todayDay;
    return {
      status: 'pending',
      isDueSoon: diff >= 0 && diff <= safeLead,
      daysUntilDue: diff,
    };
  }

  return { status: 'pending', isDueSoon: false, daysUntilDue: null };
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : new Date().getFullYear();
  const safeMonth = Number.isFinite(month) ? Math.trunc(month) : 0;
  const total = safeYear * 12 + safeMonth + Math.trunc(deltaMonths);
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return { year: nextYear, month: nextMonth };
}

export function computeContinuousCarryoverAndSavings(
  rows: CategoryRow[],
  entries: TransactionEntry[],
  year: number,
  focusMonth: number,
  caixinhas: CaixinhaBox[] = [],
  caixinhaMovements: CaixinhaMovement[] = [],
  migratedLegacySavingsRowIds: string[] = []
): { previousMonthCarryover: number; isolatedSavingsTotal: number } {
  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  const targetAbsMonth = Math.trunc(year) * 12 + safeMonth;
  const rowMap = new Map(rows.map((r) => [r.id, r]));

  const boxById = new Map(caixinhas.map((b) => [b.id, b]));
  const boxLinkedRowSet = new Set<string>(migratedLegacySavingsRowIds);
  for (const box of caixinhas) {
    if (box.migratedFromRowId) boxLinkedRowSet.add(box.migratedFromRowId);
    if (box.linkedRowId) boxLinkedRowSet.add(box.linkedRowId);
  }

  // Rastrear vínculos 1:1 para nunca contar o mesmo movimento em dobro
  const visibleEntryIds = new Set<string>();
  const linkedMovementIdsFromEntries = new Set<string>();
  for (const e of entries) {
    if (isDeduplicatedEntry(e)) continue;
    const row = rowMap.get(e.rowId);
    if (!row || row.hidden) continue;
    visibleEntryIds.add(e.id);
    if (row.block === 'savings' && e.linkedCaixinhaMovementId) {
      linkedMovementIdsFromEntries.add(e.linkedCaixinhaMovementId);
    }
  }

  let carryover = 0;
  let unlinkedPaidSavingsEntriesRunning = 0;

  // Ordenar lançamentos cronologicamente para eventual clamping de reservas não vinculadas
  const sortedEntries = [...entries].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    return (a.day ?? 15) - (b.day ?? 15);
  });

  for (const e of sortedEntries) {
    if (!Number.isFinite(e.year) || !Number.isFinite(e.month) || !Number.isFinite(e.amount)) continue;
    const entryAbsMonth = Math.trunc(e.year) * 12 + Math.min(11, Math.max(0, Math.trunc(e.month)));
    const amt = Math.max(0, e.amount);

    // Pagamento de fatura já quitado reduz o caixa real do mês em que foi pago
    if (e.entryNature === 'invoice_payment') {
      if (entryAbsMonth < targetAbsMonth && e.status === 'paid') {
        carryover -= amt;
      }
      continue;
    }

    if (isDeduplicatedEntry(e)) continue;
    const row = rowMap.get(e.rowId);
    if (!row || row.hidden) continue;

    if (entryAbsMonth < targetAbsMonth) {
      if (row.block === 'income') {
        if (e.status === 'paid') {
          carryover += amt;
        }
      } else if (row.block === 'fixed' || row.block === 'variable') {
        // Compras no Crédito NÃO descontam do saldo em conta (só quando a fatura é paga)
        if (e.paymentMethod !== 'credit' && e.status === 'paid') {
          carryover -= amt;
        }
      } else if (row.block === 'savings') {
        if (e.status === 'paid') {
          const signedSav = getSavingsEntrySignedAmount(e);
          carryover -= signedSav;
          const isCoveredByBox =
            (e.linkedCaixinhaMovementId && caixinhaMovements.some((m) => m.id === e.linkedCaixinhaMovementId)) ||
            (e.caixinhaId && boxById.has(e.caixinhaId)) ||
            boxLinkedRowSet.has(e.rowId);
          if (!isCoveredByBox) {
            unlinkedPaidSavingsEntriesRunning = Math.max(0, unlinkedPaidSavingsEntriesRunning + signedSav);
          }
        }
      }
    } else if (entryAbsMonth === targetAbsMonth && row.block === 'savings' && e.status === 'paid') {
      const isCoveredByBox =
        (e.linkedCaixinhaMovementId && caixinhaMovements.some((m) => m.id === e.linkedCaixinhaMovementId)) ||
        (e.caixinhaId && boxById.has(e.caixinhaId)) ||
        boxLinkedRowSet.has(e.rowId);
      if (!isCoveredByBox) {
        unlinkedPaidSavingsEntriesRunning = Math.max(
          0,
          unlinkedPaidSavingsEntriesRunning + getSavingsEntrySignedAmount(e)
        );
      }
    }
  }

  // Movimentos de Caixinha não vinculados a lançamentos visíveis também ajustam o carryover anterior
  for (const mov of caixinhaMovements) {
    if (!Number.isFinite(mov.year) || !Number.isFinite(mov.month) || !Number.isFinite(mov.amount)) {
      continue;
    }
    if ((mov.status ?? 'paid') !== 'paid') continue;
    const linkedToVisibleEntry =
      linkedMovementIdsFromEntries.has(mov.id) ||
      Boolean(mov.linkedEntryId && visibleEntryIds.has(mov.linkedEntryId));
    if (linkedToVisibleEntry) continue;

    const movAbsMonth = Math.trunc(mov.year) * 12 + Math.min(11, Math.max(0, Math.trunc(mov.month)));
    if (movAbsMonth < targetAbsMonth) {
      const amt = Math.max(0, mov.amount);
      carryover += mov.type === 'deposit' ? -amt : amt;
    }
  }

  // Calcular saldo guardado por Caixinha até o mês em foco, com clamp cronológico >= 0 por Caixinha
  let caixinhasTotalUpToFocus = 0;
  const movementsByBox = new Map<string, CaixinhaMovement[]>();
  for (const mov of caixinhaMovements) {
    const arr = movementsByBox.get(mov.caixinhaId) ?? [];
    arr.push(mov);
    movementsByBox.set(mov.caixinhaId, arr);
  }

  for (const box of caixinhas) {
    const allBoxMovs = movementsByBox.get(box.id) ?? [];
    const paidMovsUpToTarget = allBoxMovs
      .filter((m) => {
        if (!Number.isFinite(m.year) || !Number.isFinite(m.month) || !Number.isFinite(m.amount)) return false;
        if ((m.status ?? 'paid') !== 'paid') return false;
        const mAbs = Math.trunc(m.year) * 12 + Math.min(11, Math.max(0, Math.trunc(m.month)));
        return mAbs <= targetAbsMonth;
      })
      .sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        if (a.month !== b.month) return a.month - b.month;
        if (a.day !== b.day) return a.day - b.day;
        if (a.type !== b.type) return a.type === 'deposit' ? -1 : 1;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    let boxRunning =
      Number.isFinite(box.migratedInitialBalance) && (box.migratedInitialBalance ?? 0) > 0
        ? Math.max(0, box.migratedInitialBalance ?? 0)
        : allBoxMovs.length === 0 && Number.isFinite(box.balance)
        ? Math.max(0, box.balance)
        : 0;

    for (const mov of paidMovsUpToTarget) {
      const amt = Math.max(0, mov.amount);
      if (mov.type === 'deposit') {
        boxRunning += amt;
      } else {
        boxRunning = Math.max(0, boxRunning - amt);
      }
    }

    caixinhasTotalUpToFocus += boxRunning;
  }

  return {
    previousMonthCarryover: Number(carryover.toFixed(2)),
    isolatedSavingsTotal: Number((unlinkedPaidSavingsEntriesRunning + caixinhasTotalUpToFocus).toFixed(2)),
  };
}

export function computePreviousMonthCarryover(
  totals: MatrixTotals,
  focusMonth: number,
  rows?: CategoryRow[],
  entries?: TransactionEntry[],
  year?: number
): number {
  if (rows && entries && year !== undefined) {
    return computeContinuousCarryoverAndSavings(rows, entries, year, focusMonth).previousMonthCarryover;
  }
  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  let running = 0;
  for (let m = 0; m < safeMonth; m++) {
    const inc = totals.incomeMonthly[m] ?? 0;
    const exp = totals.totalExpenseMonthly[m] ?? 0;
    const sav = totals.savingsMonthly[m] ?? 0;
    if (inc !== 0 || exp !== 0 || sav !== 0) {
      running += inc - exp - sav;
    }
  }
  return Number(running.toFixed(2));
}

export interface MonthlyBudgetForecast {
  year: number;
  month: number;
  categoryRowId: string | 'all';
  currentAccountBalance: number;
  previousMonthCarryover: number;
  availableCashWithCarryover: number;
  isolatedSavingsTotal: number;
  caixinhasTotalBalance: number;
  netCaixinhaInMonth: number;
  realizedSavingsInMonth: number;
  pendingSavingsInMonth: number;
  savingsInMonth: number;
  realizedIncome: number;
  expectedPendingIncome: number;
  totalForecastIncome: number;
  realizedExpense: number;
  spotExpenseInMonth: number;
  realizedSpotExpenseInMonth: number;
  creditPurchasesInMonth: number;
  monthInvoicesTotal: number;
  paidInvoicePaymentsInMonth: number;
  pendingRecurringDebits: number;
  pendingScheduledDebits: number;
  unpaidCardInvoices: number;
  totalPendingCommitments: number;
  totalForecastExpense: number;
  cashInHand: number;
  committedInMonth: number;
  futureNextMonthCommitments: number;
  futureNext3MonthsTotal: number;
  nextCycleYear: number;
  nextCycleMonth: number;
  projectedCarryoverToNextMonth: number;
  safeToSpendRemaining: number;
  projectedMonthClose: number;
  budgetUtilizationPct: number;
  healthStatus: 'safe' | 'attention' | 'over';
  activeRecurringDebitCount: number;
  activeRecurringIncomeCount: number;
}

export function computeMonthlyBudgetForecast(params: {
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
  year: number;
  focusMonth: number;
  categoryRowId?: string | 'all';
}): MonthlyBudgetForecast {
  const {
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
    year,
    focusMonth,
    categoryRowId = 'all',
  } = params;

  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  const rowMap = new Map(rows.map((r) => [r.id, r]));

  const hasManualAccounts = accounts.some((a) => a.status === 'active' && a.type !== 'Cartão de Crédito');
  const currentAccountBalance = Number(
    accounts
      .filter((a) => a.status === 'active' && a.type !== 'Cartão de Crédito')
      .reduce((sum, a) => sum + (Number.isFinite(a.balance) ? a.balance : 0), 0)
      .toFixed(2)
  );
  const continuous = computeContinuousCarryoverAndSavings(
    rows,
    entries,
    year,
    safeMonth,
    caixinhas,
    caixinhaMovements,
    migratedLegacySavingsRowIds
  );
  const previousMonthCarryover =
    categoryRowId === 'all' ? continuous.previousMonthCarryover : 0;
  const isolatedSavingsTotal = continuous.isolatedSavingsTotal;
  const effectiveCarryOrBalance = hasManualAccounts
    ? currentAccountBalance
    : previousMonthCarryover;

  const caixinhasTotalBalance = Number(
    caixinhas
      .reduce((sum, c) => sum + (Number.isFinite(c.balance) ? Math.max(0, c.balance) : 0), 0)
      .toFixed(2)
  );
  const netCaixinhaInMonth = Number(
    caixinhaMovements
      .filter((m) => m.year === year && m.month === safeMonth && (m.status ?? 'paid') === 'paid')
      .reduce((sum, m) => sum + (m.type === 'deposit' ? m.amount : -m.amount), 0)
      .toFixed(2)
  );

  let paidInvoicePaymentsInMonth = 0;
  entries.forEach((e) => {
    if (
      e.year === year &&
      e.month === safeMonth &&
      e.entryNature === 'invoice_payment' &&
      e.status === 'paid'
    ) {
      paidInvoicePaymentsInMonth += Number.isFinite(e.amount) ? e.amount : 0;
    }
  });
  paidInvoicePaymentsInMonth = Number(paidInvoicePaymentsInMonth.toFixed(2));

  const monthEntries = entries.filter((e) => {
    if (e.year !== year || e.month !== safeMonth) return false;
    if (isDeduplicatedEntry(e)) return false;
    if (categoryRowId !== 'all' && e.rowId !== categoryRowId) return false;
    const row = rowMap.get(e.rowId);
    return Boolean(row && !row.hidden);
  });

  const visibleMonthEntryIds = new Set(monthEntries.map((e) => e.id));
  const linkedMonthMovementIds = new Set(
    monthEntries.map((e) => e.linkedCaixinhaMovementId).filter((id): id is string => Boolean(id))
  );

  const unlinkedPaidCaixinhaInMonth =
    categoryRowId === 'all'
      ? Number(
          caixinhaMovements
            .filter(
              (m) =>
                m.year === year &&
                m.month === safeMonth &&
                (m.status ?? 'paid') === 'paid' &&
                !linkedMonthMovementIds.has(m.id) &&
                !(m.linkedEntryId && visibleMonthEntryIds.has(m.linkedEntryId))
            )
            .reduce((sum, m) => sum + (m.type === 'deposit' ? m.amount : -m.amount), 0)
            .toFixed(2)
        )
      : 0;

  let realizedIncome = 0;
  let pendingEntryIncome = 0;
  let realizedSpotExpense = 0;
  let pendingSpotExpense = 0;
  let creditEntriesInMonth = 0;
  let realizedSavingsInMonth = 0;
  let pendingSavingsInMonth = 0;

  monthEntries.forEach((e) => {
    const row = rowMap.get(e.rowId);
    if (!row) return;
    const amt = Number.isFinite(e.amount) ? e.amount : 0;
    if (row.block === 'income') {
      if (e.status === 'paid') realizedIncome += amt;
      else pendingEntryIncome += amt;
    } else if (row.block === 'fixed' || row.block === 'variable') {
      // Despesas no Crédito vão para a fatura do cartão, NÃO descontam do saldo em conta
      if (e.paymentMethod === 'credit') {
        creditEntriesInMonth += amt;
      } else {
        if (e.status === 'paid') realizedSpotExpense += amt;
        else pendingSpotExpense += amt;
      }
    } else if (row.block === 'savings') {
      const signedSav = getSavingsEntrySignedAmount(e);
      if (e.status === 'paid') realizedSavingsInMonth += signedSav;
      else pendingSavingsInMonth += signedSav;
    }
  });

  const savingsInMonth = Number((realizedSavingsInMonth + pendingSavingsInMonth).toFixed(2));
  const spotExpenseInMonth = Number((realizedSpotExpense + pendingSpotExpense).toFixed(2));

  let pendingRecurringIncome = 0;
  let pendingRecurringDebits = 0;
  let activeRecurringIncomeCount = 0;
  let activeRecurringDebitCount = 0;

  const activeBills = recurringBills.filter((b) => {
    if (b.active === false) return false;
    if (categoryRowId !== 'all' && b.categoryRowId !== categoryRowId) return false;
    return true;
  });

  activeBills.forEach((bill) => {
    const kind = bill.type ?? 'debit';
    const eff = getEffectiveRecurringStatus(bill, year, safeMonth);
    const amt = Number.isFinite(bill.amount) ? bill.amount : 0;
    if (kind === 'income') {
      activeRecurringIncomeCount += 1;
      if (eff.status !== 'paid') {
        pendingRecurringIncome += amt;
      }
    } else {
      activeRecurringDebitCount += 1;
      if (eff.status !== 'paid') {
        pendingRecurringDebits += amt;
      }
    }
  });

  const cardsOverview =
    categoryRowId === 'all'
      ? computeAllCreditCardsOverview(creditCards, cardPurchases, paidCardInvoices, year, safeMonth)
      : null;
  const unpaidCardInvoices = cardsOverview ? cardsOverview.monthUnpaidInvoice : 0;
  const monthInvoicesTotal = cardsOverview
    ? cardsOverview.monthTotalInvoice
    : Number(creditEntriesInMonth.toFixed(2));
  const creditPurchasesInMonth = Number(
    Math.max(monthInvoicesTotal, creditEntriesInMonth).toFixed(2)
  );

  const expectedPendingIncome = Number((pendingEntryIncome + pendingRecurringIncome).toFixed(2));
  const totalForecastIncome = Number((realizedIncome + expectedPendingIncome).toFixed(2));
  const totalPendingCommitments = Number(
    (pendingRecurringDebits + pendingSpotExpense + unpaidCardInvoices).toFixed(2)
  );
  const realizedExpense = Number((realizedSpotExpense + paidInvoicePaymentsInMonth).toFixed(2));
  const totalForecastExpense = Number((realizedExpense + totalPendingCommitments).toFixed(2));

  // Livre c/ Saldo Anterior: dinheiro real disponível hoje
  // Se houver contas bancárias ativas, currentAccountBalance já é atualizado a cada Pix/Débito/Fatura/Caixinha.
  // Sem contas manuais, soma-se o transportado anterior + entradas recebidas - gastos à vista pagos - faturas pagas - reservas líquidas pagas (sem dupla contagem).
  const availableCashWithCarryover = hasManualAccounts
    ? currentAccountBalance
    : Number(
        (
          previousMonthCarryover +
          realizedIncome -
          realizedSpotExpense -
          paidInvoicePaymentsInMonth -
          realizedSavingsInMonth -
          unlinkedPaidCaixinhaInMonth
        ).toFixed(2)
      );

  const cashInHand = availableCashWithCarryover;
  const committedInMonth = Number(
    (totalPendingCommitments + Math.max(0, pendingSavingsInMonth)).toFixed(2)
  );

  // Próximo ciclo (funciona continuamente em viradas de ano: Dez/2026 -> Jan/2027, 2028+)
  const nextCycle = shiftYearMonth(year, safeMonth, 1);

  let futureNextMonthCommitments = 0;
  let futureNext3MonthsTotal = 0;
  if (categoryRowId === 'all') {
    const instSummary = computeInstallmentsSummary(
      entries,
      rows,
      accounts,
      year,
      safeMonth,
      creditCards,
      cardPurchases,
      paidCardInvoices
    );

    const next1CardOverview = computeAllCreditCardsOverview(
      creditCards,
      cardPurchases,
      paidCardInvoices,
      nextCycle.year,
      nextCycle.month
    );
    const next1RecurringDebits = activeBills
      .filter((b) => (b.type ?? 'debit') === 'debit')
      .reduce((sum, b) => {
        const eff = getEffectiveRecurringStatus(b, nextCycle.year, nextCycle.month);
        return eff.status === 'paid' ? sum : sum + (Number.isFinite(b.amount) ? b.amount : 0);
      }, 0);

    const next1LedgerInstallments = instSummary.items
      .filter((it) => it.source === 'entry')
      .reduce((sum, it) => {
        const startAbs = it.year * 12 + it.month;
        const next1Abs = nextCycle.year * 12 + nextCycle.month;
        const diff = next1Abs - startAbs;
        return diff >= 1 && diff <= it.remainingCount ? sum + it.installmentAmount : sum;
      }, 0);

    const next1ScheduledEntries = entries
      .filter((e) => {
        if (e.year !== nextCycle.year || e.month !== nextCycle.month) return false;
        if (isDeduplicatedEntry(e) || e.status === 'paid' || e.paymentMethod === 'credit') return false;
        const row = rowMap.get(e.rowId);
        return Boolean(row && !row.hidden && (row.block === 'fixed' || row.block === 'variable'));
      })
      .reduce((sum, e) => sum + (Number.isFinite(e.amount) ? e.amount : 0), 0);

    futureNextMonthCommitments = Number(
      (
        next1CardOverview.monthUnpaidInvoice +
        next1RecurringDebits +
        next1LedgerInstallments +
        next1ScheduledEntries
      ).toFixed(2)
    );

    let sum3Months = 0;
    for (let offset = 1; offset <= 3; offset++) {
      const mTarget = shiftYearMonth(year, safeMonth, offset);
      const cardOv = computeAllCreditCardsOverview(
        creditCards,
        cardPurchases,
        paidCardInvoices,
        mTarget.year,
        mTarget.month
      );
      const ledgerInstAmt = instSummary.items
        .filter((it) => it.source === 'entry')
        .reduce((sum, it) => {
          const startAbs = it.year * 12 + it.month;
          const mAbs = mTarget.year * 12 + mTarget.month;
          const diff = mAbs - startAbs;
          return diff >= 1 && diff <= it.remainingCount ? sum + it.installmentAmount : sum;
        }, 0);
      const scheduledAmt = entries
        .filter((e) => {
          if (e.year !== mTarget.year || e.month !== mTarget.month) return false;
          if (isDeduplicatedEntry(e) || e.status === 'paid' || e.paymentMethod === 'credit') return false;
          const row = rowMap.get(e.rowId);
          return Boolean(row && !row.hidden && (row.block === 'fixed' || row.block === 'variable'));
        })
        .reduce((sum, e) => sum + (Number.isFinite(e.amount) ? e.amount : 0), 0);
      sum3Months += cardOv.monthUnpaidInvoice + ledgerInstAmt + scheduledAmt;
    }
    futureNext3MonthsTotal = Number(sum3Months.toFixed(2));
  }

  // Quanto ainda pode gastar após quitar pendências e faturas em aberto do mês
  const safeToSpendRemaining = Number(
    (
      availableCashWithCarryover +
      expectedPendingIncome -
      totalPendingCommitments -
      pendingSavingsInMonth
    ).toFixed(2)
  );
  const projectedMonthClose = Number(
    (totalForecastIncome - spotExpenseInMonth - monthInvoicesTotal - savingsInMonth).toFixed(2)
  );
  const projectedCarryoverToNextMonth = safeToSpendRemaining;

  const budgetBase = Math.max(0, effectiveCarryOrBalance + totalForecastIncome);
  const committedTotalForUtilization =
    spotExpenseInMonth + monthInvoicesTotal + pendingRecurringDebits + Math.max(0, savingsInMonth);
  const budgetUtilizationPct =
    budgetBase > 0
      ? Number(Math.min(180, (committedTotalForUtilization / budgetBase) * 100).toFixed(1))
      : committedTotalForUtilization > 0
      ? 100
      : 0;

  let healthStatus: MonthlyBudgetForecast['healthStatus'] = 'safe';
  if (safeToSpendRemaining < 0 || (budgetBase > 0 && budgetUtilizationPct > 100)) {
    healthStatus = 'over';
  } else if (budgetBase > 0 && budgetUtilizationPct >= 80) {
    healthStatus = 'attention';
  }

  return {
    year,
    month: safeMonth,
    categoryRowId,
    currentAccountBalance: availableCashWithCarryover,
    previousMonthCarryover,
    availableCashWithCarryover,
    isolatedSavingsTotal,
    caixinhasTotalBalance,
    netCaixinhaInMonth,
    realizedSavingsInMonth: Number(realizedSavingsInMonth.toFixed(2)),
    pendingSavingsInMonth: Number(pendingSavingsInMonth.toFixed(2)),
    savingsInMonth,
    realizedIncome: Number(realizedIncome.toFixed(2)),
    expectedPendingIncome,
    totalForecastIncome,
    realizedExpense,
    spotExpenseInMonth,
    realizedSpotExpenseInMonth: Number(realizedSpotExpense.toFixed(2)),
    creditPurchasesInMonth,
    monthInvoicesTotal: Number(monthInvoicesTotal.toFixed(2)),
    paidInvoicePaymentsInMonth,
    pendingRecurringDebits: Number(pendingRecurringDebits.toFixed(2)),
    pendingScheduledDebits: Number(pendingSpotExpense.toFixed(2)),
    unpaidCardInvoices: Number(unpaidCardInvoices.toFixed(2)),
    totalPendingCommitments,
    totalForecastExpense,
    cashInHand,
    committedInMonth,
    futureNextMonthCommitments,
    futureNext3MonthsTotal,
    nextCycleYear: nextCycle.year,
    nextCycleMonth: nextCycle.month,
    projectedCarryoverToNextMonth,
    safeToSpendRemaining,
    projectedMonthClose,
    budgetUtilizationPct,
    healthStatus,
    activeRecurringDebitCount,
    activeRecurringIncomeCount,
  };
}

export interface UpcomingCashflowAlert {
  id: string;
  kind: 'debit' | 'income';
  sourceType: 'recurring' | 'entry' | 'card_invoice';
  title: string;
  categoryLabel: string;
  amount: number;
  day: number;
  daysDiff: number;
  urgency: 'overdue' | 'today' | 'soon';
}

export function computeUpcomingCashflowAlerts(params: {
  recurringBills: RecurringBill[];
  entries: TransactionEntry[];
  creditCards: CreditCardAccount[];
  cardPurchases: CreditCardPurchase[];
  paidCardInvoices: Record<string, boolean>;
  rows: CategoryRow[];
  year: number;
  focusMonth: number;
  leadDays?: number;
  referenceDate?: Date;
}): UpcomingCashflowAlert[] {
  const {
    recurringBills,
    entries,
    creditCards,
    cardPurchases,
    paidCardInvoices,
    rows,
    year,
    focusMonth,
    leadDays = 3,
    referenceDate = new Date(),
  } = params;

  const safeMonth = Math.min(11, Math.max(0, Math.trunc(focusMonth)));
  const safeLead = Math.max(0, Math.min(30, Math.trunc(leadDays)));
  const todayYear = referenceDate.getFullYear();
  const todayMonth = referenceDate.getMonth();
  const todayDay = referenceDate.getDate();
  const isCurrentMonth = year === todayYear && safeMonth === todayMonth;
  const isPastMonth = year < todayYear || (year === todayYear && safeMonth < todayMonth);

  const rowMap = new Map(rows.map((r) => [r.id, r]));
  const alerts: UpcomingCashflowAlert[] = [];

  // 1. Active recurring debits & incomes
  recurringBills.forEach((bill) => {
    if (bill.active === false) return;
    const eff = getEffectiveRecurringStatus(bill, year, safeMonth, referenceDate, safeLead);
    if (eff.status === 'paid') return;

    const kind = bill.type ?? 'debit';
    const rowName = bill.categoryRowId ? rowMap.get(bill.categoryRowId)?.name : undefined;
    const categoryLabel = rowName ?? (kind === 'income' ? 'Recebimento Recorrente' : 'Conta Fixa');

    if (eff.status === 'overdue') {
      alerts.push({
        id: `cf-rec-${bill.id}`,
        kind,
        sourceType: 'recurring',
        title: bill.title,
        categoryLabel,
        amount: bill.amount,
        day: bill.dueDay,
        daysDiff: eff.daysUntilDue ?? -1,
        urgency: 'overdue',
      });
    } else if (isCurrentMonth && eff.daysUntilDue !== null && eff.daysUntilDue >= 0 && eff.daysUntilDue <= safeLead) {
      alerts.push({
        id: `cf-rec-${bill.id}`,
        kind,
        sourceType: 'recurring',
        title: bill.title,
        categoryLabel,
        amount: bill.amount,
        day: bill.dueDay,
        daysDiff: eff.daysUntilDue,
        urgency: eff.daysUntilDue === 0 ? 'today' : 'soon',
      });
    }
  });

  // 2. Scheduled/pending transaction entries
  entries.forEach((e) => {
    if (e.year !== year || e.month !== safeMonth || e.status === 'paid' || isDeduplicatedEntry(e)) return;
    const row = rowMap.get(e.rowId);
    if (!row || row.hidden) return;
    const kind: 'debit' | 'income' =
      row.block === 'income' || (row.block === 'savings' && isSavingsWithdrawEntry(e))
        ? 'income'
        : 'debit';
    const diff = e.day - todayDay;
    if (isPastMonth || (isCurrentMonth && diff < 0)) {
      alerts.push({
        id: `cf-ent-${e.id}`,
        kind,
        sourceType: 'entry',
        title: e.merchant || e.description,
        categoryLabel: row.name,
        amount: e.amount,
        day: e.day,
        daysDiff: isPastMonth ? -1 : diff,
        urgency: 'overdue',
      });
    } else if (isCurrentMonth && diff >= 0 && diff <= safeLead) {
      alerts.push({
        id: `cf-ent-${e.id}`,
        kind,
        sourceType: 'entry',
        title: e.merchant || e.description,
        categoryLabel: row.name,
        amount: e.amount,
        day: e.day,
        daysDiff: diff,
        urgency: diff === 0 ? 'today' : 'soon',
      });
    }
  });

  // 3. Unpaid credit card invoices due soon or overdue
  if (creditCards.length > 0) {
    const cardsOverview = computeAllCreditCardsOverview(
      creditCards,
      cardPurchases,
      paidCardInvoices,
      year,
      safeMonth
    );
    cardsOverview.summaries.forEach((s) => {
      if (s.monthInvoicePaid || s.monthInvoiceAmount <= 0) return;
      const diff = s.card.dueDay - todayDay;
      if (isPastMonth || (isCurrentMonth && diff < 0)) {
        alerts.push({
          id: `cf-card-${s.card.id}`,
          kind: 'debit',
          sourceType: 'card_invoice',
          title: `Fatura ${s.card.nickname || s.card.bankName}`,
          categoryLabel: 'Cartão de Crédito',
          amount: s.monthInvoiceAmount,
          day: s.card.dueDay,
          daysDiff: isPastMonth ? -1 : diff,
          urgency: 'overdue',
        });
      } else if (isCurrentMonth && diff >= 0 && diff <= safeLead) {
        alerts.push({
          id: `cf-card-${s.card.id}`,
          kind: 'debit',
          sourceType: 'card_invoice',
          title: `Fatura ${s.card.nickname || s.card.bankName}`,
          categoryLabel: 'Cartão de Crédito',
          amount: s.monthInvoiceAmount,
          day: s.card.dueDay,
          daysDiff: diff,
          urgency: diff === 0 ? 'today' : 'soon',
        });
      }
    });
  }

  const urgencyWeight = { overdue: 0, today: 1, soon: 2 };
  return alerts.sort((a, b) => {
    if (urgencyWeight[a.urgency] !== urgencyWeight[b.urgency]) {
      return urgencyWeight[a.urgency] - urgencyWeight[b.urgency];
    }
    return a.daysDiff - b.daysDiff;
  });
}

