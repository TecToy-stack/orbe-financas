import {
  CaixinhaBox,
  CaixinhaMovement,
  CategoryRow,
  EntryStatus,
  PaymentMethod,
  TransactionEntry,
} from '../types/finance';

export function roundCurrency2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function normalizeCaixinhaText(value?: string): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isSavingsWithdrawEntry(
  entry: Pick<TransactionEntry, 'caixinhaOperation' | 'description' | 'note'>
): boolean {
  if (entry.caixinhaOperation === 'withdraw') return true;
  if (entry.caixinhaOperation === 'deposit') return false;
  const text = normalizeCaixinhaText(`${entry.description ?? ''} ${entry.note ?? ''}`);
  return (
    text.startsWith('resgate caixinha') ||
    text.startsWith('resgate de caixinha') ||
    text.includes('resgate reserva')
  );
}

export function normalizeSavingsPaymentMethod(pm?: PaymentMethod): PaymentMethod {
  if (!pm || pm === 'credit') return 'transfer';
  return pm;
}

export function getSavingsEntrySignedAmount(entry: TransactionEntry): number {
  const amt = Number.isFinite(entry.amount) ? Math.max(0, entry.amount) : 0;
  return isSavingsWithdrawEntry(entry) ? -amt : amt;
}

export function buildSavingsRowIdForBox(boxId: string): string {
  return `row-sav-${boxId}`;
}

function isDeduplicatedSavingsEntry(entry: TransactionEntry): boolean {
  if (entry.entryNature === 'internal_transfer' || entry.entryNature === 'invoice_payment') {
    return true;
  }
  const text = `${entry.description ?? ''} ${entry.merchant ?? ''} ${entry.note ?? ''}`.toLowerCase();
  return (
    text.includes('transferência interna') ||
    text.includes('transferencia interna') ||
    text.includes('entre contas próprias') ||
    text.includes('entre contas proprias')
  );
}

function parseFallbackDate(
  iso?: string,
  fallbackYear?: number,
  fallbackMonth?: number
): { year: number; month: number; day: number } {
  const safeYear = Number.isFinite(fallbackYear) ? Math.trunc(fallbackYear!) : new Date().getFullYear();
  const safeMonth = Number.isFinite(fallbackMonth)
    ? Math.min(11, Math.max(0, Math.trunc(fallbackMonth!)))
    : 0;
  if (iso) {
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        year: parsed.getFullYear(),
        month: parsed.getMonth(),
        day: Math.min(31, Math.max(1, parsed.getDate())),
      };
    }
  }
  return { year: safeYear, month: safeMonth, day: 15 };
}

export interface ReconcileCaixinhaClampAdjustment {
  movementId: string;
  entryId?: string;
  caixinhaId: string;
  accountId?: string;
  status: EntryStatus;
  originalAmount: number;
  clampedAmount: number;
  excessRemoved: number;
}

export interface ReconcileCaixinhasInput {
  rows: CategoryRow[];
  entries: TransactionEntry[];
  caixinhas: CaixinhaBox[];
  caixinhaMovements: CaixinhaMovement[];
  activeYear?: number;
  focusMonth?: number;
  migratedLegacySavingsRowIds?: string[];
}

export interface ReconcileCaixinhasResult {
  rows: CategoryRow[];
  entries: TransactionEntry[];
  caixinhas: CaixinhaBox[];
  caixinhaMovements: CaixinhaMovement[];
  migratedLegacySavingsRowIds: string[];
  clampedWithdrawals: ReconcileCaixinhaClampAdjustment[];
}

/**
 * Reconcilia de forma determinística e idempotente o vínculo 1:1 entre:
 * - CaixinhaBox <-> CategoryRow (block === 'savings')
 * - CaixinhaMovement <-> TransactionEntry (em row de block === 'savings')
 * Garante saldo >= 0 em cada Caixinha em ordem cronológica e evita dupla contagem.
 */
