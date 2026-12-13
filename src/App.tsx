import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AppSettings,
  AppState,
  AutoRule,
  BankAccount,
  BiometricConfig,
  CaixinhaBox,
  CaixinhaMovement,
  CategoryRow,
  CreditCardAccount,
  CreditCardPurchase,
  NavTab,
  RecurringBill,
  SavingsGoal,
  TransactionEntry,
  UserProfile,
} from './types/finance';
import {
  createCleanAppState,
  createDemo2026AppState,
  MONTH_NAMES_SHORT,
} from './data/initialData';
import {
  computeAlerts,
  computeContinuousCarryoverAndSavings,
  computeMatrixTotals,
  computeUpcomingCashflowAlerts,
  isDeduplicatedEntry,
} from './utils/financeEngine';
import {
  isSavingsWithdrawEntry,
  normalizeSavingsPaymentMethod,
  reconcileCaixinhasState,
  roundCurrency2,
} from './utils/caixinhaSync';
import { sendCashflowAlertNotification } from './utils/permissions';
import { computeCreditCardSummary, getInvoiceMonthKey } from './utils/creditCardsEngine';
import {
  AutoBackupStatus,
  createBackupSnapshotAndPersist,
  getAutoBackupStatus,
  hasOperationalDataForBackup,
  markBackupDirty,
  runAutoBackupIfDue,
} from './utils/backup';
import { clearLocalVaultCache, saveCadastralDraft, saveLocalVaultCache } from './utils/localVault';
import {
  clearActiveSessionOnLogout,
  persistActiveSessionForUser,
  restoreActiveUserSession,
  syncVaultState,
  uploadServerBackupSnapshot,
} from './utils/vaultApi';
import { migrateAppStateRetroactively } from './utils/stateMigration';
import {
  loadStoredLanguage,
  saveStoredLanguage,
} from './utils/i18n';
import {
  TableProperties,
  PlusCircle,
  CreditCard,
  Settings as SettingsIcon,
  RotateCcw,
  X,
} from 'lucide-react';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  AuthenticatedSessionPayload,
  AuthOnboardingScreen,
} from './components/AuthOnboardingScreen';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MatrixGridView } from './components/MatrixGridView';
import { CreditCardsView } from './components/CreditCardsView';
import { DownloadCenterView } from './components/DownloadCenterView';
import { SettingsView } from './components/SettingsView';
import { CellDetailDrawer } from './components/CellDetailDrawer';
import { NewEntryModal } from './components/NewEntryModal';
import { LockScreenModal } from './components/LockScreenModal';
import { ValidatedImportRow } from './utils/spreadsheetReports';

interface AuthSession {
  token: string;
  cpfId: string;
  profile: UserProfile;
  biometric: BiometricConfig;
}

function normalizeRestoredState(rawState?: Partial<AppState> | null): AppState {
  return migrateAppStateRetroactively(rawState);
}

function getBackupDataSignature(s: AppState): string {
  return JSON.stringify([
    s.entries,
    s.rows,
    s.accounts,
    s.creditCards ?? [],
    s.cardPurchases ?? [],
    s.paidCardInvoices ?? {},
    s.caixinhas ?? [],
    s.caixinhaMovements ?? [],
    s.goals,
    s.recurringBills ?? [],
  ]);
}

