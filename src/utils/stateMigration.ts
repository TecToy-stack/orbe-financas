import {
  AppSettings,
  AppState,
  BankAccount,
  CaixinhaBox,
  CaixinhaMovement,
  CategoryRow,
  CreditCardAccount,
  CreditCardPurchase,
  EntryNature,
  RecurringBill,
  TransactionEntry,
} from '../types/finance';
import { createCleanAppState } from '../data/initialData';
import { loadStoredLanguage, normalizeLanguage } from './i18n';
import { safeLocalStorageGet } from './localVault';
import { reconcileCaixinhasState } from './caixinhaSync';

export const CURRENT_APP_SCHEMA_VERSION = 5;
export const LEGACY_V1_STORAGE_KEY = 'thayllon_private_control_cf2026_v1';

function normalizeMatchText(value?: string): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isEntryDeduplicatedForMigration(e: TransactionEntry): boolean {
  if (e.entryNature === 'internal_transfer' || e.entryNature === 'invoice_payment') {
    return true;
  }
  const text = `${e.description ?? ''} ${e.merchant ?? ''} ${e.note ?? ''}`.toLowerCase();
  return (
    text.includes('transferência interna') ||
    text.includes('transferencia interna') ||
    text.includes('entre contas próprias') ||
    text.includes('entre contas proprias')
  );
}

/**
 * Lê de forma não destrutiva eventuais dados gravados na chave legada v1.
 * Nunca apaga ou sobrescreve o conteúdo original.
 */