export function reconcileCaixinhasState(
  input: ReconcileCaixinhasInput
): ReconcileCaixinhasResult {
  const nextRows: CategoryRow[] = input.rows.map((r) => ({ ...r }));
  let rowMap = new Map(nextRows.map((r) => [r.id, r]));

  const nextBoxes: CaixinhaBox[] = input.caixinhas.map((b) => ({
    ...b,
    name: String(b.name || 'Caixinha').trim() || 'Caixinha',
    balance: roundCurrency2(Math.max(0, Number(b.balance) || 0)),
    targetAmount:
      b.targetAmount && Number(b.targetAmount) > 0
        ? roundCurrency2(Number(b.targetAmount))
        : undefined,
    migratedInitialBalance:
      b.migratedInitialBalance !== undefined && Number(b.migratedInitialBalance) > 0
        ? roundCurrency2(Number(b.migratedInitialBalance))
        : undefined,
  }));

  const nextEntries: TransactionEntry[] = input.entries.map((e) => ({ ...e }));
  const nextMovements: CaixinhaMovement[] = input.caixinhaMovements.map((m) => ({
    ...m,
    type: m.type === 'withdraw' ? 'withdraw' : 'deposit',
    amount: roundCurrency2(Math.max(0, Number(m.amount) || 0)),
    status: m.status ?? 'paid',
  }));

  const migratedIds = new Set<string>(input.migratedLegacySavingsRowIds ?? []);

  // 1. Vincular cada CaixinhaBox a uma CategoryRow (block === 'savings')
  const usedRowIds = new Set<string>();
  const boxById = new Map<string, CaixinhaBox>();
  const boxByRowId = new Map<string, CaixinhaBox>();

  const savingsRows = nextRows.filter((r) => r.block === 'savings');
  const entriesCountByRow = new Map<string, number>();
  for (const e of nextEntries) {
    if (!isDeduplicatedSavingsEntry(e)) {
      entriesCountByRow.set(e.rowId, (entriesCountByRow.get(e.rowId) ?? 0) + 1);
    }
  }

  // Primeiro passo: respeitar vínculos explícitos (linkedRowId / migratedFromRowId)
  for (const box of nextBoxes) {
    boxById.set(box.id, box);
    const explicitRowId = box.linkedRowId || box.migratedFromRowId;
    if (explicitRowId && !usedRowIds.has(explicitRowId)) {
      const targetRow = rowMap.get(explicitRowId);
      if (targetRow && targetRow.block === 'savings') {
        targetRow.hidden = false;
        box.linkedRowId = targetRow.id;
        usedRowIds.add(targetRow.id);
        boxByRowId.set(targetRow.id, box);
      }
    }
  }

  // Segundo passo: associar por nome ou fila legada única com lançamentos (ex.: Demo 2026 sav-guardado <-> cx-emergencia)
  const maxSavingsOrder = () =>
    nextRows
      .filter((r) => r.block === 'savings')
      .reduce((max, r) => Math.max(max, r.order || 0), 0);

  for (const box of nextBoxes) {
    if (box.linkedRowId && rowMap.get(box.linkedRowId)?.block === 'savings') continue;

    const normBox = normalizeCaixinhaText(box.name);
    let candidate = savingsRows.find(
      (r) => !usedRowIds.has(r.id) && normalizeCaixinhaText(r.name) === normBox
    );

    if (!candidate) {
      const unlinkedSavingsWithEntries = savingsRows.filter(
        (r) => !usedRowIds.has(r.id) && (entriesCountByRow.get(r.id) ?? 0) > 0
      );
      const unlinkedBoxes = nextBoxes.filter((b) => !b.linkedRowId);
      if (unlinkedSavingsWithEntries.length === 1 && unlinkedBoxes.length === 1) {
        candidate = unlinkedSavingsWithEntries[0];
        if (candidate.id === 'sav-guardado') {
          box.migratedFromRowId = box.migratedFromRowId ?? candidate.id;
        }
      }
    }

    if (!candidate) {
      const unlinkedSavingsRows = savingsRows.filter((r) => !usedRowIds.has(r.id) && !r.hidden);
      if (
        unlinkedSavingsRows.length === 1 &&
        unlinkedSavingsRows[0].id === 'sav-guardado' &&
        nextBoxes.length === 1 &&
        (entriesCountByRow.get('sav-guardado') ?? 0) === 0 &&
        (normBox === 'guardado' || normBox.includes('reserva'))
      ) {
        candidate = unlinkedSavingsRows[0];
      }
    }

    if (candidate) {
      candidate.hidden = false;
      box.linkedRowId = candidate.id;
      usedRowIds.add(candidate.id);
      boxByRowId.set(candidate.id, box);
    } else {
      const baseId = buildSavingsRowIdForBox(box.id);
      const newRowId = rowMap.has(baseId) ? `${baseId}-${Math.random().toString(36).slice(2, 5)}` : baseId;
      const newRow: CategoryRow = {
        id: newRowId,
        block: 'savings',
        name: box.name.toUpperCase(),
        color: box.color || '#820AD1',
        order: maxSavingsOrder() + 1,
        hidden: false,
      };
      nextRows.push(newRow);
      rowMap = new Map(nextRows.map((r) => [r.id, r]));
      box.linkedRowId = newRow.id;
      usedRowIds.add(newRow.id);
      boxByRowId.set(newRow.id, box);
    }
  }

  // Terceiro passo: se houver TransactionEntry em row de 'savings' cujo rowId não tem Caixinha, criar Caixinha correspondente
  const unlinkedSavingsRowsWithEntries = nextRows.filter(
    (r) =>
      r.block === 'savings' &&
      !boxByRowId.has(r.id) &&
      (entriesCountByRow.get(r.id) ?? 0) > 0
  );
  for (const row of unlinkedSavingsRowsWithEntries) {
    const baseBoxId = row.id === 'sav-guardado' ? 'cx-emergencia' : `cx-row-${row.id}`;
    const uniqueBoxId = boxById.has(baseBoxId)
      ? `${baseBoxId}-${Math.random().toString(36).slice(2, 5)}`
      : baseBoxId;
    const newBox: CaixinhaBox = {
      id: uniqueBoxId,
      name: row.name,
      color: row.color || '#820AD1',
      balance: 0,
      linkedRowId: row.id,
      migratedFromRowId: row.id,
      createdAt: new Date().toISOString(),
    };
    nextBoxes.push(newBox);
    boxById.set(newBox.id, newBox);
    boxByRowId.set(row.id, newBox);
    migratedIds.add(row.id);
  }

  for (const box of nextBoxes) {
    if (box.migratedFromRowId) {
      migratedIds.add(box.migratedFromRowId);
    }
    if (box.linkedRowId) {
      migratedIds.add(box.linkedRowId);
    }
  }

  // 2. Normalizar entradas do bloco 'savings' (nunca usar 'credit', definir caixinhaOperation e caixinhaId)
  const entryById = new Map<string, TransactionEntry>(nextEntries.map((e) => [e.id, e]));
  const movementById = new Map<string, CaixinhaMovement>(nextMovements.map((m) => [m.id, m]));

  // Limpar movimentos órfãos cujo caixinhaId não existe
  for (let i = nextMovements.length - 1; i >= 0; i--) {
    if (!boxById.has(nextMovements[i].caixinhaId)) {
      movementById.delete(nextMovements[i].id);
      nextMovements.splice(i, 1);
    }
  }

  for (const entry of nextEntries) {
    const row = rowMap.get(entry.rowId);
    if (!row || row.block !== 'savings' || isDeduplicatedSavingsEntry(entry)) continue;

    entry.paymentMethod = normalizeSavingsPaymentMethod(entry.paymentMethod);
    entry.entryNature = 'standard';
    entry.creditCardId = undefined;
    entry.linkedCardPurchaseId = undefined;
    entry.linkedInvoiceKey = undefined;
    entry.caixinhaOperation = isSavingsWithdrawEntry(entry) ? 'withdraw' : 'deposit';

    let targetBox =
      (entry.caixinhaId ? boxById.get(entry.caixinhaId) : undefined) ??
      boxByRowId.get(entry.rowId) ??
      nextBoxes[0];

    if (targetBox) {
      entry.caixinhaId = targetBox.id;
      // Garantir que rowId esteja alinhado à Caixinha escolhida se o usuário apontou explicitamente outra Caixinha
      if (targetBox.linkedRowId && rowMap.get(targetBox.linkedRowId)?.block === 'savings') {
        entry.rowId = targetBox.linkedRowId;
      }
    }

    // Validar ponteiro linkedCaixinhaMovementId
    if (entry.linkedCaixinhaMovementId) {
      const linkedMov = movementById.get(entry.linkedCaixinhaMovementId);
      if (!linkedMov) {
        entry.linkedCaixinhaMovementId = undefined;
      } else {
        linkedMov.linkedEntryId = entry.id;
        linkedMov.caixinhaId = entry.caixinhaId ?? linkedMov.caixinhaId;
        linkedMov.type = entry.caixinhaOperation === 'withdraw' ? 'withdraw' : 'deposit';
        linkedMov.amount = roundCurrency2(Math.max(0, entry.amount));
        linkedMov.year = entry.year;
        linkedMov.month = entry.month;
        linkedMov.day = entry.day;
        linkedMov.accountId = entry.accountId;
        linkedMov.status = entry.status;
      }
    }
  }

  // Validar ponteiro linkedEntryId em movimentos já existentes (e vincular órfãos compatíveis)
  for (const mov of nextMovements) {
    if (mov.linkedEntryId) {
      const ent = entryById.get(mov.linkedEntryId);
      if (!ent || rowMap.get(ent.rowId)?.block !== 'savings') {
        mov.linkedEntryId = undefined;
      } else {
        ent.linkedCaixinhaMovementId = mov.id;
        ent.caixinhaId = mov.caixinhaId;
        ent.caixinhaOperation = mov.type;
        mov.status = ent.status;
      }
    }
  }

  // Associar pares pré-existentes sem IDs de vínculo (ex.: backup legado ou seed) antes de criar novos
  for (const mov of nextMovements) {
    if (mov.linkedEntryId) continue;
    const box = boxById.get(mov.caixinhaId);
    if (!box || !box.linkedRowId) continue;
    const candidateEntry = nextEntries.find(
      (e) =>
        !e.linkedCaixinhaMovementId &&
        !isDeduplicatedSavingsEntry(e) &&
        e.rowId === box.linkedRowId &&
        e.year === mov.year &&
        e.month === mov.month &&
        Math.abs(e.amount - mov.amount) < 0.01 &&
        (e.caixinhaOperation ?? 'deposit') === mov.type
    );
    if (candidateEntry) {
      mov.linkedEntryId = candidateEntry.id;
      mov.status = candidateEntry.status;
      candidateEntry.linkedCaixinhaMovementId = mov.id;
      candidateEntry.caixinhaId = box.id;
      candidateEntry.caixinhaOperation = mov.type;
    }
  }

  // 3. Criar CaixinhaMovement para cada TransactionEntry de 'savings' ainda sem movimento vinculado
  for (const entry of nextEntries) {
    const row = rowMap.get(entry.rowId);
    if (!row || row.block !== 'savings' || isDeduplicatedSavingsEntry(entry)) continue;
    if (entry.linkedCaixinhaMovementId && movementById.has(entry.linkedCaixinhaMovementId)) continue;

    const box = (entry.caixinhaId ? boxById.get(entry.caixinhaId) : undefined) ?? boxByRowId.get(entry.rowId);
    if (!box) continue;

    const movId = `cxm-sync-${entry.id}`;
    const finalMovId = movementById.has(movId)
      ? `${movId}-${Math.random().toString(36).slice(2, 5)}`
      : movId;
    const mov: CaixinhaMovement = {
      id: finalMovId,
      caixinhaId: box.id,
      type: entry.caixinhaOperation === 'withdraw' ? 'withdraw' : 'deposit',
      amount: roundCurrency2(Math.max(0, entry.amount)),
      year: entry.year,
      month: entry.month,
      day: entry.day,
      accountId: entry.accountId,
      note: entry.note || entry.description,
      linkedEntryId: entry.id,
      status: entry.status,
      createdAt: entry.createdAt || new Date().toISOString(),
    };
    entry.linkedCaixinhaMovementId = mov.id;
    entry.caixinhaId = box.id;
    nextMovements.push(mov);
    movementById.set(mov.id, mov);
  }

  // 4. Criar TransactionEntry para cada CaixinhaMovement ainda sem lançamento vinculado
  for (const mov of nextMovements) {
    if (mov.linkedEntryId && entryById.has(mov.linkedEntryId)) continue;
    const box = boxById.get(mov.caixinhaId);
    if (!box || !box.linkedRowId) continue;

    const entId = `tx-cx-${mov.id}`;
    const finalEntId = entryById.has(entId)
      ? `${entId}-${Math.random().toString(36).slice(2, 5)}`
      : entId;
    const isWithdraw = mov.type === 'withdraw';
    const cleanNote = mov.note?.trim();
    const defaultDesc = isWithdraw
      ? `Resgate Caixinha · ${box.name}`
      : `Aporte Caixinha · ${box.name}`;
    const entry: TransactionEntry = {
      id: finalEntId,
      rowId: box.linkedRowId,
      year: mov.year,
      month: Math.min(11, Math.max(0, Math.trunc(mov.month))),
      day: Math.min(31, Math.max(1, Math.trunc(mov.day || 15))),
      amount: roundCurrency2(Math.max(0, mov.amount)),
      description: cleanNote || defaultDesc,
      merchant: box.name,
      paymentMethod: 'transfer',
      entryNature: 'standard',
      caixinhaId: box.id,
      caixinhaOperation: mov.type,
      linkedCaixinhaMovementId: mov.id,
      accountId: mov.accountId || 'manual',
      source: 'manual',
      status: mov.status ?? 'paid',
      note: cleanNote,
      createdAt: mov.createdAt || new Date().toISOString(),
    };
    mov.linkedEntryId = entry.id;
    mov.status = entry.status;
    nextEntries.push(entry);
    entryById.set(entry.id, entry);
  }

  // 5. Resolver migratedInitialBalance / saldos legados sem movimentos:
  //    - Se já existem movimentos pagos no box cobrindo migratedInitialBalance, limpar migratedInitialBalance para não duplicar.
  //    - Se houver resíduo legado (ou balance > 0 sem nenhum movimento), materializar em movimento+lançamento inicial na data de criação do box.
  for (const box of nextBoxes) {
    const boxPaidMovs = nextMovements.filter(
      (m) => m.caixinhaId === box.id && (m.status ?? 'paid') === 'paid'
    );
    const netPaidFromMovs = roundCurrency2(
      boxPaidMovs.reduce((sum, m) => sum + (m.type === 'deposit' ? m.amount : -m.amount), 0)
    );

    const declaredSeed =
      box.migratedInitialBalance && box.migratedInitialBalance > 0
        ? box.migratedInitialBalance
        : boxPaidMovs.length === 0 && box.balance > 0
        ? box.balance
        : 0;

    if (declaredSeed > 0) {
      const residual = roundCurrency2(declaredSeed - Math.max(0, netPaidFromMovs));
      if (residual > 0.01 && box.linkedRowId) {
        const dt = parseFallbackDate(box.createdAt, input.activeYear, input.focusMonth);
        const seedMovId = `cxm-seed-${box.id}`;
        const seedEntId = `tx-cx-seed-${box.id}`;
        if (!movementById.has(seedMovId) && !entryById.has(seedEntId)) {
          const seedMov: CaixinhaMovement = {
            id: seedMovId,
            caixinhaId: box.id,
            type: 'deposit',
            amount: residual,
            year: dt.year,
            month: dt.month,
            day: dt.day,
            accountId: 'manual',
            note: `Saldo inicial · ${box.name}`,
            linkedEntryId: seedEntId,
            status: 'paid',
            createdAt: box.createdAt || new Date().toISOString(),
          };
          const seedEntry: TransactionEntry = {
            id: seedEntId,
            rowId: box.linkedRowId,
            year: dt.year,
            month: dt.month,
            day: dt.day,
            amount: residual,
            description: `Saldo inicial · ${box.name}`,
            merchant: box.name,
            paymentMethod: 'transfer',
            entryNature: 'standard',
            caixinhaId: box.id,
            caixinhaOperation: 'deposit',
            linkedCaixinhaMovementId: seedMovId,
            accountId: 'manual',
            source: 'auto',
            status: 'paid',
            note: 'Saldo consolidado da reserva',
            createdAt: box.createdAt || new Date().toISOString(),
          };
          nextMovements.push(seedMov);
          nextEntries.push(seedEntry);
          movementById.set(seedMovId, seedMov);
          entryById.set(seedEntId, seedEntry);
        }
      }
      box.migratedInitialBalance = undefined;
    }
  }

  // 6. Garantir invariante saldo >= 0 por Caixinha em ordem cronológica (apenas movimentos pagos compõem saldo real)
  const clampedWithdrawals: ReconcileCaixinhaClampAdjustment[] = [];
  for (const box of nextBoxes) {
    const boxMovs = nextMovements
      .filter((m) => m.caixinhaId === box.id)
      .sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        if (a.month !== b.month) return a.month - b.month;
        if (a.day !== b.day) return a.day - b.day;
        // Depósitos no mesmo dia vêm antes de resgates para evitar falso bloqueio intradia
        if (a.type !== b.type) return a.type === 'deposit' ? -1 : 1;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    let running = 0;
    for (const mov of boxMovs) {
      const effectiveStatus: EntryStatus = mov.status ?? 'paid';
      if (effectiveStatus !== 'paid') continue;

      if (mov.type === 'deposit') {
        running = roundCurrency2(running + mov.amount);
      } else {
        if (mov.amount > running + 0.0001) {
          const original = mov.amount;
          const clamped = roundCurrency2(Math.max(0, running));
          const excessRemoved = roundCurrency2(original - clamped);
          mov.amount = clamped;
          if (mov.linkedEntryId) {
            const linkedEntry = entryById.get(mov.linkedEntryId);
            if (linkedEntry) {
              linkedEntry.amount = clamped;
            }
          }
          clampedWithdrawals.push({
            movementId: mov.id,
            entryId: mov.linkedEntryId,
            caixinhaId: box.id,
            accountId: mov.accountId,
            status: effectiveStatus,
            originalAmount: original,
            clampedAmount: clamped,
            excessRemoved,
          });
          running = roundCurrency2(Math.max(0, running - clamped));
        } else {
          running = roundCurrency2(Math.max(0, running - mov.amount));
        }
      }
    }
    box.balance = roundCurrency2(Math.max(0, running));
  }

  return {
    rows: nextRows,
    entries: nextEntries,
    caixinhas: nextBoxes,
    caixinhaMovements: nextMovements,
    migratedLegacySavingsRowIds: Array.from(migratedIds),
    clampedWithdrawals,
  };
}