export default function App() {
  const [sessionRestoring, setSessionRestoring] = useState(true);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [state, setState] = useState<AppState>(() => createCleanAppState());
  const [activeTab, setActiveTab] = useState<NavTab>('matrix');
  const [settingsSubTab, setSettingsSubTab] = useState<
    'monitoring' | 'goals' | 'grid' | 'security'
  >('monitoring');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newEntryModalOpen, setNewEntryModalOpen] = useState(false);
  const [newEntryFlowType, setNewEntryFlowType] = useState<'income' | 'expense' | undefined>(
    undefined
  );
  const [newEntryVoiceAutoStart, setNewEntryVoiceAutoStart] = useState(false);
  const [cardPurchaseTrigger, setCardPurchaseTrigger] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ rowId: string; month: number } | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [autoBackupStatus, setAutoBackupStatus] = useState<AutoBackupStatus | null>(null);
  const [undoToast, setUndoToast] = useState<{
    id: string;
    label: string;
    restore?: () => void;
  } | null>(null);

  const syncTimeoutRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const skipNextSyncRef = useRef(false);
  const lastBackupDataSigRef = useRef<string>('');
  const stateRef = useRef(state);
  stateRef.current = state;

  const triggerUndoToast = (label: string, restore?: () => void) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    const toastId = `undo-${Date.now()}`;
    setUndoToast({ id: toastId, label, restore });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast((cur) => (cur?.id === toastId ? null : cur));
    }, 6500);
  };

  // Preserva usuário ativo e dados migrados ao abrir ou atualizar o app/PWA sem exigir recriar conta
  useEffect(() => {
    let active = true;
    restoreActiveUserSession()
      .then((restored) => {
        if (!active || !restored) return;
        const normalized = normalizeRestoredState(restored.appState);
        skipNextSyncRef.current = true;
        lastBackupDataSigRef.current = getBackupDataSignature(normalized);
        setState(normalized);
        setAuthSession({
          token: restored.token,
          cpfId: restored.cpfId,
          profile: restored.profile,
          biometric: restored.biometric,
        });
        setIsLocked(false);
      })
      .catch(() => {
        // Fallback silencioso para tela de autenticação caso não haja cofre prévio
      })
      .finally(() => {
        if (active) setSessionRestoring(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Theme class sync (light default, dark optional)
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', state.settings.theme === 'dark');
  }, [state.settings.theme]);

  // Language persistence & document lang attribute sync
  useEffect(() => {
    saveStoredLanguage(state.settings.language);
  }, [state.settings.language]);

  // Persist to IndexedDB cache + Server Vault (debounced) whenever authenticated state updates
  useEffect(() => {
    if (!authSession) return;
    void saveLocalVaultCache(authSession.cpfId, state);

    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      lastBackupDataSigRef.current = getBackupDataSignature(state);
      return;
    }

    const currentSig = getBackupDataSignature(state);
    if (currentSig !== lastBackupDataSigRef.current) {
      lastBackupDataSigRef.current = currentSig;
      if (hasOperationalDataForBackup(state)) {
        markBackupDirty(authSession.cpfId);
      }
    }

    if (syncTimeoutRef.current !== null) {
      window.clearTimeout(syncTimeoutRef.current);
    }

    const tokenSnapshot = authSession.token;
    const stateSnapshot = state;
    syncTimeoutRef.current = window.setTimeout(() => {
      void syncVaultState(tokenSnapshot, stateSnapshot);
    }, 350);

    return () => {
      if (syncTimeoutRef.current !== null) {
        window.clearTimeout(syncTimeoutRef.current);
      }
    };
  }, [state, authSession]);

  // Auto-Lock timer when authenticated
  useEffect(() => {
    if (!authSession || isLocked) return;
    const ms = Math.max(1, state.settings.autoLockMinutes) * 60 * 1000;
    let timer = window.setTimeout(() => setIsLocked(true), ms);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsLocked(true), ms);
    };

    window.addEventListener('pointerdown', resetTimer);
    window.addEventListener('keydown', resetTimer);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
    };
  }, [authSession, state.settings.autoLockMinutes, isLocked]);

  // Auto-Lock immediately when app goes to background / tab minimized / screen locked
  useEffect(() => {
    if (!authSession || !state.settings.lockOnBackground || isLocked) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIsLocked(true);
      }
    };
    const handleBackgroundEvent = () => {
      setIsLocked(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('pause', handleBackgroundEvent);
    window.addEventListener('pagehide', handleBackgroundEvent);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('pause', handleBackgroundEvent);
      window.removeEventListener('pagehide', handleBackgroundEvent);
    };
  }, [authSession, state.settings.lockOnBackground, isLocked]);

  // 24-hour Automatic Backup Scheduler (IndexedDB + Authenticated Server Vault)
  useEffect(() => {
    if (!authSession) {
      setAutoBackupStatus(null);
      return;
    }

    const executeCheck = async () => {
      try {
        const res = await runAutoBackupIfDue(
          authSession.cpfId,
          stateRef.current,
          authSession.profile,
          (sanitizedState, source) =>
            uploadServerBackupSnapshot(authSession.token, sanitizedState, source)
        );
        setAutoBackupStatus(res.status);
      } catch {
        const fallback = await getAutoBackupStatus(authSession.cpfId);
        setAutoBackupStatus(fallback);
      }
    };

    void executeCheck();
    const interval = window.setInterval(() => {
      void executeCheck();
    }, 5 * 60 * 1000);

    return () => window.clearInterval(interval);
  }, [authSession]);

  const totals = useMemo(
    () => computeMatrixTotals(state.rows, state.entries, state.settings.activeYear),
    [state.rows, state.entries, state.settings.activeYear]
  );

  const carryoverAndSavings = useMemo(
    () =>
      computeContinuousCarryoverAndSavings(
        state.rows,
        state.entries,
        state.settings.activeYear,
        state.settings.focusMonth ?? 10,
        state.caixinhas ?? [],
        state.caixinhaMovements ?? [],
        state.migratedLegacySavingsRowIds ?? []
      ),
    [
      state.rows,
      state.entries,
      state.settings.activeYear,
      state.settings.focusMonth,
      state.caixinhas,
      state.caixinhaMovements,
      state.migratedLegacySavingsRowIds,
    ]
  );

  const alerts = useMemo(
    () => computeAlerts(state.rows, state.entries, totals, state.settings),
    [state.rows, state.entries, totals, state.settings]
  );

  // Dispatch daily deduplicated local/browser notifications for due/upcoming cashflow alerts
  useEffect(() => {
    if (!authSession || isLocked || state.settings.notificationsEnabled === false) return;
    const upcoming = computeUpcomingCashflowAlerts({
      recurringBills: state.recurringBills ?? [],
      entries: state.entries,
      creditCards: state.creditCards ?? [],
      cardPurchases: state.cardPurchases ?? [],
      paidCardInvoices: state.paidCardInvoices ?? {},
      rows: state.rows,
      year: state.settings.activeYear,
      focusMonth: state.settings.focusMonth ?? new Date().getMonth(),
      leadDays: state.settings.alertLeadDays ?? 3,
    });
    upcoming.slice(0, 4).forEach((item) => {
      const prefix =
        item.kind === 'income'
          ? 'Recebimento previsto'
          : item.urgency === 'overdue'
          ? 'Débito vencido'
          : item.urgency === 'today'
          ? 'Vence hoje'
          : `Vence em ${item.daysDiff} dia(s)`;
      const formattedAmt = new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(item.amount);
      void sendCashflowAlertNotification(
        `${prefix}: ${item.title}`,
        `${item.categoryLabel} · ${formattedAmt} (Dia ${String(item.day).padStart(2, '0')})`,
        item.id
      );
    });
  }, [
    authSession,
    isLocked,
    state.settings.notificationsEnabled,
    state.settings.alertLeadDays,
    state.settings.activeYear,
    state.settings.focusMonth,
    state.recurringBills,
    state.entries,
    state.creditCards,
    state.cardPurchases,
    state.paidCardInvoices,
    state.rows,
  ]);

  const handleAuthenticated = (payload: AuthenticatedSessionPayload) => {
    const normalized = normalizeRestoredState(payload.appState);
    skipNextSyncRef.current = true;
    lastBackupDataSigRef.current = getBackupDataSignature(normalized);
    setState(normalized);
    setAuthSession({
      token: payload.token,
      cpfId: payload.cpfId,
      profile: payload.profile,
      biometric: payload.biometric,
    });
    void persistActiveSessionForUser(payload.cpfId);
    saveCadastralDraft({
      fullName: payload.profile.fullName,
    });
    setActiveTab('matrix');
    setIsLocked(false);
    setSessionRestoring(false);
    setSelectedCell(null);
  };

  const handleLogout = () => {
    if (syncTimeoutRef.current !== null) {
      window.clearTimeout(syncTimeoutRef.current);
    }
    void clearActiveSessionOnLogout();
    setAuthSession(null);
    setState(createCleanAppState());
    setIsLocked(false);
    setSelectedCell(null);
    setNewEntryModalOpen(false);
    setNewEntryFlowType(undefined);
    setNewEntryVoiceAutoStart(false);
    setCardPurchaseTrigger(0);
    setUndoToast(null);
    setMobileMenuOpen(false);
    setActiveTab('matrix');
  };

  const handleTestReinstallRecovery = async () => {
    if (!authSession) return;
    const currentCpfId = authSession.cpfId;
    const tokenSnapshot = authSession.token;
    const stateSnapshot = state;

    // Garante flush final no servidor/cofre antes de simular desinstalação local
    try {
      await syncVaultState(tokenSnapshot, stateSnapshot);
    } catch {
      // Ignore
    }

    await clearLocalVaultCache(currentCpfId);
    handleLogout();
  };

  if (sessionRestoring && !authSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#090D16] text-white px-6 text-center gap-3">
        <div className="h-10 w-10 rounded-2xl bg-[#111827] border border-[#C9A86A]/40 flex items-center justify-center">
          <div className="h-4 w-4 rounded-full border-2 border-[#C9A86A] border-t-transparent animate-spin" />
        </div>
        <p className="text-sm font-semibold tracking-wide text-slate-200">ORBE Finanças</p>
        <p className="text-xs text-slate-400">Restaurando seu cofre local...</p>
      </div>
    );
  }

  if (!authSession) {
    const authLang = loadStoredLanguage();
    return (
      <>
        <AuthOnboardingScreen key={authLang} language={authLang} onAuthenticated={handleAuthenticated} />
        <OfflineIndicator language={authLang} />
      </>
    );
  }

  const updateSettings = (patch: Partial<AppSettings>) => {
    if (patch.language) {
      saveStoredLanguage(patch.language);
    }
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const computeEffectiveBankDeltaForEntry = (
    item: TransactionEntry,
    row: CategoryRow | undefined
  ): number => {
    if (
      item.entryNature === 'invoice_payment' &&
      item.status === 'paid' &&
      item.paymentMethod !== 'credit' &&
      item.accountId &&
      item.accountId !== 'manual'
    ) {
      return -roundCurrency2(Math.max(0, item.amount));
    }
    if (
      !row ||
      item.status !== 'paid' ||
      item.paymentMethod === 'credit' ||
      isDeduplicatedEntry(item) ||
      !item.accountId ||
      item.accountId === 'manual'
    ) {
      return 0;
    }
    if (row.block === 'income') return roundCurrency2(Math.max(0, item.amount));
    if (row.block === 'savings') {
      return isSavingsWithdrawEntry(item)
        ? roundCurrency2(Math.max(0, item.amount))
        : -roundCurrency2(Math.max(0, item.amount));
    }
    return -roundCurrency2(Math.max(0, item.amount));
  };

  const applyAccountDeltas = (
    accounts: BankAccount[],
    deltas: Map<string, number>,
    nowIso: string
  ): BankAccount[] => {
    if (deltas.size === 0) return accounts;
    return accounts.map((acc) => {
      if (acc.status !== 'active' || acc.type === 'Cartão de Crédito') return acc;
      const d = deltas.get(acc.id);
      if (!d || Math.abs(d) < 0.0001) return acc;
      return {
        ...acc,
        balance: roundCurrency2(acc.balance + d),
        lastSync: nowIso,
      };
    });
  };

  const handleAddEntry = (
    entry: Omit<TransactionEntry, 'id' | 'createdAt'>,
    options?: { cardInstallments?: number }
  ) => {
    const nowIso = new Date().toISOString();
    const newEntryId = `ent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let clampedNotice: string | null = null;

    setState((prev) => {
      const matchedRow = prev.rows.find((r) => r.id === entry.rowId);
      const isIncome = matchedRow?.block === 'income';
      const isSavings = matchedRow?.block === 'savings';
      const isCreditExpense = !isIncome && !isSavings && entry.paymentMethod === 'credit';

      let linkedPurchase: CreditCardPurchase | null = null;
      if (isCreditExpense && entry.creditCardId) {
        const installments = Math.min(
          24,
          Math.max(1, Math.trunc(options?.cardInstallments ?? entry.installmentTotal ?? 1))
        );
        const purchaseDate = `${String(entry.year).padStart(4, '0')}-${String(
          entry.month + 1
        ).padStart(2, '0')}-${String(entry.day).padStart(2, '0')}`;
        linkedPurchase = {
          id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          cardId: entry.creditCardId,
          description: entry.description || entry.merchant || matchedRow?.name || 'Compra no Cartão',
          totalAmount: Number(entry.amount.toFixed(2)),
          installments,
          purchaseDate,
          category: matchedRow?.name ?? 'Outros',
          createdAt: nowIso,
        };
      }

      const resolvedCaixinhaId = isSavings
        ? entry.caixinhaId ||
          (prev.caixinhas ?? []).find(
            (c) => c.linkedRowId === entry.rowId || c.migratedFromRowId === entry.rowId
          )?.id
        : undefined;
      const resolvedCaixinhaOp = isSavings
        ? entry.caixinhaOperation ?? (isSavingsWithdrawEntry(entry) ? 'withdraw' : 'deposit')
        : undefined;

      const newItem: TransactionEntry = {
        ...entry,
        id: newEntryId,
        createdAt: nowIso,
        paymentMethod: isSavings
          ? normalizeSavingsPaymentMethod(entry.paymentMethod)
          : entry.paymentMethod,
        entryNature: isSavings ? 'standard' : entry.entryNature,
        creditCardId: isSavings ? undefined : entry.creditCardId,
        caixinhaId: resolvedCaixinhaId,
        caixinhaOperation: resolvedCaixinhaOp,
        accountId: isCreditExpense ? 'manual' : entry.accountId,
        linkedCardPurchaseId: linkedPurchase?.id ?? entry.linkedCardPurchaseId,
      };

      const reconciled = reconcileCaixinhasState({
        rows: prev.rows,
        entries: [...prev.entries, newItem],
        caixinhas: prev.caixinhas ?? [],
        caixinhaMovements: prev.caixinhaMovements ?? [],
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });

      const finalNewEntry = reconciled.entries.find((e) => e.id === newEntryId) ?? newItem;
      const finalMatchedRow = reconciled.rows.find((r) => r.id === finalNewEntry.rowId) ?? matchedRow;

      if (reconciled.clampedWithdrawals.some((c) => c.entryId === newEntryId)) {
        const clamped = reconciled.clampedWithdrawals.find((c) => c.entryId === newEntryId)!;
        clampedNotice = `Resgate limitado ao saldo da Caixinha (R$ ${clamped.clampedAmount.toFixed(2).replace('.', ',')}).`;
      }

      // Apenas pagamentos à vista (Pix, Débito, Dinheiro, Transferência) já efetivados alteram o saldo da conta bancária.
      const deltas = new Map<string, number>();
      const bankDelta = computeEffectiveBankDeltaForEntry(finalNewEntry, finalMatchedRow);
      if (bankDelta !== 0 && finalNewEntry.accountId && finalNewEntry.accountId !== 'manual') {
        deltas.set(finalNewEntry.accountId, bankDelta);
      }

      return {
        ...prev,
        rows: reconciled.rows,
        accounts: applyAccountDeltas(prev.accounts, deltas, nowIso),
        entries: reconciled.entries,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
        cardPurchases: linkedPurchase
          ? [...(prev.cardPurchases ?? []), linkedPurchase]
          : prev.cardPurchases,
      };
    });

    if (clampedNotice) {
      triggerUndoToast(clampedNotice);
    }
  };

  const handleUpdateEntry = (id: string, patch: Partial<TransactionEntry>) => {
    const nowIso = new Date().toISOString();
    let clampedNotice: string | null = null;

    setState((prev) => {
      const existing = prev.entries.find((e) => e.id === id);
      if (!existing) return prev;

      const oldRow = prev.rows.find((r) => r.id === existing.rowId);
      let nextRowId = patch.rowId ?? existing.rowId;
      let targetRow = prev.rows.find((r) => r.id === nextRowId);

      // Se o usuário mudou caixinhaId, alinhar rowId com a linha da Caixinha selecionada
      if (patch.caixinhaId && patch.caixinhaId !== existing.caixinhaId) {
        const boxById = (prev.caixinhas ?? []).find((c) => c.id === patch.caixinhaId);
        if (boxById?.linkedRowId) {
          nextRowId = boxById.linkedRowId;
          targetRow = prev.rows.find((r) => r.id === nextRowId) ?? targetRow;
        }
      }

      const isTargetSavings = targetRow?.block === 'savings';
      const isTargetIncome = targetRow?.block === 'income';
      const resolvedBoxForTargetRow = isTargetSavings
        ? (prev.caixinhas ?? []).find(
            (c) =>
              c.id === (patch.caixinhaId ?? existing.caixinhaId) ||
              c.linkedRowId === nextRowId ||
              c.migratedFromRowId === nextRowId
          )
        : undefined;

      const rawMethod = isTargetSavings
        ? normalizeSavingsPaymentMethod(patch.paymentMethod ?? existing.paymentMethod)
        : patch.paymentMethod ?? existing.paymentMethod;
      const nextPaymentMethod = isTargetIncome && rawMethod === 'credit' ? 'pix' : rawMethod;
      const nextEntryNature = isTargetSavings ? 'standard' : patch.entryNature ?? existing.entryNature;
      const isTargetCreditExpense =
        !isTargetSavings &&
        !isTargetIncome &&
        nextPaymentMethod === 'credit' &&
        (nextEntryNature ?? 'standard') === 'standard';
      const nextCreditCardId = isTargetCreditExpense
        ? patch.creditCardId ?? existing.creditCardId
        : undefined;

      let nextCardPurchases = prev.cardPurchases ?? [];
      let nextLinkedCardPurchaseId = existing.linkedCardPurchaseId;

      if (existing.linkedCardPurchaseId) {
        if (!isTargetCreditExpense || !nextCreditCardId) {
          nextCardPurchases = nextCardPurchases.filter(
            (p) => p.id !== existing.linkedCardPurchaseId
          );
          nextLinkedCardPurchaseId = undefined;
        } else {
          const nextAmount = roundCurrency2(Math.max(0, patch.amount ?? existing.amount));
          const nextYear = patch.year ?? existing.year;
          const nextMonth = patch.month ?? existing.month;
          const nextDay = patch.day ?? existing.day;
          const nextPurchaseDate = `${String(nextYear).padStart(4, '0')}-${String(
            nextMonth + 1
          ).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
          const nextDesc =
            patch.description ??
            existing.description ??
            patch.merchant ??
            existing.merchant ??
            targetRow?.name ??
            'Compra no Cartão';

          nextCardPurchases = nextCardPurchases.map((p) => {
            if (p.id !== existing.linkedCardPurchaseId) return p;
            const nextInstallments = Math.min(
              24,
              Math.max(
                1,
                Math.trunc((patch.installmentTotal ?? existing.installmentTotal ?? p.installments) || 1)
              )
            );
            return {
              ...p,
              cardId: nextCreditCardId,
              description: nextDesc,
              totalAmount: nextAmount,
              installments: nextInstallments,
              purchaseDate: nextPurchaseDate,
              category: targetRow?.name ?? p.category,
            };
          });
        }
      } else if (isTargetCreditExpense && nextCreditCardId) {
        const nextAmount = roundCurrency2(Math.max(0, patch.amount ?? existing.amount));
        const nextYear = patch.year ?? existing.year;
        const nextMonth = patch.month ?? existing.month;
        const nextDay = patch.day ?? existing.day;
        const nextInstallments = Math.min(
          24,
          Math.max(1, Math.trunc((patch.installmentTotal ?? existing.installmentTotal) || 1))
        );
        const createdPurchase: CreditCardPurchase = {
          id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          cardId: nextCreditCardId,
          description:
            patch.description ??
            existing.description ??
            patch.merchant ??
            existing.merchant ??
            targetRow?.name ??
            'Compra no Cartão',
          totalAmount: nextAmount,
          installments: nextInstallments,
          purchaseDate: `${String(nextYear).padStart(4, '0')}-${String(nextMonth + 1).padStart(
            2,
            '0'
          )}-${String(nextDay).padStart(2, '0')}`,
          category: targetRow?.name ?? 'Outros',
          createdAt: nowIso,
        };
        nextCardPurchases = [...nextCardPurchases, createdPurchase];
        nextLinkedCardPurchaseId = createdPurchase.id;
      }

      const updated: TransactionEntry = {
        ...existing,
        ...patch,
        rowId: nextRowId,
        paymentMethod: nextPaymentMethod,
        entryNature: nextEntryNature,
        creditCardId: nextCreditCardId,
        linkedCardPurchaseId: nextLinkedCardPurchaseId,
        accountId: isTargetCreditExpense ? 'manual' : patch.accountId ?? existing.accountId,
        caixinhaId: isTargetSavings
          ? resolvedBoxForTargetRow?.id ?? patch.caixinhaId ?? existing.caixinhaId
          : undefined,
        caixinhaOperation: isTargetSavings
          ? patch.caixinhaOperation ??
            (existing.caixinhaOperation === 'withdraw' || isSavingsWithdrawEntry({ ...existing, ...patch })
              ? 'withdraw'
              : 'deposit')
          : undefined,
        linkedCaixinhaMovementId: isTargetSavings ? existing.linkedCaixinhaMovementId : undefined,
      };

      const rawMovements = !isTargetSavings && existing.linkedCaixinhaMovementId
        ? (prev.caixinhaMovements ?? []).filter(
            (m) => m.id !== existing.linkedCaixinhaMovementId && m.linkedEntryId !== existing.id
          )
        : prev.caixinhaMovements ?? [];

      const reconciled = reconcileCaixinhasState({
        rows: prev.rows,
        entries: prev.entries.map((e) => (e.id === id ? updated : e)),
        caixinhas: prev.caixinhas ?? [],
        caixinhaMovements: rawMovements,
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });

      const finalUpdated = reconciled.entries.find((e) => e.id === id) ?? updated;
      const finalNewRow = reconciled.rows.find((r) => r.id === finalUpdated.rowId);

      const clampedEdit = reconciled.clampedWithdrawals.find((c) => c.entryId === id);
      if (clampedEdit) {
        clampedNotice = `Resgate limitado ao saldo da Caixinha (R$ ${clampedEdit.clampedAmount.toFixed(2).replace('.', ',')}).`;
      }

      const oldDelta = computeEffectiveBankDeltaForEntry(existing, oldRow);
      const newDelta = computeEffectiveBankDeltaForEntry(finalUpdated, finalNewRow);
      const deltas = new Map<string, number>();
      if (oldDelta !== 0 && existing.accountId && existing.accountId !== 'manual') {
        deltas.set(existing.accountId, (deltas.get(existing.accountId) ?? 0) - oldDelta);
      }
      if (newDelta !== 0 && finalUpdated.accountId && finalUpdated.accountId !== 'manual') {
        deltas.set(finalUpdated.accountId, (deltas.get(finalUpdated.accountId) ?? 0) + newDelta);
      }

      return {
        ...prev,
        rows: reconciled.rows,
        accounts: applyAccountDeltas(prev.accounts, deltas, nowIso),
        entries: reconciled.entries,
        cardPurchases: nextCardPurchases,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
      };
    });

    window.setTimeout(() => {
      if (clampedNotice) {
        triggerUndoToast(clampedNotice);
      }
    }, 0);
  };

  const handleDeleteEntry = (id: string) => {
    const snapshot = stateRef.current;
    const removed = snapshot.entries.find((e) => e.id === id);
    if (!removed) return;

    const removedRow = snapshot.rows.find((r) => r.id === removed.rowId);
    const linkedPurchase = removed.linkedCardPurchaseId
      ? (snapshot.cardPurchases ?? []).find((p) => p.id === removed.linkedCardPurchaseId)
      : undefined;
    const removedMovements = (snapshot.caixinhaMovements ?? []).filter(
      (m) => m.id === removed.linkedCaixinhaMovementId || m.linkedEntryId === removed.id
    );

    const nowIso = new Date().toISOString();
    const removedBankDelta = computeEffectiveBankDeltaForEntry(removed, removedRow);
    const revertDelta = -removedBankDelta;

    setState((prev) => {
      const nextPaidInvoices =
        removed.entryNature === 'invoice_payment' && removed.linkedInvoiceKey
          ? { ...(prev.paidCardInvoices ?? {}), [removed.linkedInvoiceKey]: false }
          : prev.paidCardInvoices;

      const remainingEntries = prev.entries.filter((e) => e.id !== id);
      const remainingMovements = (prev.caixinhaMovements ?? []).filter(
        (m) => m.id !== removed.linkedCaixinhaMovementId && m.linkedEntryId !== removed.id
      );

      const reconciled = reconcileCaixinhasState({
        rows: prev.rows,
        entries: remainingEntries,
        caixinhas: prev.caixinhas ?? [],
        caixinhaMovements: remainingMovements,
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });

      const deltas = new Map<string, number>();
      if (revertDelta !== 0 && removed.accountId && removed.accountId !== 'manual') {
        deltas.set(removed.accountId, revertDelta);
      }
      for (const clampAdj of reconciled.clampedWithdrawals) {
        if (clampAdj.status === 'paid' && clampAdj.accountId && clampAdj.accountId !== 'manual') {
          deltas.set(
            clampAdj.accountId,
            (deltas.get(clampAdj.accountId) ?? 0) - clampAdj.excessRemoved
          );
        }
      }

      return {
        ...prev,
        rows: reconciled.rows,
        accounts: applyAccountDeltas(prev.accounts, deltas, nowIso),
        entries: reconciled.entries,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
        cardPurchases: linkedPurchase
          ? (prev.cardPurchases ?? []).filter((p) => p.id !== linkedPurchase.id)
          : prev.cardPurchases,
        paidCardInvoices: nextPaidInvoices,
      };
    });

    triggerUndoToast(`Lançamento "${removed.merchant || removed.description}" removido`, () => {
      const undoNow = new Date().toISOString();
      setState((prev) => {
        const restoredEntries = prev.entries.some((e) => e.id === removed.id)
          ? prev.entries
          : [...prev.entries, removed];
        const restoredMovements = [
          ...(prev.caixinhaMovements ?? []),
          ...removedMovements.filter(
            (rm) => !(prev.caixinhaMovements ?? []).some((m) => m.id === rm.id)
          ),
        ];
        const reconciled = reconcileCaixinhasState({
          rows: prev.rows,
          entries: restoredEntries,
          caixinhas: prev.caixinhas ?? [],
          caixinhaMovements: restoredMovements,
          activeYear: prev.settings.activeYear,
          focusMonth: prev.settings.focusMonth,
          migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
        });

        const deltas = new Map<string, number>();
        if (revertDelta !== 0 && removed.accountId && removed.accountId !== 'manual') {
          deltas.set(removed.accountId, -revertDelta);
        }

        return {
          ...prev,
          rows: reconciled.rows,
          accounts: applyAccountDeltas(prev.accounts, deltas, undoNow),
          entries: reconciled.entries,
          caixinhas: reconciled.caixinhas,
          caixinhaMovements: reconciled.caixinhaMovements,
          migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
          cardPurchases:
            linkedPurchase && !(prev.cardPurchases ?? []).some((p) => p.id === linkedPurchase.id)
              ? [...(prev.cardPurchases ?? []), linkedPurchase]
              : prev.cardPurchases,
          paidCardInvoices:
            removed.entryNature === 'invoice_payment' && removed.linkedInvoiceKey
              ? { ...(prev.paidCardInvoices ?? {}), [removed.linkedInvoiceKey]: true }
              : prev.paidCardInvoices,
        };
      });
    });
  };

  const handleDuplicateEntryById = (id: string) => {
    const source = stateRef.current.entries.find((e) => e.id === id);
    if (!source) return;
    handleAddEntry(
      {
        rowId: source.rowId,
        year: source.year,
        month: source.month,
        day: source.day,
        amount: source.amount,
        description: source.description,
        merchant: source.merchant,
        paymentMethod: source.paymentMethod,
        entryNature: source.entryNature,
        creditCardId: source.creditCardId,
        caixinhaId: source.caixinhaId,
        caixinhaOperation: source.caixinhaOperation,
        installments: source.installments,
        installmentCurrent: source.installmentCurrent,
        installmentTotal: source.installmentTotal,
        accountId: source.accountId,
        source: 'manual',
        status: source.status,
        note: source.note,
      },
      source.paymentMethod === 'credit' && source.creditCardId
        ? { cardInstallments: source.installmentTotal ?? 1 }
        : undefined
    );
  };

  const handleReplaceCellTotal = (rowId: string, month: number, newTotal: number, note?: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const year = prev.settings.activeYear;
      const row = prev.rows.find((r) => r.id === rowId);
      const removedCellEntries = prev.entries.filter(
        (e) => e.rowId === rowId && e.month === month && e.year === year
      );
      const removedEntryIds = new Set(removedCellEntries.map((e) => e.id));
      const removedMovIds = new Set(
        removedCellEntries
          .map((e) => e.linkedCaixinhaMovementId)
          .filter((mid): mid is string => Boolean(mid))
      );

      const deltas = new Map<string, number>();
      for (const rem of removedCellEntries) {
        const bankEff = computeEffectiveBankDeltaForEntry(rem, row);
        if (bankEff !== 0 && rem.accountId && rem.accountId !== 'manual') {
          deltas.set(rem.accountId, (deltas.get(rem.accountId) ?? 0) - bankEff);
        }
      }

      const remainingEntries = prev.entries.filter((e) => !removedEntryIds.has(e.id));
      const remainingMovements = (prev.caixinhaMovements ?? []).filter(
        (m) => !removedMovIds.has(m.id) && !(m.linkedEntryId && removedEntryIds.has(m.linkedEntryId))
      );

      const isSavings = row?.block === 'savings';
      const linkedBox = isSavings
        ? (prev.caixinhas ?? []).find(
            (c) => c.linkedRowId === rowId || c.migratedFromRowId === rowId
          )
        : undefined;

      const nextEntries = [...remainingEntries];
      if (newTotal > 0) {
        const replacement: TransactionEntry = {
          id: `ent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          rowId,
          year,
          month,
          day: 15,
          amount: roundCurrency2(newTotal),
          description: `${row?.name ?? 'Lançamento'} · ${MONTH_NAMES_SHORT[month]}/${year}`,
          merchant: linkedBox?.name ?? row?.name ?? 'Ajuste Direto',
          paymentMethod: isSavings ? 'transfer' : row?.id.includes('cartao') ? 'credit' : 'debit',
          entryNature: 'standard',
          ...(isSavings
            ? {
                caixinhaId: linkedBox?.id,
                caixinhaOperation: 'deposit' as const,
              }
            : {}),
          accountId: 'manual',
          source: 'manual',
          status: month === 11 ? 'projected' : 'paid',
          note,
          createdAt: nowIso,
        };
        nextEntries.push(replacement);
      }

      const reconciled = reconcileCaixinhasState({
        rows: prev.rows,
        entries: nextEntries,
        caixinhas: prev.caixinhas ?? [],
        caixinhaMovements: remainingMovements,
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });

      return {
        ...prev,
        rows: reconciled.rows,
        accounts: applyAccountDeltas(prev.accounts, deltas, nowIso),
        entries: reconciled.entries,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
      };
    });
  };

  const handleAddRow = (row: Omit<CategoryRow, 'id' | 'order'>): CategoryRow => {
    const cleanName = row.name.trim().toUpperCase();
    const existingBlockRows = stateRef.current.rows.filter((r) => r.block === row.block);
    const maxOrder = existingBlockRows.reduce((m, r) => Math.max(m, r.order), 0);
    const nowIso = new Date().toISOString();
    const newRow: CategoryRow = {
      id: `row-${row.block}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      block: row.block,
      name: cleanName,
      color: row.color,
      icon: row.icon,
      order: maxOrder + 1,
      hidden: row.hidden,
      alertLimit: row.alertLimit,
      alertPctThreshold: row.alertPctThreshold,
      isRecurring: row.isRecurring,
    };
    setState((prev) => {
      const blockRows = prev.rows.filter((r) => r.block === row.block);
      const prevMaxOrder = blockRows.reduce((m, r) => Math.max(m, r.order), 0);
      const syncedRow: CategoryRow = {
        ...newRow,
        order: prevMaxOrder + 1,
      };
      let nextCaixinhas = prev.caixinhas ?? [];
      if (row.block === 'savings') {
        const newBox: CaixinhaBox = {
          id: `cx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: row.name.trim() || cleanName,
          color: row.color || '#820AD1',
          balance: 0,
          linkedRowId: syncedRow.id,
          createdAt: nowIso,
        };
        nextCaixinhas = [...nextCaixinhas, newBox];
      }
      return {
        ...prev,
        rows: [...prev.rows, syncedRow],
        caixinhas: nextCaixinhas,
      };
    });
    return newRow;
  };

  const handleUpdateRow = (rowId: string, patch: Partial<CategoryRow>) => {
    setState((prev) => {
      const nextRows = prev.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r));
      const updatedRow = nextRows.find((r) => r.id === rowId);
      const nextCaixinhas =
        updatedRow?.block === 'savings'
          ? (prev.caixinhas ?? []).map((box) =>
              box.linkedRowId === rowId || box.migratedFromRowId === rowId
                ? {
                    ...box,
                    name: patch.name !== undefined ? patch.name.trim() || box.name : box.name,
                    color: patch.color !== undefined ? patch.color : box.color,
                  }
                : box
            )
          : prev.caixinhas;

      return {
        ...prev,
        rows: nextRows,
        caixinhas: nextCaixinhas,
      };
    });
  };

  const handleDeleteRow = (rowId: string) => {
    const snapshot = stateRef.current;
    const removedRow = snapshot.rows.find((r) => r.id === rowId);
    if (!removedRow) return;

    const removedEntries = snapshot.entries.filter((e) => e.rowId === rowId);
    const removedEntryIds = new Set(removedEntries.map((e) => e.id));
    const removedLinkedBoxes = (snapshot.caixinhas ?? []).filter(
      (c) => c.linkedRowId === rowId || c.migratedFromRowId === rowId
    );
    const removedBoxIds = new Set(removedLinkedBoxes.map((c) => c.id));
    const removedMovements = (snapshot.caixinhaMovements ?? []).filter(
      (m) => removedBoxIds.has(m.caixinhaId) || (m.linkedEntryId && removedEntryIds.has(m.linkedEntryId))
    );
    const removedRules = snapshot.rules.filter((rule) => rule.targetRowId === rowId);
    const affectedBillIds = new Set(
      (snapshot.recurringBills ?? [])
        .filter((b) => b.categoryRowId === rowId)
        .map((b) => b.id)
    );

    const nowIso = new Date().toISOString();
    const revertDeltas = new Map<string, number>();
    for (const rem of removedEntries) {
      const eff = computeEffectiveBankDeltaForEntry(rem, removedRow);
      if (eff !== 0 && rem.accountId && rem.accountId !== 'manual') {
        revertDeltas.set(rem.accountId, (revertDeltas.get(rem.accountId) ?? 0) - eff);
      }
    }

    if (selectedCell?.rowId === rowId) {
      setSelectedCell(null);
    }

    setState((prev) => {
      const nextMigratedIds = new Set(prev.migratedLegacySavingsRowIds ?? []);
      if (removedRow.block === 'savings') {
        nextMigratedIds.add(rowId);
      }
      return {
        ...prev,
        rows: prev.rows.filter((r) => r.id !== rowId),
        accounts: applyAccountDeltas(prev.accounts, revertDeltas, nowIso),
        entries: prev.entries.filter((e) => e.rowId !== rowId),
        caixinhas: (prev.caixinhas ?? []).filter((c) => !removedBoxIds.has(c.id)),
        caixinhaMovements: (prev.caixinhaMovements ?? []).filter(
          (m) => !removedBoxIds.has(m.caixinhaId) && !(m.linkedEntryId && removedEntryIds.has(m.linkedEntryId))
        ),
        migratedLegacySavingsRowIds: Array.from(nextMigratedIds),
        rules: prev.rules.filter((rule) => rule.targetRowId !== rowId),
        recurringBills: (prev.recurringBills ?? []).map((b) =>
          b.categoryRowId === rowId ? { ...b, categoryRowId: undefined } : b
        ),
      };
    });

    triggerUndoToast(`Categoria "${removedRow.name}" excluída`, () => {
      const undoNow = new Date().toISOString();
      const redoDeltas = new Map<string, number>();
      revertDeltas.forEach((v, k) => redoDeltas.set(k, -v));

      setState((prev) => {
        const reconciled = reconcileCaixinhasState({
          rows: prev.rows.some((r) => r.id === removedRow.id)
            ? prev.rows
            : [...prev.rows, removedRow],
          entries: [
            ...prev.entries,
            ...removedEntries.filter((re) => !prev.entries.some((e) => e.id === re.id)),
          ],
          caixinhas: [
            ...(prev.caixinhas ?? []),
            ...removedLinkedBoxes.filter((rb) => !(prev.caixinhas ?? []).some((b) => b.id === rb.id)),
          ],
          caixinhaMovements: [
            ...(prev.caixinhaMovements ?? []),
            ...removedMovements.filter(
              (rm) => !(prev.caixinhaMovements ?? []).some((m) => m.id === rm.id)
            ),
          ],
          activeYear: prev.settings.activeYear,
          focusMonth: prev.settings.focusMonth,
          migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
        });

        return {
          ...prev,
          rows: reconciled.rows,
          accounts: applyAccountDeltas(prev.accounts, redoDeltas, undoNow),
          entries: reconciled.entries,
          caixinhas: reconciled.caixinhas,
          caixinhaMovements: reconciled.caixinhaMovements,
          migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
          rules: [
            ...prev.rules,
            ...removedRules.filter((rr) => !prev.rules.some((r) => r.id === rr.id)),
          ],
          recurringBills: (prev.recurringBills ?? []).map((b) =>
            affectedBillIds.has(b.id) ? { ...b, categoryRowId: removedRow.id } : b
          ),
        };
      });
    });
  };

  const handleMoveRow = (rowId: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const target = prev.rows.find((r) => r.id === rowId);
      if (!target) return prev;
      const siblings = prev.rows
        .filter((r) => r.block === target.block && !r.hidden)
        .sort((a, b) => a.order - b.order);
      const idx = siblings.findIndex((r) => r.id === rowId);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return prev;

      const other = siblings[swapIdx];
      return {
        ...prev,
        rows: prev.rows.map((r) => {
          if (r.id === target.id) return { ...r, order: other.order };
          if (r.id === other.id) return { ...r, order: target.order };
          return r;
        }),
      };
    });
  };

  const handleToggleHideRow = (rowId: string) => {
    setState((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (r.id === rowId ? { ...r, hidden: !r.hidden } : r)),
    }));
  };

  // Cartões de Crédito & Compras Parceladas
  const handleAddCard = (card: Omit<CreditCardAccount, 'id' | 'createdAt'>) => {
    const nowIso = new Date().toISOString();
    const newCard: CreditCardAccount = {
      ...card,
      id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: nowIso,
    };
    setState((prev) => ({
      ...prev,
      creditCards: [...(prev.creditCards ?? []), newCard],
      auditLog: [
        {
          id: `aud-${Date.now()}`,
          timestamp: nowIso,
          action: 'Cartão Cadastrado',
          actor: 'Titular',
          detail: `${newCard.bankName} adicionado com fechamento dia ${newCard.closingDay} e vencimento dia ${newCard.dueDay}.`,
          securityProtocol: 'Cofre Privado CPF',
          institution: newCard.bankName,
          status: 'success' as const,
          eventType: 'auth' as const,
        },
        ...prev.auditLog,
      ],
    }));
  };

  const handleUpdateCard = (cardId: string, patch: Partial<CreditCardAccount>) => {
    setState((prev) => ({
      ...prev,
      creditCards: (prev.creditCards ?? []).map((c) =>
        c.id === cardId ? { ...c, ...patch } : c
      ),
    }));
  };

  const handleDeleteCard = (cardId: string) => {
    setState((prev) => {
      const removedPurchaseIds = new Set(
        (prev.cardPurchases ?? []).filter((p) => p.cardId === cardId).map((p) => p.id)
      );
      const nextPaid: Record<string, boolean> = {};
      Object.entries(prev.paidCardInvoices ?? {}).forEach(([k, v]) => {
        if (!k.startsWith(`${cardId}:`)) {
          nextPaid[k] = v;
        }
      });
      return {
        ...prev,
        creditCards: (prev.creditCards ?? []).filter((c) => c.id !== cardId),
        cardPurchases: (prev.cardPurchases ?? []).filter((p) => p.cardId !== cardId),
        entries: prev.entries
          .filter((e) => !(e.linkedCardPurchaseId && removedPurchaseIds.has(e.linkedCardPurchaseId)))
          .map((e) => (e.creditCardId === cardId ? { ...e, creditCardId: undefined } : e)),
        paidCardInvoices: nextPaid,
      };
    });
  };

  const handleAddCardPurchase = (purchase: Omit<CreditCardPurchase, 'id' | 'createdAt'>) => {
    const newPurchase: CreditCardPurchase = {
      ...purchase,
      id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      cardPurchases: [...(prev.cardPurchases ?? []), newPurchase],
    }));
  };

  const handleUpdateCardPurchase = (purchaseId: string, patch: Partial<CreditCardPurchase>) => {
    setState((prev) => {
      const nextCardPurchases = (prev.cardPurchases ?? []).map((p) =>
        p.id === purchaseId ? { ...p, ...patch } : p
      );
      const updatedPurchase = nextCardPurchases.find((p) => p.id === purchaseId) ?? null;

      const nextEntries = updatedPurchase
        ? prev.entries.map((entry) => {
            if (entry.linkedCardPurchaseId !== purchaseId) return entry;
            const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(updatedPurchase.purchaseDate);
            const nextYear = dateMatch ? parseInt(dateMatch[1], 10) : entry.year;
            const nextMonth = dateMatch ? Math.min(11, Math.max(0, parseInt(dateMatch[2], 10) - 1)) : entry.month;
            const nextDay = dateMatch ? Math.min(31, Math.max(1, parseInt(dateMatch[3], 10))) : entry.day;
            const safeInst = Math.min(24, Math.max(1, Math.trunc(updatedPurchase.installments || 1)));
            const currentInst = Math.min(safeInst, Math.max(1, entry.installmentCurrent ?? 1));
            return {
              ...entry,
              creditCardId: updatedPurchase.cardId,
              description: updatedPurchase.description,
              merchant: updatedPurchase.description,
              amount: Number(updatedPurchase.totalAmount.toFixed(2)),
              year: nextYear,
              month: nextMonth,
              day: nextDay,
              installments: safeInst > 1 ? `${currentInst}/${safeInst}` : undefined,
              installmentCurrent: safeInst > 1 ? currentInst : undefined,
              installmentTotal: safeInst > 1 ? safeInst : undefined,
            };
          })
        : prev.entries;

      return {
        ...prev,
        cardPurchases: nextCardPurchases,
        entries: nextEntries,
      };
    });
  };

  const handleDeleteCardPurchase = (purchaseId: string) => {
    const snapshot = stateRef.current;
    const removed = (snapshot.cardPurchases ?? []).find((p) => p.id === purchaseId);
    const linkedEntries = snapshot.entries.filter((e) => e.linkedCardPurchaseId === purchaseId);
    setState((prev) => ({
      ...prev,
      cardPurchases: (prev.cardPurchases ?? []).filter((p) => p.id !== purchaseId),
      entries: prev.entries.filter((e) => e.linkedCardPurchaseId !== purchaseId),
    }));
    if (removed) {
      triggerUndoToast(`Compra "${removed.description}" removida`, () => {
        setState((prev) => ({
          ...prev,
          cardPurchases: (prev.cardPurchases ?? []).some((p) => p.id === removed.id)
            ? prev.cardPurchases
            : [...(prev.cardPurchases ?? []), removed],
          entries: [
            ...prev.entries,
            ...linkedEntries.filter((le) => !prev.entries.some((e) => e.id === le.id)),
          ],
        }));
      });
    }
  };

  const handleToggleCardInvoicePaid = (
    cardId: string,
    year: number,
    month: number,
    paymentAccountId?: string
  ) => {
    const key = getInvoiceMonthKey(cardId, year, month);
    const nowIso = new Date().toISOString();

    setState((prev) => {
      const current = Boolean(prev.paidCardInvoices?.[key]);
      const card = (prev.creditCards ?? []).find((c) => c.id === cardId);

      if (!current) {
        // Marcar fatura como paga: agora sim desconta do saldo em conta / livre
        const summary = card
          ? computeCreditCardSummary(
              card,
              prev.cardPurchases ?? [],
              prev.paidCardInvoices ?? {},
              year,
              month
            )
          : null;
        const invoiceAmount = Number((summary?.monthInvoiceAmount ?? 0).toFixed(2));
        const activeBankAccounts = prev.accounts.filter(
          (a) => a.status === 'active' && a.type !== 'Cartão de Crédito'
        );
        const resolvedAccountId =
          paymentAccountId === 'manual'
            ? 'manual'
            : paymentAccountId && activeBankAccounts.some((a) => a.id === paymentAccountId)
            ? paymentAccountId
            : activeBankAccounts[0]?.id ?? 'manual';

        const nextAccounts =
          invoiceAmount > 0 && resolvedAccountId !== 'manual'
            ? prev.accounts.map((acc) =>
                acc.id === resolvedAccountId
                  ? {
                      ...acc,
                      balance: Number((acc.balance - invoiceAmount).toFixed(2)),
                      lastSync: nowIso,
                    }
                  : acc
              )
            : prev.accounts;

        const invoiceRowId =
          prev.rows.find((r) => r.id.includes('cartao'))?.id ??
          prev.rows.find((r) => r.block === 'variable' && !r.hidden)?.id ??
          prev.rows.find((r) => r.block === 'fixed' && !r.hidden)?.id ??
          prev.rows[0]?.id ??
          'var-cartao-credito';

        const paymentEntry: TransactionEntry | null =
          invoiceAmount > 0 && card
            ? {
                id: `ent-inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                rowId: invoiceRowId,
                year,
                month,
                day: Math.min(31, Math.max(1, card.dueDay || 15)),
                amount: invoiceAmount,
                description: `Pagamento Fatura ${
                  card.nickname ? `${card.bankName} · ${card.nickname}` : card.bankName
                }`,
                merchant: `Pagamento Fatura ${card.bankName}`,
                paymentMethod: 'transfer',
                entryNature: 'invoice_payment',
                creditCardId: cardId,
                linkedInvoiceKey: key,
                accountId: resolvedAccountId,
                source: 'manual',
                status: 'paid',
                createdAt: nowIso,
              }
            : null;

        return {
          ...prev,
          accounts: nextAccounts,
          entries: paymentEntry
            ? [...prev.entries.filter((e) => e.linkedInvoiceKey !== key), paymentEntry]
            : prev.entries,
          paidCardInvoices: {
            ...(prev.paidCardInvoices ?? {}),
            [key]: true,
          },
        };
      }

      // Reabrir fatura paga: estorna o pagamento da fatura para a conta original
      const existingPayments = prev.entries.filter((e) => e.linkedInvoiceKey === key);
      let nextAccounts = prev.accounts;
      if (existingPayments.length > 0) {
        nextAccounts = prev.accounts.map((acc) => {
          if (acc.status !== 'active' || acc.type === 'Cartão de Crédito') return acc;
          const refund = existingPayments
            .filter((p) => p.status === 'paid' && p.accountId === acc.id)
            .reduce((s, p) => s + p.amount, 0);
          if (refund <= 0) return acc;
          return {
            ...acc,
            balance: Number((acc.balance + refund).toFixed(2)),
            lastSync: nowIso,
          };
        });
      }

      return {
        ...prev,
        accounts: nextAccounts,
        entries: prev.entries.filter((e) => e.linkedInvoiceKey !== key),
        paidCardInvoices: {
          ...(prev.paidCardInvoices ?? {}),
          [key]: false,
        },
      };
    });
  };

  // Caixinhas (Reservas separadas estilo Nubank: Guardar / Resgatar + sincronia 1:1 com lançamentos)
  const handleCreateCaixinha = (payload: {
    name: string;
    targetAmount?: number;
    color?: string;
  }) => {
    const nowIso = new Date().toISOString();
    const boxId = `cx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanName = payload.name.trim() || 'Caixinha';
    setState((prev) => {
      const newBox: CaixinhaBox = {
        id: boxId,
        name: cleanName,
        balance: 0,
        targetAmount:
          payload.targetAmount && payload.targetAmount > 0
            ? roundCurrency2(payload.targetAmount)
            : undefined,
        color: payload.color || '#820AD1',
        createdAt: nowIso,
      };
      const reconciled = reconcileCaixinhasState({
        rows: prev.rows,
        entries: prev.entries,
        caixinhas: [...(prev.caixinhas ?? []), newBox],
        caixinhaMovements: prev.caixinhaMovements ?? [],
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });
      return {
        ...prev,
        rows: reconciled.rows,
        entries: reconciled.entries,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
      };
    });
  };

  const handleUpdateCaixinha = (
    caixinhaId: string,
    patch: { name?: string; targetAmount?: number; color?: string }
  ) => {
    setState((prev) => {
      const existing = (prev.caixinhas ?? []).find((c) => c.id === caixinhaId);
      if (!existing) return prev;
      const nextName =
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
      const nextColor = patch.color !== undefined ? patch.color : existing.color;
      const nextTarget =
        patch.targetAmount !== undefined
          ? patch.targetAmount > 0
            ? roundCurrency2(patch.targetAmount)
            : undefined
          : existing.targetAmount;

      const nextCaixinhas = (prev.caixinhas ?? []).map((c) =>
        c.id === caixinhaId
          ? { ...c, name: nextName, color: nextColor, targetAmount: nextTarget }
          : c
      );

      const linkedRowId = existing.linkedRowId || existing.migratedFromRowId;
      const nextRows = linkedRowId
        ? prev.rows.map((r) =>
            r.id === linkedRowId
              ? {
                  ...r,
                  name: nextName.toUpperCase(),
                  color: nextColor ?? r.color,
                }
              : r
          )
        : prev.rows;

      const nextEntries = prev.entries.map((e) =>
        e.caixinhaId === caixinhaId && e.merchant === existing.name
          ? { ...e, merchant: nextName }
          : e
      );

      return {
        ...prev,
        rows: nextRows,
        entries: nextEntries,
        caixinhas: nextCaixinhas,
      };
    });
  };

  const handleDeleteCaixinha = (caixinhaId: string) => {
    const snapshot = stateRef.current;
    const removedBox = (snapshot.caixinhas ?? []).find((c) => c.id === caixinhaId);
    if (!removedBox) return;

    const removedMovements = (snapshot.caixinhaMovements ?? []).filter(
      (m) => m.caixinhaId === caixinhaId
    );
    const removedMovIds = new Set(removedMovements.map((m) => m.id));
    const removedLinkedEntries = snapshot.entries.filter(
      (e) =>
        e.caixinhaId === caixinhaId ||
        (e.linkedCaixinhaMovementId && removedMovIds.has(e.linkedCaixinhaMovementId)) ||
        (removedBox.linkedRowId && e.rowId === removedBox.linkedRowId)
    );
    const removedEntryIds = new Set(removedLinkedEntries.map((e) => e.id));

    const linkedRowId = removedBox.linkedRowId || removedBox.migratedFromRowId;
    const removedAutoRow =
      linkedRowId && linkedRowId.startsWith('row-sav-')
        ? snapshot.rows.find((r) => r.id === linkedRowId)
        : undefined;

    const nowIso = new Date().toISOString();
    const revertDeltas = new Map<string, number>();
    for (const ent of removedLinkedEntries) {
      const row = snapshot.rows.find((r) => r.id === ent.rowId);
      const eff = computeEffectiveBankDeltaForEntry(ent, row);
      if (eff !== 0 && ent.accountId && ent.accountId !== 'manual') {
        revertDeltas.set(ent.accountId, (revertDeltas.get(ent.accountId) ?? 0) - eff);
      }
    }

    setState((prev) => {
      const nextMigratedIds = new Set(prev.migratedLegacySavingsRowIds ?? []);
      if (removedBox.migratedFromRowId) nextMigratedIds.add(removedBox.migratedFromRowId);
      if (removedBox.linkedRowId) nextMigratedIds.add(removedBox.linkedRowId);

      const nextRows = removedAutoRow
        ? prev.rows.filter((r) => r.id !== removedAutoRow.id)
        : prev.rows;

      return {
        ...prev,
        rows: nextRows,
        accounts: applyAccountDeltas(prev.accounts, revertDeltas, nowIso),
        entries: prev.entries.filter((e) => !removedEntryIds.has(e.id)),
        caixinhas: (prev.caixinhas ?? []).filter((c) => c.id !== caixinhaId),
        caixinhaMovements: (prev.caixinhaMovements ?? []).filter(
          (m) => m.caixinhaId !== caixinhaId
        ),
        migratedLegacySavingsRowIds: Array.from(nextMigratedIds),
      };
    });

    triggerUndoToast(`Caixinha "${removedBox.name}" excluída`, () => {
      const undoNow = new Date().toISOString();
      const redoDeltas = new Map<string, number>();
      revertDeltas.forEach((v, k) => redoDeltas.set(k, -v));

      setState((prev) => {
        const reconciled = reconcileCaixinhasState({
          rows:
            removedAutoRow && !prev.rows.some((r) => r.id === removedAutoRow.id)
              ? [...prev.rows, removedAutoRow]
              : prev.rows,
          entries: [
            ...prev.entries,
            ...removedLinkedEntries.filter((re) => !prev.entries.some((e) => e.id === re.id)),
          ],
          caixinhas: (prev.caixinhas ?? []).some((c) => c.id === removedBox.id)
            ? prev.caixinhas ?? []
            : [...(prev.caixinhas ?? []), removedBox],
          caixinhaMovements: [
            ...(prev.caixinhaMovements ?? []),
            ...removedMovements.filter(
              (rm) => !(prev.caixinhaMovements ?? []).some((m) => m.id === rm.id)
            ),
          ],
          activeYear: prev.settings.activeYear,
          focusMonth: prev.settings.focusMonth,
          migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
        });

        return {
          ...prev,
          rows: reconciled.rows,
          accounts: applyAccountDeltas(prev.accounts, redoDeltas, undoNow),
          entries: reconciled.entries,
          caixinhas: reconciled.caixinhas,
          caixinhaMovements: reconciled.caixinhaMovements,
          migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
        };
      });
    });
  };

  const handleMoveCaixinha = (payload: {
    caixinhaId: string;
    type: 'deposit' | 'withdraw';
    amount: number;
    accountId?: string;
    note?: string;
    year?: number;
    month?: number;
    day?: number;
  }) => {
    const nowIso = new Date().toISOString();
    let feedbackNotice: string | null = null;

    setState((prev) => {
      const box = (prev.caixinhas ?? []).find((c) => c.id === payload.caixinhaId);
      if (!box) return prev;
      const rawAmount = Number(payload.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) return prev;
      const requested = roundCurrency2(rawAmount);
      const clampedAmount =
        payload.type === 'withdraw'
          ? roundCurrency2(Math.min(Math.max(0, box.balance), requested))
          : requested;
      if (clampedAmount <= 0) {
        feedbackNotice = `Saldo insuficiente na Caixinha "${box.name}" para resgate.`;
        return prev;
      }
      if (payload.type === 'withdraw' && clampedAmount < requested) {
        feedbackNotice = `Resgate limitado ao saldo disponível em "${box.name}" (R$ ${clampedAmount
          .toFixed(2)
          .replace('.', ',')}).`;
      }

      const movId = `cxm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entId = `tx-cx-${movId}`;
      const targetYear = payload.year ?? prev.settings.activeYear;
      const targetMonth = Math.min(
        11,
        Math.max(0, Math.trunc(payload.month ?? prev.settings.focusMonth ?? 0))
      );
      const targetDay = Math.min(
        31,
        Math.max(1, Math.trunc(payload.day ?? new Date().getDate()))
      );
      const targetAccId = payload.accountId || 'manual';
      const cleanNote = payload.note?.trim();

      const movement: CaixinhaMovement = {
        id: movId,
        caixinhaId: box.id,
        type: payload.type,
        amount: clampedAmount,
        year: targetYear,
        month: targetMonth,
        day: targetDay,
        accountId: targetAccId,
        note: cleanNote,
        linkedEntryId: entId,
        status: 'paid',
        createdAt: nowIso,
      };

      const targetRowId =
        box.linkedRowId && prev.rows.some((r) => r.id === box.linkedRowId && r.block === 'savings')
          ? box.linkedRowId
          : prev.rows.find((r) => r.block === 'savings')?.id ?? `row-sav-${box.id}`;

      const linkedEntry: TransactionEntry = {
        id: entId,
        rowId: targetRowId,
        year: targetYear,
        month: targetMonth,
        day: targetDay,
        amount: clampedAmount,
        description:
          cleanNote ||
          (payload.type === 'withdraw'
            ? `Resgate Caixinha · ${box.name}`
            : `Aporte Caixinha · ${box.name}`),
        merchant: box.name,
        paymentMethod: 'transfer',
        entryNature: 'standard',
        caixinhaId: box.id,
        caixinhaOperation: payload.type,
        linkedCaixinhaMovementId: movId,
        accountId: targetAccId,
        source: 'manual',
        status: 'paid',
        note: cleanNote,
        createdAt: nowIso,
      };

      const reconciled = reconcileCaixinhasState({
        rows: prev.rows,
        entries: [...prev.entries, linkedEntry],
        caixinhas: prev.caixinhas ?? [],
        caixinhaMovements: [...(prev.caixinhaMovements ?? []), movement],
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });

      const finalEntry = reconciled.entries.find((e) => e.id === entId) ?? linkedEntry;
      const deltas = new Map<string, number>();
      if (targetAccId !== 'manual') {
        const effectiveAmt = finalEntry.amount;
        const deltaAcc = payload.type === 'deposit' ? -effectiveAmt : effectiveAmt;
        if (deltaAcc !== 0) {
          deltas.set(targetAccId, deltaAcc);
        }
      }

      return {
        ...prev,
        rows: reconciled.rows,
        accounts: applyAccountDeltas(prev.accounts, deltas, nowIso),
        entries: reconciled.entries,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
      };
    });

    if (feedbackNotice) {
      triggerUndoToast(feedbackNotice);
    }
  };

  // Auto Rules
  const handleAddRule = (rule: Omit<AutoRule, 'id'>) => {
    setState((prev) => ({
      ...prev,
      rules: [...prev.rules, { ...rule, id: `rule-${Date.now()}` }],
    }));
  };

  const handleToggleRule = (ruleId: string) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)),
    }));
  };

  const handleDeleteRule = (ruleId: string) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.filter((r) => r.id !== ruleId),
    }));
  };

  // Savings Goals
  const handleAddGoal = (goal: Omit<SavingsGoal, 'id' | 'createdAt'>) => {
    setState((prev) => ({
      ...prev,
      goals: [
        ...prev.goals,
        { ...goal, id: `goal-${Date.now()}`, createdAt: new Date().toISOString() },
      ],
    }));
  };

  const handleUpdateGoal = (goalId: string, patch: Partial<SavingsGoal>) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === goalId ? { ...g, ...patch } : g)),
    }));
  };

  const handleDeleteGoal = (goalId: string) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== goalId),
    }));
  };

  // Recurring Bills
  const handleAddRecurringBill = (bill: Omit<RecurringBill, 'id' | 'createdAt'>) => {
    const newBill: RecurringBill = {
      ...bill,
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      recurringBills: [...(prev.recurringBills ?? []), newBill],
    }));
  };

  const handleUpdateRecurringBill = (id: string, patch: Partial<RecurringBill>) => {
    setState((prev) => ({
      ...prev,
      recurringBills: (prev.recurringBills ?? []).map((b) =>
        b.id === id ? { ...b, ...patch } : b
      ),
    }));
  };

  const handleDeleteRecurringBill = (id: string) => {
    const removed = (stateRef.current.recurringBills ?? []).find((b) => b.id === id);
    setState((prev) => ({
      ...prev,
      recurringBills: (prev.recurringBills ?? []).filter((b) => b.id !== id),
    }));
    if (removed) {
      triggerUndoToast(`Recorrência "${removed.title}" removida`, () => {
        setState((prev) =>
          (prev.recurringBills ?? []).some((b) => b.id === removed.id)
            ? prev
            : { ...prev, recurringBills: [...(prev.recurringBills ?? []), removed] }
        );
      });
    }
  };

  // Explicit Demo 2026 & Zero-Data Handlers
  const handleLoadDemo2026Data = () => {
    const demo = createDemo2026AppState();
    setSelectedCell(null);
    setState((prev) => ({
      ...demo,
      settings: {
        ...demo.settings,
        language: prev.settings.language,
        theme: prev.settings.theme,
        privacyMode: prev.settings.privacyMode,
      },
    }));
  };

  const handleClearOperationalData = () => {
    const clean = createCleanAppState();
    setSelectedCell(null);
    setState((prev) => ({
      ...clean,
      settings: {
        ...clean.settings,
        language: prev.settings.language,
        theme: prev.settings.theme,
        privacyMode: prev.settings.privacyMode,
      },
    }));
  };

  const handleImportBackup = (imported: AppState) => {
    setSelectedCell(null);
    setState(normalizeRestoredState(imported));
  };

  const handleConfirmSpreadsheetImport = (
    validRows: ValidatedImportRow[],
    options: { syncRecurrences: boolean }
  ) => {
    if (validRows.length === 0) return;
    const nowIso = new Date().toISOString();

    setState((prev) => {
      const nextRows = [...prev.rows];
      const createdRowIdMap = new Map<string, string>();
      const newEntries: TransactionEntry[] = [];
      const nextRecurring = [...(prev.recurringBills ?? [])];

      const normalizeKey = (block: string, name: string) =>
        `${block}::${name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim()}`;

      for (const item of validRows) {
        let rowId = item.matchedRowId;

        if (!rowId) {
          const key = normalizeKey(item.block, item.categoryName);
          rowId = createdRowIdMap.get(key) ?? null;

          if (!rowId) {
            const existingMatch = nextRows.find(
              (r) => !r.hidden && normalizeKey(r.block, r.name) === key
            );
            if (existingMatch) {
              rowId = existingMatch.id;
            } else {
              const blockRows = nextRows.filter((r) => r.block === item.block);
              const maxOrder = blockRows.reduce((m, r) => Math.max(m, r.order), 0);
              rowId = `row-${item.block}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              nextRows.push({
                id: rowId,
                block: item.block,
                name: item.categoryName.toUpperCase(),
                order: maxOrder + 1,
                isRecurring: item.isRecurring,
              });
            }
            createdRowIdMap.set(key, rowId);
          }
        }

        const isCreditImport =
          item.block !== 'income' &&
          item.block !== 'savings' &&
          item.paymentMethod === 'credit';
        newEntries.push({
          id: `ent-imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          rowId,
          year: item.year,
          month: item.month,
          day: item.day,
          amount: item.amount,
          description: item.description,
          merchant: item.description,
          paymentMethod:
            item.block === 'savings'
              ? normalizeSavingsPaymentMethod(item.paymentMethod)
              : item.paymentMethod,
          entryNature: 'standard',
          ...(isCreditImport && item.matchedCardId ? { creditCardId: item.matchedCardId } : {}),
          ...(item.block === 'savings'
            ? {
                caixinhaOperation: item.caixinhaOperation ?? ('deposit' as const),
              }
            : {}),
          installments: item.installments,
          installmentCurrent: item.installmentCurrent,
          installmentTotal: item.installmentTotal,
          accountId: isCreditImport ? 'manual' : item.accountId,
          source: 'manual',
          status: item.status,
          note: item.note,
          createdAt: nowIso,
        });

        if (options.syncRecurrences && item.isRecurring && item.block !== 'savings') {
          const recType = item.block === 'income' ? 'income' : 'debit';
          const titleKey = item.description.trim().toLowerCase();
          const alreadyExists = nextRecurring.some(
            (b) => b.title.trim().toLowerCase() === titleKey && b.dueDay === item.day && (b.type ?? 'debit') === recType
          );
          if (!alreadyExists) {
            const monthKey = `${item.year}-${String(item.month).padStart(2, '0')}`;
            nextRecurring.push({
              id: `rec-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: item.description,
              type: recType,
              amount: item.amount,
              dueDay: item.day,
              categoryRowId: rowId,
              active: true,
              statusByMonth: {
                [monthKey]: item.status === 'paid' ? 'paid' : 'pending',
              },
              notes: item.note,
              createdAt: nowIso,
            });
          }
        }
      }

      const reconciled = reconcileCaixinhasState({
        rows: nextRows,
        entries: [...prev.entries, ...newEntries],
        caixinhas: prev.caixinhas ?? [],
        caixinhaMovements: prev.caixinhaMovements ?? [],
        activeYear: prev.settings.activeYear,
        focusMonth: prev.settings.focusMonth,
        migratedLegacySavingsRowIds: prev.migratedLegacySavingsRowIds ?? [],
      });

      return {
        ...prev,
        rows: reconciled.rows,
        entries: reconciled.entries,
        caixinhas: reconciled.caixinhas,
        caixinhaMovements: reconciled.caixinhaMovements,
        migratedLegacySavingsRowIds: reconciled.migratedLegacySavingsRowIds,
        recurringBills: nextRecurring,
        auditLog: [
          {
            id: `aud-${Date.now()}`,
            timestamp: nowIso,
            action: 'Importação de Planilha',
            actor: 'Titular',
            detail: `${newEntries.length} lançamento(s) importado(s) via CSV/Excel.`,
            securityProtocol: 'Cofre Privado CPF',
            status: 'success' as const,
            eventType: 'transaction' as const,
          },
          ...prev.auditLog,
        ],
      };
    });
  };

  const handleRunManualBackupNow = async () => {
    if (!authSession) return;
    const status = await createBackupSnapshotAndPersist(
      authSession.cpfId,
      state,
      authSession.profile,
      'manual',
      (sanitizedState, source) =>
        uploadServerBackupSnapshot(authSession.token, sanitizedState, source)
    );
    setAutoBackupStatus(status);
  };

  const selectedRow = selectedCell
    ? state.rows.find((r) => r.id === selectedCell.rowId) ?? null
    : null;
  const selectedCellEntries = selectedCell
    ? state.entries.filter(
        (e) =>
          e.rowId === selectedCell.rowId &&
          e.month === selectedCell.month &&
          e.year === state.settings.activeYear
      )
    : [];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'settings') setSettingsSubTab('monitoring');
        }}
        creditCardsCount={(state.creditCards ?? []).length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLockSession={() => setIsLocked(true)}
        onLogout={handleLogout}
        profile={authSession.profile}
        language={state.settings.language}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          activeYear={state.settings.activeYear}
          privacyMode={state.settings.privacyMode}
          theme={state.settings.theme}
          language={state.settings.language}
          onTogglePrivacy={() =>
            updateSettings({ privacyMode: !state.settings.privacyMode })
          }
          onToggleTheme={() =>
            updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
          }
          onOpenNewEntry={() => {
            setNewEntryFlowType(undefined);
            setNewEntryVoiceAutoStart(false);
            setNewEntryModalOpen(true);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 min-w-0 overflow-x-hidden px-3.5 pt-4 sm:px-6 sm:pt-6 pb-safe-main max-w-[1600px] w-full mx-auto">
          <AnimatePresence initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0.4, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
            >
              {activeTab === 'matrix' && (
                <MatrixGridView
                  rows={state.rows}
                  entries={state.entries}
                  accounts={state.accounts}
                  creditCards={state.creditCards ?? []}
                  cardPurchases={state.cardPurchases ?? []}
                  paidCardInvoices={state.paidCardInvoices ?? {}}
                  caixinhas={state.caixinhas ?? []}
                  caixinhaMovements={state.caixinhaMovements ?? []}
                  migratedLegacySavingsRowIds={state.migratedLegacySavingsRowIds ?? []}
                  goals={state.goals}
                  recurringBills={state.recurringBills ?? []}
                  totals={totals}
                  alerts={alerts}
                  settings={state.settings}
                  onSelectCell={(row, month) => setSelectedCell({ rowId: row.id, month })}
                  onUpdateSettings={updateSettings}
                  onUpdateRow={handleUpdateRow}
                  onAddRow={handleAddRow}
                  onDeleteRow={handleDeleteRow}
                  onMoveRow={handleMoveRow}
                  onToggleHideRow={handleToggleHideRow}
                  onAddRecurringBill={handleAddRecurringBill}
                  onUpdateRecurringBill={handleUpdateRecurringBill}
                  onDeleteRecurringBill={handleDeleteRecurringBill}
                  onCreateCaixinha={handleCreateCaixinha}
                  onUpdateCaixinha={handleUpdateCaixinha}
                  onDeleteCaixinha={handleDeleteCaixinha}
                  onMoveCaixinha={handleMoveCaixinha}
                  onOpenGoalSettings={() => {
                    setSettingsSubTab('goals');
                    setActiveTab('settings');
                  }}
                  onOpenCardsHub={() => setActiveTab('cards')}
                  onQuickEntry={(flowType) => {
                    setNewEntryVoiceAutoStart(false);
                    setNewEntryFlowType(flowType);
                    setNewEntryModalOpen(true);
                  }}
                  onQuickVoiceEntry={() => {
                    setNewEntryFlowType(undefined);
                    setNewEntryVoiceAutoStart(true);
                    setNewEntryModalOpen(true);
                  }}
                  onDuplicateEntryById={handleDuplicateEntryById}
                  onQuickCardPurchase={() => {
                    setActiveTab('cards');
                    setCardPurchaseTrigger((n) => n + 1);
                  }}
                />
              )}

              {activeTab === 'cards' && (
                <CreditCardsView
                  cards={state.creditCards ?? []}
                  purchases={state.cardPurchases ?? []}
                  paidCardInvoices={state.paidCardInvoices ?? {}}
                  accounts={state.accounts}
                  settings={state.settings}
                  openNewPurchaseTrigger={cardPurchaseTrigger}
                  onUpdateSettings={updateSettings}
                  onAddCard={handleAddCard}
                  onUpdateCard={handleUpdateCard}
                  onDeleteCard={handleDeleteCard}
                  onAddPurchase={handleAddCardPurchase}
                  onUpdatePurchase={handleUpdateCardPurchase}
                  onDeletePurchase={handleDeleteCardPurchase}
                  onToggleInvoicePaid={handleToggleCardInvoicePaid}
                />
              )}

              {activeTab === 'downloads' && (
                <DownloadCenterView
                  state={state}
                  totals={totals}
                  language={state.settings.language}
                  onConfirmImport={handleConfirmSpreadsheetImport}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  state={state}
                  totals={totals}
                  alerts={alerts}
                  authToken={authSession.token}
                  profile={authSession.profile}
                  biometric={authSession.biometric}
                  initialSubTab={settingsSubTab}
                  onUpdateSettings={updateSettings}
                  onAddRule={handleAddRule}
                  onToggleRule={handleToggleRule}
                  onDeleteRule={handleDeleteRule}
                  onUpdateRow={handleUpdateRow}
                  onAddRow={handleAddRow}
                  onDeleteRow={handleDeleteRow}
                  onMoveRow={handleMoveRow}
                  onAddGoal={handleAddGoal}
                  onUpdateGoal={handleUpdateGoal}
                  onDeleteGoal={handleDeleteGoal}
                  onLoadDemo2026Data={handleLoadDemo2026Data}
                  onClearOperationalData={handleClearOperationalData}
                  onImportBackup={handleImportBackup}
                  onProfileUpdated={(updatedProfile) => {
                    saveCadastralDraft({
                      fullName: updatedProfile.fullName,
                    });
                    setAuthSession((prev) =>
                      prev ? { ...prev, profile: updatedProfile } : prev
                    );
                  }}
                  onBiometricUpdated={(updatedBio) =>
                    setAuthSession((prev) =>
                      prev ? { ...prev, biometric: updatedBio } : prev
                    )
                  }
                  onTestReinstallRecovery={handleTestReinstallRecovery}
                  autoBackupStatus={autoBackupStatus}
                  onRunManualBackupNow={handleRunManualBackupNow}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Quick Nav (4 core actions for < 2 minute daily workflow) */}
      <nav
        aria-label="Navegação rápida mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0D1320]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.08] grid grid-cols-4 px-2 pt-1.5 pb-safe-nav"
      >
        <button
          type="button"
          onClick={() => setActiveTab('matrix')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 min-w-0 rounded-lg text-[10px] font-medium ${
            activeTab === 'matrix'
              ? 'text-blue-600 dark:text-blue-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <TableProperties className="h-4 w-4 shrink-0" />
          <span className="truncate max-w-full">Painel</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setNewEntryFlowType('expense');
            setNewEntryModalOpen(true);
          }}
          className="flex flex-col items-center justify-center gap-0.5 py-1 min-w-0 rounded-lg text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"
        >
          <PlusCircle className="h-4 w-4 shrink-0" />
          <span className="truncate max-w-full">+ / − Rápido</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cards')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 min-w-0 rounded-lg text-[10px] font-medium ${
            activeTab === 'cards'
              ? 'text-blue-600 dark:text-blue-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CreditCard className="h-4 w-4 shrink-0" />
          <span className="truncate max-w-full">Cartões</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 min-w-0 rounded-lg text-[10px] font-medium ${
            activeTab === 'settings'
              ? 'text-blue-600 dark:text-blue-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <SettingsIcon className="h-4 w-4 shrink-0" />
          <span className="truncate max-w-full">Ajustes</span>
        </button>
      </nav>

      <CellDetailDrawer
        isOpen={Boolean(selectedCell && selectedRow)}
        row={selectedRow}
        month={selectedCell?.month ?? null}
        year={state.settings.activeYear}
        entries={selectedCellEntries}
        accounts={state.accounts}
        caixinhas={state.caixinhas ?? []}
        categoryAverage={selectedRow ? totals.rowAverage[selectedRow.id] ?? 0 : 0}
        privacyMode={state.settings.privacyMode}
        language={state.settings.language}
        onClose={() => setSelectedCell(null)}
        onAddEntry={handleAddEntry}
        onUpdateEntry={handleUpdateEntry}
        onDeleteEntry={handleDeleteEntry}
        onReplaceCellTotal={handleReplaceCellTotal}
      />

      <NewEntryModal
        isOpen={newEntryModalOpen}
        rows={state.rows}
        accounts={state.accounts}
        creditCards={state.creditCards ?? []}
        caixinhas={state.caixinhas ?? []}
        activeYear={state.settings.activeYear}
        defaultMonth={state.settings.focusMonth ?? 10}
        initialFlowType={newEntryFlowType}
        autoStartVoice={newEntryVoiceAutoStart}
        language={state.settings.language}
        onClose={() => {
          setNewEntryModalOpen(false);
          setNewEntryVoiceAutoStart(false);
        }}
        onAddEntry={handleAddEntry}
        onAddRow={handleAddRow}
        onOpenCardsHub={() => {
          setNewEntryModalOpen(false);
          setActiveTab('cards');
        }}
      />

      <LockScreenModal
        isLocked={isLocked}
        authToken={authSession.token}
        profile={authSession.profile}
        biometric={authSession.biometric}
        language={state.settings.language}
        onUnlock={() => setIsLocked(false)}
        onLogout={handleLogout}
      />

      {undoToast && (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-[#1A2234] text-white border border-white/15 shadow-2xl text-xs max-w-[92vw]"
        >
          <span className="truncate">{undoToast.label}</span>
          {undoToast.restore && (
            <button
              type="button"
              onClick={() => {
                undoToast.restore?.();
                setUndoToast(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C9A86A] text-[#090D16] font-semibold hover:opacity-90 shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Desfazer</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setUndoToast(null)}
            className="p-1 rounded text-slate-400 hover:text-white shrink-0"
            aria-label="Fechar"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <OfflineIndicator language={state.settings.language} />
    </div>
  );
}