export function readLegacyV1RawStateIfPresent(): Partial<AppState> | null {
  try {
    const raw = safeLocalStorageGet(LEGACY_V1_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    const hasRows = Array.isArray(parsed.rows) && parsed.rows.length > 0;
    const hasEntries = Array.isArray(parsed.entries) && parsed.entries.length > 0;
    if (!hasRows && !hasEntries) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Migração retroativa segura e idempotente de versões anteriores do ORBE Finanças.
 * Preserva 100% dos registros existentes (lançamentos, saldos, contas, cartões,
 * categorias personalizadas, recorrências, metas e configurações) e completa apenas
 * os novos campos estruturais sem zerar nem duplicar dados.
 */
export function migrateAppStateRetroactively(
  rawState?: Partial<AppState> | null
): AppState {
  const clean = createCleanAppState();
  if (!rawState || typeof rawState !== 'object') {
    return {
      ...clean,
      schemaVersion: CURRENT_APP_SCHEMA_VERSION,
      migratedLegacySavingsRowIds: [],
    };
  }

  const rawSettings = rawState.settings ?? ({} as Partial<AppSettings>);
  const rawFocus = Number(rawSettings.focusMonth);
  const safeFocusMonth = Number.isFinite(rawFocus)
    ? Math.min(11, Math.max(0, Math.trunc(rawFocus)))
    : clean.settings.focusMonth;
  const rawYear = Number(rawSettings.activeYear);
  const rawClosingDay = Number(rawSettings.closingDay);
  const rawAutoLock = Number(rawSettings.autoLockMinutes);
  const rawThreshold = Number(rawSettings.anomalyThresholdPct);
  const rawLeadDays = Number(rawSettings.alertLeadDays);

  const mergedSettings: AppSettings = {
    ...clean.settings,
    ...rawSettings,
    language: normalizeLanguage(rawSettings.language ?? loadStoredLanguage()),
    activeYear:
      Number.isFinite(rawYear) && rawYear >= 1900 && rawYear <= 9999
        ? Math.trunc(rawYear)
        : clean.settings.activeYear,
    focusMonth: safeFocusMonth,
    closingDay: Number.isFinite(rawClosingDay)
      ? Math.min(31, Math.max(1, Math.trunc(rawClosingDay)))
      : clean.settings.closingDay,
    autoLockMinutes: Number.isFinite(rawAutoLock)
      ? Math.max(1, Math.trunc(rawAutoLock))
      : clean.settings.autoLockMinutes,
    anomalyThresholdPct: Number.isFinite(rawThreshold)
      ? Math.max(10, rawThreshold)
      : clean.settings.anomalyThresholdPct,
    alertLeadDays: Number.isFinite(rawLeadDays)
      ? Math.min(30, Math.max(1, Math.trunc(rawLeadDays)))
      : clean.settings.alertLeadDays ?? 3,
  };
  if (mergedSettings.privacyDefaultOnBoot) {
    mergedSettings.privacyMode = true;
  }

  const rawRows = Array.isArray(rawState.rows) && rawState.rows.length > 0 ? rawState.rows : clean.rows;
  const sanitizedRows: CategoryRow[] = rawRows
    .filter((r): r is CategoryRow => Boolean(r && typeof r === 'object' && r.id && r.name))
    .map((r, idx) => ({
      ...r,
      block:
        r.block === 'income' ||
        r.block === 'fixed' ||
        r.block === 'variable' ||
        r.block === 'savings'
          ? r.block
          : 'variable',
      name: String(r.name).trim() || `CATEGORIA ${idx + 1}`,
      color: typeof r.color === 'string' && r.color.trim() ? r.color.trim() : undefined,
      icon: typeof r.icon === 'string' && r.icon.trim() ? r.icon.trim() : undefined,
      order: Number.isFinite(Number(r.order)) ? Number(r.order) : idx + 1,
      hidden: Boolean(r.hidden),
    }));

  const rowMap = new Map(sanitizedRows.map((r) => [r.id, r]));

  const sanitizedAccounts: BankAccount[] = Array.isArray(rawState.accounts)
    ? rawState.accounts.filter((a): a is BankAccount => Boolean(a && typeof a === 'object' && a.id))
    : [];

  const sanitizedCreditCards: CreditCardAccount[] = Array.isArray(rawState.creditCards)
    ? rawState.creditCards
        .filter((c): c is CreditCardAccount => Boolean(c && typeof c === 'object' && c.id && c.bankName))
        .map((c) => {
          const limit = Number(c.totalLimit);
          const closing = Number(c.closingDay);
          const due = Number(c.dueDay);
          return {
            ...c,
            bankColor: c.bankColor || '#2563EB',
            totalLimit: Number.isFinite(limit) && limit >= 0 ? Number(limit.toFixed(2)) : 0,
            closingDay: Number.isFinite(closing) ? Math.min(31, Math.max(1, Math.trunc(closing))) : 10,
            dueDay: Number.isFinite(due) ? Math.min(31, Math.max(1, Math.trunc(due))) : 17,
          };
        })
    : [];

  const sanitizedCardPurchases: CreditCardPurchase[] = Array.isArray(rawState.cardPurchases)
    ? rawState.cardPurchases
        .filter((p): p is CreditCardPurchase => Boolean(p && typeof p === 'object' && p.id && p.cardId))
        .map((p) => {
          const amt = Number(p.totalAmount);
          const inst = Number(p.installments);
          return {
            ...p,
            totalAmount: Number.isFinite(amt) && amt >= 0 ? Number(amt.toFixed(2)) : 0,
            installments: Number.isFinite(inst) ? Math.min(24, Math.max(1, Math.trunc(inst))) : 1,
          };
        })
    : [];

  const sanitizedPaidInvoices: Record<string, boolean> =
    rawState.paidCardInvoices && typeof rawState.paidCardInvoices === 'object'
      ? rawState.paidCardInvoices
      : {};

  const sanitizedRecurringBills: RecurringBill[] = Array.isArray(rawState.recurringBills)
    ? rawState.recurringBills
        .filter((b): b is RecurringBill => Boolean(b && typeof b === 'object' && b.id && b.title))
        .map((b) => {
          const amt = Number(b.amount);
          const due = Number(b.dueDay);
          return {
            ...b,
            type: b.type === 'income' ? 'income' : 'debit',
            active: b.active !== false,
            amount: Number.isFinite(amt) && amt >= 0 ? Number(amt.toFixed(2)) : 0,
            dueDay: Number.isFinite(due) ? Math.min(31, Math.max(1, Math.trunc(due))) : 15,
            statusByMonth:
              b.statusByMonth && typeof b.statusByMonth === 'object' ? b.statusByMonth : {},
          };
        })
    : [];

  const sanitizedEntries: TransactionEntry[] = Array.isArray(rawState.entries)
    ? rawState.entries
        .filter((e): e is TransactionEntry => Boolean(e && typeof e === 'object' && e.id && e.rowId))
        .map((e) => {
          const amt = Number(e.amount);
          const mo = Number(e.month);
          const dy = Number(e.day);
          const yr = Number(e.year);
          const instCur = Number(e.installmentCurrent);
          const instTot = Number(e.installmentTotal);
          const validNature: EntryNature =
            e.entryNature === 'internal_transfer' || e.entryNature === 'invoice_payment'
              ? e.entryNature
              : 'standard';

          const normalizedEntry: TransactionEntry = {
            ...e,
            year: Number.isFinite(yr) ? Math.trunc(yr) : mergedSettings.activeYear,
            month: Number.isFinite(mo) ? Math.min(11, Math.max(0, Math.trunc(mo))) : 0,
            day: Number.isFinite(dy) ? Math.min(31, Math.max(1, Math.trunc(dy))) : 15,
            amount: Number.isFinite(amt) && amt >= 0 ? amt : 0,
            entryNature: validNature,
            installmentCurrent:
              Number.isFinite(instCur) && instCur >= 1 ? Math.trunc(instCur) : undefined,
            installmentTotal:
              Number.isFinite(instTot) && instTot >= 1 ? Math.trunc(instTot) : undefined,
          };

          // Migração retroativa de vínculo de cartão em despesas de Crédito antigas (quando inequívoco)
          const row = rowMap.get(normalizedEntry.rowId);
          const isCreditExpense =
            normalizedEntry.paymentMethod === 'credit' &&
            row?.block !== 'income' &&
            validNature === 'standard';

          if (isCreditExpense && sanitizedCreditCards.length > 0) {
            let resolvedCardId = normalizedEntry.creditCardId;
            if (!resolvedCardId) {
              if (sanitizedCreditCards.length === 1) {
                resolvedCardId = sanitizedCreditCards[0].id;
              } else {
                const haystack = normalizeMatchText(
                  `${normalizedEntry.description} ${normalizedEntry.merchant ?? ''} ${normalizedEntry.note ?? ''}`
                );
                const matchingCards = sanitizedCreditCards.filter((card) => {
                  const bank = normalizeMatchText(card.bankName);
                  const nick = normalizeMatchText(card.nickname);
                  return (bank && haystack.includes(bank)) || (nick && haystack.includes(nick));
                });
                if (matchingCards.length === 1) {
                  resolvedCardId = matchingCards[0].id;
                }
              }
            }

            if (resolvedCardId) {
              normalizedEntry.creditCardId = resolvedCardId;
              if (!normalizedEntry.linkedCardPurchaseId && sanitizedCardPurchases.length > 0) {
                const targetMonthKey = `${String(normalizedEntry.year).padStart(4, '0')}-${String(
                  normalizedEntry.month + 1
                ).padStart(2, '0')}`;
                const matchedPurchase = sanitizedCardPurchases.find(
                  (p) =>
                    p.cardId === resolvedCardId &&
                    Math.abs(p.totalAmount - normalizedEntry.amount) < 0.02 &&
                    p.purchaseDate.startsWith(targetMonthKey) &&
                    normalizeMatchText(p.description) ===
                      normalizeMatchText(normalizedEntry.description || normalizedEntry.merchant)
                );
                if (matchedPurchase) {
                  normalizedEntry.linkedCardPurchaseId = matchedPurchase.id;
                }
              }
            }
          }

          return normalizedEntry;
        })
    : [];

  const sanitizedCaixinhas: CaixinhaBox[] = Array.isArray(rawState.caixinhas)
    ? rawState.caixinhas
        .filter((c): c is CaixinhaBox => Boolean(c && typeof c === 'object' && c.id && c.name))
        .map((c) => {
          const bal = Number(c.balance);
          const tgt = Number(c.targetAmount);
          const migInit = Number(c.migratedInitialBalance);
          return {
            ...c,
            name: String(c.name).trim() || 'Caixinha',
            balance: Number.isFinite(bal) && bal >= 0 ? Number(bal.toFixed(2)) : 0,
            targetAmount: Number.isFinite(tgt) && tgt > 0 ? Number(tgt.toFixed(2)) : undefined,
            migratedFromRowId:
              typeof c.migratedFromRowId === 'string' && c.migratedFromRowId.trim()
                ? c.migratedFromRowId
                : undefined,
            migratedInitialBalance:
              Number.isFinite(migInit) && migInit >= 0 ? Number(migInit.toFixed(2)) : undefined,
          };
        })
    : [];

  const sanitizedCaixinhaMovements: CaixinhaMovement[] = Array.isArray(rawState.caixinhaMovements)
    ? rawState.caixinhaMovements
        .filter(
          (m): m is CaixinhaMovement =>
            Boolean(m && typeof m === 'object' && m.id && m.caixinhaId)
        )
        .map((m) => {
          const amt = Number(m.amount);
          const yr = Number(m.year);
          const mo = Number(m.month);
          const dy = Number(m.day);
          return {
            ...m,
            type: m.type === 'withdraw' ? 'withdraw' : 'deposit',
            amount: Number.isFinite(amt) && amt >= 0 ? Number(amt.toFixed(2)) : 0,
            year: Number.isFinite(yr) ? Math.trunc(yr) : mergedSettings.activeYear,
            month: Number.isFinite(mo)
              ? Math.min(11, Math.max(0, Math.trunc(mo)))
              : mergedSettings.focusMonth,
            day: Number.isFinite(dy) ? Math.min(31, Math.max(1, Math.trunc(dy))) : 15,
          };
        })
    : [];

  const migratedLegacyIds = new Set<string>(
    Array.isArray(rawState.migratedLegacySavingsRowIds)
      ? rawState.migratedLegacySavingsRowIds.filter(
          (id): id is string => typeof id === 'string' && Boolean(id.trim())
        )
      : []
  );
  sanitizedCaixinhas.forEach((box) => {
    if (box.migratedFromRowId) {
      migratedLegacyIds.add(box.migratedFromRowId);
    }
  });

  // Migração retroativa única de reservas antigas (bloco 'savings') para Caixinhas com Guardar/Resgatar,
  // evitando duplicação de saldo ou recriação caso o usuário já tenha migrado/excluído antes.
  const shouldMigrateLegacySavings =
    !Array.isArray(rawState.caixinhas) ||
    (sanitizedCaixinhas.length === 0 &&
      sanitizedCaixinhaMovements.length === 0 &&
      !Array.isArray(rawState.migratedLegacySavingsRowIds));

  const finalCaixinhas = [...sanitizedCaixinhas];
  if (shouldMigrateLegacySavings) {
    const savingsRows = sanitizedRows.filter((r) => r.block === 'savings' && !r.hidden);
    const nowIso = new Date().toISOString();
    savingsRows.forEach((row) => {
      if (migratedLegacyIds.has(row.id)) return;
      const paidTotal = sanitizedEntries
        .filter(
          (e) =>
            e.rowId === row.id &&
            e.status === 'paid' &&
            !isEntryDeduplicatedForMigration(e)
        )
        .reduce((sum, e) => sum + e.amount, 0);

      if (paidTotal > 0) {
        const rounded = Number(paidTotal.toFixed(2));
        finalCaixinhas.push({
          id: `cx-mig-${row.id}`,
          name: row.name,
          color: row.color || '#820AD1',
          balance: rounded,
          migratedFromRowId: row.id,
          migratedInitialBalance: rounded,
          createdAt: nowIso,
        });
        migratedLegacyIds.add(row.id);
      }
    });
  }

  // Reconciliação bidirecional idempotente: vincula CaixinhaBox <-> CategoryRow('savings')
  // e CaixinhaMovement <-> TransactionEntry sem duplicar saldos nem permitir saldo negativo.
  const reconciled = reconcileCaixinhasState({
    rows: sanitizedRows,
    entries: sanitizedEntries,
    caixinhas: finalCaixinhas,
    caixinhaMovements: sanitizedCaixinhaMovements,
    activeYear: mergedSettings.activeYear,
    focusMonth: mergedSettings.focusMonth,
    migratedLegacySavingsRowIds: Array.from(migratedLegacyIds),
  });

  return {
    schemaVersion: CURRENT_APP_SCHEMA_VERSION,
    rows: reconciled.rows,
    entries: reconciled.entries,
    accounts: sanitizedAccounts,
    creditCards: sanitizedCreditCards,
    cardPurchases: sanitizedCardPurchases,
    paidCardInvoices: sanitizedPaidInvoices,
    caixinhas: reconciled.caixinhas,
    caixinhaMovements: reconciled.caixinhaMovements,
    migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
    rules: Array.isArray(rawState.rules) ? rawState.rules : clean.rules,
    goals: Array.isArray(rawState.goals) ? rawState.goals : [],
    recurringBills: sanitizedRecurringBills,
    auditLog: Array.isArray(rawState.auditLog) ? rawState.auditLog : [],
    settings: mergedSettings,
    chatHistory: Array.isArray(rawState.chatHistory) ? rawState.chatHistory : [],
  };
}
