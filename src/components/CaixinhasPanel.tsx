import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { BankAccount, CaixinhaBox, CaixinhaMovement } from '../types/finance';
import { formatBRL } from '../utils/financeEngine';

interface CaixinhasPanelProps {
  caixinhas: CaixinhaBox[];
  caixinhaMovements: CaixinhaMovement[];
  accounts: BankAccount[];
  availableCashWithCarryover: number;
  legacySavingsTotal: number;
  privacyMode: boolean;
  onCreateCaixinha: (payload: { name: string; targetAmount?: number; color?: string }) => void;
  onUpdateCaixinha?: (
    caixinhaId: string,
    patch: { name?: string; targetAmount?: number; color?: string }
  ) => void;
  onDeleteCaixinha: (id: string) => void;
  onMoveCaixinha: (payload: {
    caixinhaId: string;
    type: 'deposit' | 'withdraw';
    amount: number;
    accountId?: string;
    note?: string;
  }) => void;
}

const CAIXINHA_COLORS = [
  '#820AD1',
  '#2563EB',
  '#059669',
  '#D97706',
  '#DC2626',
  '#0EA5E9',
];

export const CaixinhasPanel: React.FC<CaixinhasPanelProps> = ({
  caixinhas,
  caixinhaMovements,
  accounts,
  availableCashWithCarryover,
  legacySavingsTotal,
  privacyMode,
  onCreateCaixinha,
  onUpdateCaixinha,
  onDeleteCaixinha,
  onMoveCaixinha,
}) => {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === 'active' && a.type !== 'Cartão de Crédito'),
    [accounts]
  );

  const [showNewModal, setShowNewModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTarget, setNewTarget] = useState('');
  const [newColor, setNewColor] = useState(CAIXINHA_COLORS[0]);
  const [showHistory, setShowHistory] = useState(false);

  const [editModal, setEditModal] = useState<CaixinhaBox | null>(null);
  const [editName, setEditName] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editColor, setEditColor] = useState(CAIXINHA_COLORS[0]);

  const [moveModal, setMoveModal] = useState<{
    caixinha: CaixinhaBox;
    type: 'deposit' | 'withdraw';
  } | null>(null);
  const [moveAmount, setMoveAmount] = useState('');
  const [moveAccountId, setMoveAccountId] = useState<string>(activeAccounts[0]?.id ?? 'manual');
  const [moveNote, setMoveNote] = useState('');

  const boxesTotal = useMemo(
    () => caixinhas.reduce((sum, box) => sum + Math.max(0, box.balance || 0), 0),
    [caixinhas]
  );

  const totalGuardado = Number((boxesTotal + legacySavingsTotal).toFixed(2));

  const openMove = (caixinha: CaixinhaBox, type: 'deposit' | 'withdraw') => {
    setMoveModal({ caixinha, type });
    setMoveAmount('');
    setMoveAccountId(activeAccounts[0]?.id ?? 'manual');
    setMoveNote('');
  };

  const openEdit = (caixinha: CaixinhaBox) => {
    setEditModal(caixinha);
    setEditName(caixinha.name);
    setEditTarget(
      caixinha.targetAmount && caixinha.targetAmount > 0 ? caixinha.targetAmount.toFixed(2) : ''
    );
    setEditColor(caixinha.color || CAIXINHA_COLORS[0]);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;
    const parsedTarget = parseFloat(newTarget.replace(',', '.'));
    onCreateCaixinha({
      name: cleanName,
      targetAmount:
        Number.isFinite(parsedTarget) && parsedTarget > 0
          ? Number(parsedTarget.toFixed(2))
          : undefined,
      color: newColor,
    });
    setNewName('');
    setNewTarget('');
    setNewColor(CAIXINHA_COLORS[0]);
    setShowNewModal(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal || !onUpdateCaixinha) return;
    const cleanName = editName.trim();
    if (!cleanName) return;
    const parsedTarget = parseFloat(editTarget.replace(',', '.'));
    onUpdateCaixinha(editModal.id, {
      name: cleanName,
      targetAmount:
        Number.isFinite(parsedTarget) && parsedTarget > 0
          ? Number(parsedTarget.toFixed(2))
          : 0,
      color: editColor,
    });
    setEditModal(null);
  };

  const parsedMoveAmount = parseFloat(moveAmount.replace(',', '.'));
  const isOverWithdrawLimit =
    Boolean(moveModal && moveModal.type === 'withdraw') &&
    Number.isFinite(parsedMoveAmount) &&
    parsedMoveAmount > (moveModal?.caixinha.balance ?? 0) + 0.001;

  const handleMoveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModal) return;
    const parsed = parseFloat(moveAmount.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    if (moveModal.type === 'withdraw' && parsed > moveModal.caixinha.balance + 0.001) {
      return;
    }
    const clampedAmount =
      moveModal.type === 'withdraw'
        ? Math.min(moveModal.caixinha.balance, Number(parsed.toFixed(2)))
        : Number(parsed.toFixed(2));
    if (clampedAmount <= 0) return;

    onMoveCaixinha({
      caixinhaId: moveModal.caixinha.id,
      type: moveModal.type,
      amount: clampedAmount,
      accountId: moveAccountId,
      note: moveNote.trim() || undefined,
    });
    setMoveModal(null);
  };

  const recentMovements = useMemo(
    () => caixinhaMovements.slice(-6).reverse(),
    [caixinhaMovements]
  );

  const caixinhaNameMap = useMemo(
    () => new Map(caixinhas.map((c) => [c.id, c.name])),
    [caixinhas]
  );

  return (
    <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
            <PiggyBank className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              Caixinhas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Guardado:{' '}
              <strong className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {formatBRL(totalGuardado, privacyMode)}
              </strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {recentMovements.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap"
            >
              <span>Histórico ({caixinhaMovements.length})</span>
              {showHistory ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-[#C9A86A] text-white dark:text-[#090D16] hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nova Caixinha</span>
          </button>
        </div>
      </div>

      {caixinhas.length === 0 ? (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-dashed border-slate-300 dark:border-white/[0.12] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            Crie uma Caixinha para guardar e resgatar reservas direto do saldo livre.
          </div>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Criar Caixinha
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {caixinhas.map((box) => {
            const pct =
              box.targetAmount && box.targetAmount > 0
                ? Math.min(100, Math.round((box.balance / box.targetAmount) * 100))
                : null;
            return (
              <div
                key={box.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200/90 dark:border-white/[0.08] flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: box.color || '#820AD1' }}
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {box.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {onUpdateCaixinha && (
                      <button
                        type="button"
                        onClick={() => openEdit(box)}
                        className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 shrink-0"
                        title="Editar Caixinha"
                        aria-label={`Editar ${box.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteCaixinha(box.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0"
                      title="Excluir Caixinha"
                      aria-label={`Excluir ${box.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatBRL(box.balance, privacyMode)}
                  </div>
                  {box.targetAmount && box.targetAmount > 0 && pct !== null && (
                    <div className="mt-2 space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                        <div
                          style={{
                            width: `${pct}%`,
                            backgroundColor: box.color || '#820AD1',
                          }}
                          className="h-full transition-all duration-300"
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>{pct}% da meta</span>
                        <span>Meta: {formatBRL(box.targetAmount, privacyMode)}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openMove(box, 'deposit')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                    <span>Guardar</span>
                  </button>
                  <button
                    type="button"
                    disabled={box.balance <= 0}
                    onClick={() => openMove(box, 'withdraw')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>Resgatar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showHistory && recentMovements.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-600 dark:text-slate-300">Últimas movimentações:</span>
          {recentMovements.map((mov) => (
            <span key={mov.id} className="font-mono tabular-nums">
              {mov.type === 'deposit' ? 'Guardou' : 'Resgatou'}{' '}
              <strong
                className={
                  mov.type === 'deposit'
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {formatBRL(mov.amount, privacyMode)}
              </strong>{' '}
              ({caixinhaNameMap.get(mov.caixinhaId) ?? 'Caixinha'})
            </span>
          ))}
        </div>
      )}

      {/* Modal: Nova Caixinha */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 pt-safe-screen pb-safe-nav overflow-y-auto">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setShowNewModal(false)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Nova Caixinha
              </h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Caixinha
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex.: Reserva de Emergência, Viagem..."
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Objetivo / Meta (opcional, R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  placeholder="Ex.: 5000,00"
                  className="w-full px-3 py-2.5 rounded-xl text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Cor
                </label>
                <div className="flex items-center gap-2">
                  {CAIXINHA_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        newColor === c
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent opacity-80'
                      }`}
                      aria-label={`Cor ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Criar Caixinha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Guardar / Resgatar */}
      {moveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 pt-safe-screen pb-safe-nav overflow-y-auto">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMoveModal(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {moveModal.type === 'deposit' ? 'Guardar em' : 'Resgatar de'} {moveModal.caixinha.name}
              </h3>
              <button
                type="button"
                onClick={() => setMoveModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200/80 dark:border-white/[0.06] text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">
                  {moveModal.type === 'deposit'
                    ? 'Livre c/ Saldo Anterior:'
                    : 'Saldo na Caixinha:'}
                </span>
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatBRL(
                    moveModal.type === 'deposit'
                      ? availableCashWithCarryover
                      : moveModal.caixinha.balance,
                    privacyMode
                  )}
                </strong>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {moveModal.type === 'deposit'
                  ? 'Tira do Saldo Disponível e coloca na Caixinha, sem lançar como despesa mensal.'
                  : 'Devolve da Caixinha para o Saldo Disponível, sem contar como nova receita.'}
              </p>
            </div>

            <form onSubmit={handleMoveSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Valor (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={moveModal.type === 'withdraw' ? moveModal.caixinha.balance : undefined}
                  required
                  autoFocus
                  value={moveAmount}
                  onChange={(e) => setMoveAmount(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2.5 rounded-xl text-base font-semibold font-mono tabular-nums bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                />

                {isOverWithdrawLimit && moveModal && (
                  <div className="mt-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-500/30 flex items-center justify-between gap-2 text-[11px] text-red-700 dark:text-red-300">
                    <span>
                      Saldo máximo disponível nesta Caixinha: {formatBRL(moveModal.caixinha.balance, privacyMode)}.
                    </span>
                    <button
                      type="button"
                      onClick={() => setMoveAmount(moveModal.caixinha.balance.toFixed(2))}
                      className="px-2 py-1 rounded bg-red-600 text-white font-semibold shrink-0"
                    >
                      Ajustar
                    </button>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[50, 100, 200, 500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        const val =
                          moveModal.type === 'withdraw'
                            ? Math.min(moveModal.caixinha.balance, preset)
                            : preset;
                        setMoveAmount(val.toFixed(2));
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-[#1A2234] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#232D42]"
                    >
                      R$ {preset}
                    </button>
                  ))}
                  {moveModal.type === 'withdraw' && moveModal.caixinha.balance > 0 && (
                    <button
                      type="button"
                      onClick={() => setMoveAmount(moveModal.caixinha.balance.toFixed(2))}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300"
                    >
                      Tudo
                    </button>
                  )}
                </div>
              </div>

              {activeAccounts.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {moveModal.type === 'deposit' ? 'Conta de origem' : 'Conta de destino'}
                  </label>
                  <select
                    value={moveAccountId}
                    onChange={(e) => setMoveAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                  >
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.institution} ({formatBRL(acc.balance, privacyMode)})
                      </option>
                    ))}
                    <option value="manual">Saldo livre manual</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={moveNote}
                  onChange={(e) => setMoveNote(e.target.value)}
                  placeholder="Ex.: Sobra do mês"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMoveModal(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isOverWithdrawLimit}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-40 ${
                    moveModal.type === 'deposit'
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {moveModal.type === 'deposit' ? 'Confirmar Guardar' : 'Confirmar Resgate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Caixinha */}
      {editModal && onUpdateCaixinha && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 pt-safe-screen pb-safe-nav overflow-y-auto">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setEditModal(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Editar Caixinha
              </h3>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Caixinha
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Objetivo / Meta (opcional, R$)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editTarget}
                  onChange={(e) => setEditTarget(e.target.value)}
                  placeholder="Deixe vazio para sem meta"
                  className="w-full px-3 py-2.5 rounded-xl text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#1A2234] border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Cor
                </label>
                <div className="flex items-center gap-2">
                  {CAIXINHA_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setEditColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        editColor === c
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent opacity-80'
                      }`}
                      aria-label={`Cor ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
