import {
  AppLanguage,
  EntryStatus,
  NavTab,
  PaymentMethod,
} from '../types/finance';

export const STORAGE_LANG_KEY = 'tpc_app_language';

export const LANGUAGE_OPTIONS: {
  id: AppLanguage;
  labelPt: string;
  nativeLabel: string;
  codeLabel: string;
}[] = [
  { id: 'pt', labelPt: 'Português', nativeLabel: 'Português (Nativo)', codeLabel: 'PT-BR' },
  { id: 'en', labelPt: 'Inglês', nativeLabel: 'English', codeLabel: 'EN' },
  { id: 'es', labelPt: 'Espanhol', nativeLabel: 'Español', codeLabel: 'ES' },
];

export function normalizeLanguage(raw?: unknown): AppLanguage {
  if (raw === 'en' || raw === 'es' || raw === 'pt') {
    return raw;
  }
  return 'pt';
}

export function loadStoredLanguage(): AppLanguage {
  try {
    if (typeof localStorage === 'undefined') return 'pt';
    return normalizeLanguage(localStorage.getItem(STORAGE_LANG_KEY));
  } catch {
    return 'pt';
  }
}

export function saveStoredLanguage(lang: AppLanguage): void {
  const safe = normalizeLanguage(lang);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_LANG_KEY, safe);
    }
  } catch {
    // Ignore storage quota / restricted iframe errors
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = safe === 'pt' ? 'pt-BR' : safe === 'en' ? 'en' : 'es';
  }
}

export function getIntlLocale(lang: AppLanguage): string {
  if (lang === 'en') return 'en-US';
  if (lang === 'es') return 'es-ES';
  return 'pt-BR';
}

const MONTHS_FULL: Record<AppLanguage, readonly string[]> = {
  pt: [
    'JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO',
    'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
  ],
  en: [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
  ],
  es: [
    'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
    'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE',
  ],
};

const MONTHS_SHORT: Record<AppLanguage, readonly string[]> = {
  pt: ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'],
  en: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'],
  es: ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'],
};

export function getMonthNamesFull(lang: AppLanguage): readonly string[] {
  return MONTHS_FULL[normalizeLanguage(lang)];
}

export function getMonthNamesShort(lang: AppLanguage): readonly string[] {
  return MONTHS_SHORT[normalizeLanguage(lang)];
}

export function translatePaymentMethod(
  method: PaymentMethod | undefined,
  lang: AppLanguage
): string {
  const l = normalizeLanguage(lang);
  if (l === 'en') {
    switch (method) {
      case 'credit': return 'Credit';
      case 'debit': return 'Debit';
      case 'pix': return 'Pix';
      case 'transfer': return 'Transfer';
      case 'cash': return 'Cash';
      default: return 'Debit / Manual';
    }
  }
  if (l === 'es') {
    switch (method) {
      case 'credit': return 'Crédito';
      case 'debit': return 'Débito';
      case 'pix': return 'Pix';
      case 'transfer': return 'Transferencia';
      case 'cash': return 'Efectivo';
      default: return 'Débito / Manual';
    }
  }
  switch (method) {
    case 'credit': return 'Crédito';
    case 'debit': return 'Débito';
    case 'pix': return 'Pix';
    case 'transfer': return 'Transferência';
    case 'cash': return 'Dinheiro';
    default: return 'Débito / Manual';
  }
}

export function translateEntryStatus(status: EntryStatus, lang: AppLanguage): string {
  const l = normalizeLanguage(lang);
  if (l === 'en') {
    return status === 'paid' ? 'Paid / Confirmed' : status === 'pending' ? 'Pending' : 'Projected';
  }
  if (l === 'es') {
    return status === 'paid' ? 'Pagado / Confirmado' : status === 'pending' ? 'Pendiente' : 'Proyectado';
  }
  return status === 'paid' ? 'Confirmado' : status === 'pending' ? 'Pendente' : 'Projetado';
}

export function translateGoalStatus(
  status: 'achieved' | 'ontrack' | 'behind',
  lang: AppLanguage
): string {
  const l = normalizeLanguage(lang);
  if (l === 'en') {
    return status === 'achieved' ? 'Goal Achieved' : status === 'behind' ? 'Behind Pace' : 'On Track';
  }
  if (l === 'es') {
    return status === 'achieved' ? 'Meta Alcanzada' : status === 'behind' ? 'Atención al Ritmo' : 'Buen Ritmo';
  }
  return status === 'achieved' ? 'Meta Atingida' : status === 'behind' ? 'Atenção ao ritmo' : 'Ritmo Saudável';
}

export interface AppTranslations {
  sidebar: {
    subtitle: string;
    closeMenu: string;
    navAria: string;
    nav: Record<NavTab, string>;
    lockSession: string;
    logoutSwitchCpf: string;
  };
  topBar: {
    tabs: Record<NavTab, { section: string; subtitle: string }>;
    openMenu: string;
    showValuesTitle: string;
    hideValuesTitle: string;
    hiddenValues: string;
    hideValues: string;
    toLightTheme: string;
    toDarkTheme: string;
    toggleThemeAria: string;
    newEntry: string;
  };
  settings: {
    languageCardTitle: string;
    languageCardSubtitle: string;
    languageActiveLabel: string;
    languageSwitchedNotice: string;
    subTabs: {
      monitoring: string;
      goals: string;
      grid: string;
      security: string;
    };
    monitoring: {
      syncFrequency: string;
      every15m: string;
      every30m: string;
      every1h: string;
      every6h: string;
      anomalySensitivity: string;
      alertsInCenter: string;
      autoRulesTitle: string;
      autoRulesDesc: string;
      keywordPlaceholder: string;
      addRule: string;
      limitsTitle: string;
      averageLabel: string;
      noLimitPlaceholder: string;
      recurringTitle: string;
      anomaliesTitle: string;
      noAnomalies: string;
    };
    goals: {
      createTitle: string;
      createDesc: string;
      titleLabel: string;
      titlePlaceholder: string;
      targetLabel: string;
      deadlineLabel: string;
      baseLabel: string;
      baseResult: string;
      baseSavings: string;
      baseCombined: string;
      createBtn: string;
      monitoredTitle: string;
      noGoals: string;
      removeGoal: string;
      realProgress: string;
    };
    grid: {
      closingDay: string;
      variationDisplay: string;
      varBoth: string;
      varCurrency: string;
      varPercent: string;
      showZeroMonths: string;
      manageRowsTitle: string;
      blockIncome: string;
      blockFixed: string;
      blockVariable: string;
      blockSavings: string;
      newRowPlaceholder: string;
      dayPlaceholder: string;
      createRowBtn: string;
      dayLabel: string;
      visibleLabel: string;
      hiddenLabel: string;
    };
    security: {
      bioTitle: string;
      bioActive: string;
      bioInactive: string;
      registeredDevice: string;
      noDeviceLinked: string;
      bioReady: string;
      bioReinstallHint: string;
      bioEnableHint: string;
      reenableBio: string;
      enableBio: string;
      testBio: string;
      disableBio: string;
      pinTitle: string;
      currentPin: string;
      newPin: string;
      confirmPin: string;
      updatePinBtn: string;
      autoLock: string;
      minutesSuffix: string;
      hideOnOpen: string;
      lockOnBackground: string;
      lockOnBackgroundHint: string;
      rememberedCpfLabel: string;
      noSavedCpf: string;
      forgetCpf: string;
      maskCpfOnLogin: string;
      portabilityTitle: string;
      portabilityDesc: string;
      exportPdfBtn: string;
      exportJsonBtn: string;
      importJsonBtn: string;
      simulateReinstallBtn: string;
      loadDemoBtn: string;
      confirmLoadDemoBtn: string;
      clearAllBtn: string;
      confirmClearAllBtn: string;
      cancelBtn: string;
      msgJsonOk: string;
      msgJsonExported: string;
      msgJsonInvalid: string;
      msgPinDigits: string;
      msgPinMismatch: string;
      msgPinUpdated: string;
      msgPinError: string;
      msgBioLinked: string;
      msgBioConfigError: string;
      msgBioMissingLocal: string;
      msgBioValidated: string;
      msgBioTestError: string;
      msgBioDisabled: string;
      msgBioDisableError: string;
      msgCpfForgotten: string;
      msgDemoLoaded: string;
      msgClearedAll: string;
    };
  };
  matrix: {
    monthInFocus: string;
    incomeIn: string;
    incomeSub: string;
    expensesIn: string;
    fixedShort: string;
    varShort: string;
    resultOf: string;
    surplusSub: string;
    deficitSub: string;
    cardInvoices: string;
    openFinanceTitle: string;
    paymentDist: string;
    credit: string;
    debit: string;
    pix: string;
    spotMonth: string;
    installmentsMonth: string;
    remShort: string;
    dedupLabel: string;
    invoicesIn: string;
    closingShort: string;
    dueShort: string;
    availLimit: string;
    ofWord: string;
    directFeedTitle: string;
    directFeedSub: string;
    filterAll: string;
    filterIncome: string;
    searchFeedPlaceholder: string;
    noFeedMoves: string;
    noDuplicateTag: string;
    goalsTitle: string;
    configureGoals: string;
    noGoalsDefined: string;
    addFirstGoal: string;
    deadlinePrefix: string;
    tracksSavings: string;
    tracksResult: string;
    tracksCombined: string;
    currentLabel: string;
    missingPrefix: string;
    goalExceeded: string;
    annualIncome: string;
    annualExpense: string;
    annualNetResult: string;
    annualSaved: string;
    autoDetectedPrefix: string;
    autoDetectedSuffix: string;
    highlightPrefix: string;
    inspectCell: string;
    filterCategoryPlaceholder: string;
    hideZeroMonths: string;
    showAll12Months: string;
    downloadPdf: string;
    addRow: string;
    blockLabel: string;
    rowNameLabel: string;
    rowNamePlaceholder: string;
    refDayOpt: string;
    createRow: string;
    cancel: string;
    colCategoryRef: string;
    colConsolidated: string;
    block1Title: string;
    block1Sub: string;
    totalIncome: string;
    annualGainSub: string;
    block2Title: string;
    block2Sub: string;
    totalFixed: string;
    block3Title: string;
    block3Sub: string;
    totalVariable: string;
    totalExpenseRow: string;
    annualSpendSub: string;
    resultRow: string;
    neutral: string;
    surplus: string;
    attention: string;
    deficit: string;
    positiveBalance: string;
    negativeBalance: string;
    reserveContribution: string;
    totalValueSub: string;
    footerHint: string;
    activeCategories: string;
    entriesShort: string;
    moveUp: string;
    moveDown: string;
    hideRow: string;
  };
  cards: {
    title: string;
    subtitle: string;
    newCardBtn: string;
    newPurchaseBtn: string;
  };
  modals: {
    newEntryTitle: string;
    categoryRowLabel: string;
    groupIncome: string;
    groupFixed: string;
    groupVariable: string;
    groupSavings: string;
    monthLabel: string;
    dayLabel: string;
    amountLabel: string;
    methodLabel: string;
    accountLabel: string;
    manualAccount: string;
    statusLabel: string;
    statusPaid: string;
    statusPending: string;
    statusProjected: string;
    natureLabel: string;
    natureReal: string;
    natureInternal: string;
    natureInvoice: string;
    installmentLabel: string;
    ofTotalLabel: string;
    merchantLabel: string;
    merchantPlaceholder: string;
    cancel: string;
    saveEntry: string;
    cellTotal: string;
    monthlyAvg: string;
    overLimitTitle: string;
    overLimitDesc: string;
    directEditLabel: string;
    applyTotal: string;
    cellEntriesTitle: string;
    noCellEntries: string;
    addSingleEntryTitle: string;
    addEntryToCellBtn: string;
    notSummedTag: string;
    dayShort: string;
    lockTitle: string;
    pinInputLabel: string;
    unlockBtn: string;
    validating: string;
    unlockWithBio: string;
    waitingBio: string;
    endSessionSwitchCpf: string;
    bioNativeFooter: string;
    bioServerFooter: string;
    offlineBanner: string;
  };
  auth: {
    brandSubtitle: string;
    stageCpfKicker: string;
    stageCpfTitle: string;
    stageCpfDesc: string;
    cpfLabel: string;
    revealCpf: string;
    maskCpf: string;
    clearSwitchCpf: string;
    cpfHintEmpty: string;
    cpfDigitsCount: string;
    cpfRememberedReady: string;
    cpfValid: string;
    cpfInvalidCheck: string;
    lastVaultDevice: string;
    quickAccess: string;
    forgetCpf: string;
    checkingCpf: string;
    continueBtn: string;
    backChangeCpf: string;
    pinLabel: string;
    enterWithBio: string;
    validatingBio: string;
    enterWithPin: string;
    unlockingAccount: string;
    newRegKicker: string;
    step3Title: string;
    zeroGridTag: string;
    regPinLabel: string;
    confirmPinLabel: string;
    enableBioLabel: string;
    zeroStartBanner: string;
    finishCreateBtn: string;
    creatingVaultBtn: string;
    footerSecurity: string;
  };
  daily: {
    comparison: {
      title: string;
      vsLabel: string;
      income: string;
      expenses: string;
      netResult: string;
      noPrevMonthData: string;
      prevPrefix: string;
    };
    tabs: {
      recurring: string;
      limits: string;
      installments: string;
      search: string;
    };
    recurring: {
      title: string;
      subtitle: string;
      pendingMonthTotal: string;
      overdueAlertSingular: string;
      overdueAlertPlural: string;
      dueSoonAlert: string;
      addBtn: string;
      titleLabel: string;
      titlePlaceholder: string;
      amountLabel: string;
      dueDayLabel: string;
      categoryLabel: string;
      noCategory: string;
      saveBtn: string;
      cancelBtn: string;
      statusPaid: string;
      statusPending: string;
      statusOverdue: string;
      dueDayShort: string;
      dueToday: string;
      dueInDaysPrefix: string;
      dueInDaysSuffix: string;
      emptyTitle: string;
      deleteTitle: string;
    };
    limits: {
      title: string;
      subtitle: string;
      overCeilingBadge: string;
      nearCeilingBadge: string;
      healthyBadge: string;
      noLimitBadge: string;
      setLimitBtn: string;
      editLimitBtn: string;
      limitPlaceholder: string;
      saveBtn: string;
      clearBtn: string;
      spentOf: string;
      remainingPrefix: string;
      exceededPrefix: string;
      emptyCategories: string;
    };
    search: {
      title: string;
      subtitle: string;
      placeholder: string;
      clearBtn: string;
      resultsSuffix: string;
      emptyHint: string;
      noResults: string;
      openCellHint: string;
      statusPaid: string;
      statusPending: string;
      statusProjected: string;
    };
    installments: {
      title: string;
      subtitle: string;
      activePlans: string;
      totalRemaining: string;
      nextMonthCommitted: string;
      paidCountLabel: string;
      remainingCountLabel: string;
      upcomingTitle: string;
      emptyTitle: string;
      paidLabel: string;
      remainingLabel: string;
      perMonthShort: string;
    };
  };
}

const PT_TRANSLATIONS: AppTranslations = {
  sidebar: {
    subtitle: 'Controle Financeiro',
    closeMenu: 'Fechar menu',
    navAria: 'Navegação principal',
    nav: {
      matrix: 'Grade Mensal',
      cards: 'Cartões',
      downloads: 'Download',
      settings: 'Configurações',
    },
    lockSession: 'Bloquear Sessão',
    logoutSwitchCpf: 'Sair / Trocar CPF',
  },
  topBar: {
    tabs: {
      matrix: {
        section: 'Painel Financeiro',
        subtitle: 'Saldo disponível, previsão do mês, caixinha e cartões',
      },
      cards: {
        section: 'Cartões de Crédito & Parcelamentos',
        subtitle: 'Limites livres, parcelas 1x–24x, fechamento e melhor dia de compra',
      },
      downloads: {
        section: 'Central de Download',
        subtitle: 'Importação de planilha (CSV/Excel) e relatório em PDF',
      },
      settings: {
        section: 'Central de Configurações',
        subtitle: 'Idioma, monitoramento automático, estrutura da grade e privacidade',
      },
    },
    openMenu: 'Abrir menu',
    showValuesTitle: 'Mostrar valores financeiros',
    hideValuesTitle: 'Ocultar valores financeiros',
    hiddenValues: 'Valores Ocultos',
    hideValues: 'Ocultar Valores',
    toLightTheme: 'Alternar para Light Mode',
    toDarkTheme: 'Alternar para Dark Mode',
    toggleThemeAria: 'Alternar tema',
    newEntry: 'Novo Lançamento',
  },
  settings: {
    languageCardTitle: 'Idioma do Aplicativo',
    languageCardSubtitle: 'Altere o idioma da interface imediatamente. Português é o idioma nativo padrão.',
    languageActiveLabel: 'Ativo',
    languageSwitchedNotice: 'Idioma atualizado para Português (Nativo).',
    subTabs: {
      monitoring: 'Monitoramento Automático',
      goals: 'Metas de Economia',
      grid: 'Grade & Ciclo Mensal',
      security: 'Segurança & Privacidade',
    },
    monitoring: {
      syncFrequency: 'Frequência de Verificação Automática',
      every15m: 'A cada 15 minutos',
      every30m: 'A cada 30 minutos',
      every1h: 'A cada 1 hora',
      every6h: 'A cada 6 horas',
      anomalySensitivity: 'Sensibilidade do Detector de Picos (% acima da média)',
      alertsInCenter: 'Alertas na Central',
      autoRulesTitle: 'Regras de Auto-Categorização Bancária',
      autoRulesDesc: 'Palavras-chave detectadas nas descrições bancárias são direcionadas automaticamente para a linha correspondente da grade.',
      keywordPlaceholder: 'Palavra-chave (ex.: ifood, farmacia, pix)',
      addRule: 'Adicionar Regra',
      limitsTitle: 'Limites de Alerta por Categoria (Teto Mensal em R$)',
      averageLabel: 'Média',
      noLimitPlaceholder: 'Sem teto',
      recurringTitle: 'Assinaturas & Compromissos Recorrentes Detectados',
      anomaliesTitle: 'Anomalias & Picos Fora da Curva',
      noAnomalies: 'Nenhuma anomalia ou estouro de teto detectado no momento.',
    },
    goals: {
      createTitle: 'Definir Nova Meta de Economia',
      createDesc: 'Cada meta cadastrada aqui gera automaticamente uma barra de progresso em tempo real na interface principal da Grade Mensal e no Relatório PDF.',
      titleLabel: 'Título da Meta',
      titlePlaceholder: 'Ex.: Economizar R$ 10.000 até Dezembro',
      targetLabel: 'Valor Alvo (R$)',
      deadlineLabel: 'Prazo (Mês)',
      baseLabel: 'Base de Cálculo',
      baseResult: 'Resultado Líquido',
      baseSavings: 'Guardado (Reserva)',
      baseCombined: 'Guardado + Resultado',
      createBtn: 'Criar Meta',
      monitoredTitle: 'Metas Monitoradas',
      noGoals: 'Nenhuma meta cadastrada ainda.',
      removeGoal: 'Remover meta',
      realProgress: 'Progresso real',
    },
    grid: {
      closingDay: 'Dia de Fechamento / Corte do Mês',
      variationDisplay: 'Exibição de Variações',
      varBoth: 'Valor (R$) e Percentual (%)',
      varCurrency: 'Apenas Valor (R$)',
      varPercent: 'Apenas Percentual (%)',
      showZeroMonths: 'Exibir Meses Zerados (Jan/Fev/Dez)',
      manageRowsTitle: 'Gerenciar Linhas da Grade (Editar Dias D/XX, Reordenar, Ocultar ou Criar)',
      blockIncome: 'Receitas',
      blockFixed: 'Despesas Fixas',
      blockVariable: 'Despesas Variáveis',
      blockSavings: 'Reserva',
      newRowPlaceholder: 'Nome da nova linha',
      dayPlaceholder: 'Dia (1-31)',
      createRowBtn: 'Criar Linha',
      dayLabel: 'Dia:',
      visibleLabel: 'Visível',
      hiddenLabel: 'Reexibir',
    },
    security: {
      bioTitle: 'Biometria Nativa Android & WebAuthn',
      bioActive: 'Ativa no Cofre',
      bioInactive: 'Desativada',
      registeredDevice: 'Dispositivo registrado:',
      noDeviceLinked: 'Nenhum dispositivo vinculado',
      bioReady: 'Autenticação biométrica pronta neste dispositivo.',
      bioReinstallHint: 'Este dispositivo ainda não foi pareado (ex.: após reinstalação). Reative abaixo.',
      bioEnableHint: 'Ative para desbloquear com Biometria Nativa Android (BiometricPrompt) ou Passkey WebAuthn.',
      reenableBio: 'Reativar neste Dispositivo',
      enableBio: 'Ativar Biometria',
      testBio: 'Testar Biometria',
      disableBio: 'Desativar',
      pinTitle: 'PIN de Contingência & Privacidade da Sessão',
      currentPin: 'PIN Atual',
      newPin: 'Novo PIN',
      confirmPin: 'Confirmar',
      updatePinBtn: 'Atualizar PIN Criptografado',
      autoLock: 'Bloqueio Automático',
      minutesSuffix: 'minutos',
      hideOnOpen: 'Ocultar Valores ao Abrir',
      lockOnBackground: 'Bloquear ao Minimizar ou Trocar de Aba',
      lockOnBackgroundHint: 'Exige PIN ou biometria ao retornar após minimizar o app, trocar de aba ou apagar a tela.',
      rememberedCpfLabel: 'Memória do último CPF na identificação:',
      noSavedCpf: 'Nenhum CPF salvo',
      forgetCpf: 'Esquecer CPF neste dispositivo',
      maskCpfOnLogin: 'Mascarar CPF pré-preenchido até focar/editar (Privacidade)',
      portabilityTitle: 'Portabilidade, Recuperação & Dados Operacionais',
      portabilityDesc: 'Seus dados ficam armazenados localmente neste aparelho com segurança (IndexedDB + localStorage) e backup automático a cada 24h. Exporte ou importe backups .json quando quiser transferir ou guardar uma cópia extra.',
      exportPdfBtn: 'Relatório Anual (PDF)',
      exportJsonBtn: 'Exportar Backup (.json)',
      importJsonBtn: 'Importar Backup (JSON)',
      simulateReinstallBtn: 'Simular Reinstalação (Limpar Cache & Sair)',
      loadDemoBtn: 'Carregar Dados de Exemplo (2026)',
      confirmLoadDemoBtn: 'Confirmar Carga Exemplo 2026',
      clearAllBtn: 'Zerar Todos os Dados Operacionais',
      confirmClearAllBtn: 'Confirmar Zerar Tudo',
      cancelBtn: 'Cancelar',
      msgJsonOk: 'Backup JSON importado e sincronizado com o cofre.',
      msgJsonExported: 'Backup JSON gerado e baixado com segurança.',
      msgJsonInvalid: 'Estrutura do arquivo JSON inválida.',
      msgPinDigits: 'Informe seu PIN atual e um novo PIN numérico de 4 dígitos.',
      msgPinMismatch: 'A confirmação do novo PIN não confere.',
      msgPinUpdated: 'PIN atualizado com hash criptográfico no cofre.',
      msgPinError: 'Erro ao atualizar PIN.',
      msgBioLinked: 'Biometria vinculada a este dispositivo',
      msgBioConfigError: 'Erro ao configurar biometria.',
      msgBioMissingLocal: 'Chave biométrica local não encontrada neste navegador. Clique em Reativar Biometria.',
      msgBioValidated: 'Biometria validada com sucesso',
      msgBioTestError: 'Falha ao testar biometria.',
      msgBioDisabled: 'Biometria desativada. Acesso mantido via PIN.',
      msgBioDisableError: 'Erro ao desativar biometria.',
      msgCpfForgotten: 'Último CPF removido da memória rápida deste dispositivo.',
      msgDemoLoaded: 'Dados de exemplo 2026 carregados na grade, contas e metas.',
      msgClearedAll: 'Todos os dados operacionais foram zerados (R$ 0,00 / 0 de 5 contas).',
    },
  },
  matrix: {
    monthInFocus: 'Mês em Questão · Visão Principal',
    incomeIn: 'Receitas em',
    incomeSub: 'Entradas e saldo em caixa do mês',
    expensesIn: 'Gastos em',
    fixedShort: 'Fixas',
    varShort: 'Var',
    resultOf: 'Resultado de',
    surplusSub: 'Superávit disponível no mês',
    deficitSub: 'Atenção: déficit no mês',
    cardInvoices: 'Faturas de Cartão',
    openFinanceTitle: 'Cartões, Modalidades & Faturas',
    paymentDist: 'Distribuição por Forma de Pagamento',
    credit: 'Crédito',
    debit: 'Débito',
    pix: 'Pix',
    spotMonth: 'À Vista no Mês',
    installmentsMonth: 'Parcelado',
    remShort: 'Rest.',
    dedupLabel: 'transf. interna(s)/pgto(s) de fatura desduplicados',
    invoicesIn: 'Faturas de Cartão de Crédito em',
    closingShort: 'Fech.',
    dueShort: 'Venc.',
    availLimit: 'Lim. disp.',
    ofWord: 'de',
    directFeedTitle: 'Extrato Direto das Contas · Onde Foi Gasto',
    directFeedSub: 'Rastreamento por estabelecimento, conta conectada e modalidade (Crédito / Débito / Pix)',
    filterAll: 'Todos',
    filterIncome: 'Entradas',
    searchFeedPlaceholder: 'Buscar onde foi gasto, categoria ou banco...',
    noFeedMoves: 'Nenhuma movimentação encontrada para este filtro em',
    noDuplicateTag: 'Não duplica gasto',
    goalsTitle: 'Metas de Economia',
    configureGoals: 'Configurar Metas na Central',
    noGoalsDefined: 'Nenhuma meta de economia definida.',
    addFirstGoal: 'Adicionar primeira meta',
    deadlinePrefix: 'Prazo:',
    tracksSavings: 'Acompanha Guardado',
    tracksResult: 'Acompanha Resultado Líquido',
    tracksCombined: 'Acompanha Guardado + Resultado',
    currentLabel: 'Atual:',
    missingPrefix: 'Faltam',
    goalExceeded: 'superada',
    annualIncome: 'Ganho Total Anual',
    annualExpense: 'Gasto Total Anual',
    annualNetResult: 'Resultado Líquido Anual',
    annualSaved: 'Valor Total Guardado',
    autoDetectedPrefix: 'Monitoramento Automático detectou',
    autoDetectedSuffix: 'evento(s) de atenção',
    highlightPrefix: 'Destaque:',
    inspectCell: 'Inspecionar Célula',
    filterCategoryPlaceholder: 'Filtrar categoria...',
    hideZeroMonths: 'Ocultar Meses Zerados',
    showAll12Months: 'Mostrar Todos os 12 Meses',
    downloadPdf: 'Baixar Relatório Anual (PDF)',
    addRow: 'Adicionar Linha',
    blockLabel: 'Bloco',
    rowNameLabel: 'Nome da Categoria / Fonte',
    rowNamePlaceholder: 'Ex.: FREELANCE ou ACADEMIA',
    refDayOpt: 'Dia Ref. (opcional)',
    createRow: 'Criar Linha',
    cancel: 'Cancelar',
    colCategoryRef: 'Categoria / Referência',
    colConsolidated: 'Consolidado',
    block1Title: 'Bloco 1 · Receitas',
    block1Sub: 'Fontes de entrada, salários, extras e valor em caixa',
    totalIncome: 'TOTAL (Receitas)',
    annualGainSub: 'GANHO TOTAL ANUAL',
    block2Title: 'Bloco 2 · Despesas F (Fixas)',
    block2Sub: 'Compromissos mensais recorrentes e assinaturas',
    totalFixed: 'TOTAL FIXAS',
    block3Title: 'Bloco 3 · Despesas V (Variáveis)',
    block3Sub: 'Consumo, faturas de cartão, impostos anuais e lazer',
    totalVariable: 'TOTAL VARIAVEL',
    totalExpenseRow: 'TOTAL DE GASTO (Fixas + Variáveis)',
    annualSpendSub: 'GASTO TOTAL ANUAL',
    resultRow: 'RESULTADO (Receitas − Gastos)',
    neutral: 'Neutro',
    surplus: 'Superávit',
    attention: 'Atenção',
    deficit: 'Déficit',
    positiveBalance: 'Saldo Positivo',
    negativeBalance: 'Saldo Negativo',
    reserveContribution: 'Aporte Reserva',
    totalValueSub: 'VALOR TOTAL',
    footerHint: 'Clique em qualquer célula ou coluna de mês para detalhar lançamentos, faturas ou trocar o mês em questão.',
    activeCategories: 'categorias ativas',
    entriesShort: 'lanç.',
    moveUp: 'Mover para cima',
    moveDown: 'Mover para baixo',
    hideRow: 'Ocultar linha',
  },
  cards: {
    title: 'Cartões de Crédito & Parcelamentos',
    subtitle: 'Gerencie seus cartões, faturas mensais, limites livres e melhor dia de compra.',
    newCardBtn: 'Novo Cartão',
    newPurchaseBtn: 'Nova Compra',
  },
  modals: {
    newEntryTitle: 'Novo Lançamento',
    categoryRowLabel: 'Categoria / Linha da Grade',
    groupIncome: 'Receitas',
    groupFixed: 'Despesas Fixas',
    groupVariable: 'Despesas Variáveis',
    groupSavings: 'Patrimônio / Guardado',
    monthLabel: 'Mês',
    dayLabel: 'Dia',
    amountLabel: 'Valor (R$)',
    methodLabel: 'Modalidade',
    accountLabel: 'Conta Bancária / Cartão',
    manualAccount: 'Manual / Dinheiro',
    statusLabel: 'Status',
    statusPaid: 'Pago / Recebido',
    statusPending: 'Pendente',
    statusProjected: 'Projetado',
    natureLabel: 'Natureza',
    natureReal: 'Real',
    natureInternal: 'Transf. Interna',
    natureInvoice: 'Pgto Fatura',
    installmentLabel: 'Parcela',
    ofTotalLabel: 'De (Total)',
    merchantLabel: 'Onde foi gasto / Estabelecimento',
    merchantPlaceholder: 'Ex.: Supermercado Assaí, Posto Shell, Restaurante...',
    cancel: 'Cancelar',
    saveEntry: 'Salvar Lançamento',
    cellTotal: 'Total da Célula',
    monthlyAvg: 'Média Mensal',
    overLimitTitle: 'Teto da categoria ultrapassado',
    overLimitDesc: 'Limite configurado em',
    directEditLabel: 'Edição Direta do Valor Consolidado (R$)',
    applyTotal: 'Aplicar Total',
    cellEntriesTitle: 'Lançamentos que compõem esta célula',
    noCellEntries: 'Nenhum lançamento registrado neste mês. Use o formulário abaixo para adicionar.',
    addSingleEntryTitle: 'Adicionar Novo Lançamento Pontual',
    addEntryToCellBtn: 'Adicionar Lançamento à Célula',
    notSummedTag: 'Não somado ao gasto',
    dayShort: 'Dia',
    lockTitle: 'Sessão Protegida',
    pinInputLabel: 'PIN de Acesso (4 dígitos)',
    unlockBtn: 'Desbloquear Painel',
    validating: 'Validando...',
    unlockWithBio: 'Desbloquear com',
    waitingBio: 'Aguardando biometria...',
    endSessionSwitchCpf: 'Encerrar Sessão / Trocar CPF',
    bioNativeFooter: 'Biometria Nativa Android · Cofre por CPF',
    bioServerFooter: 'Validação criptográfica local · Cofre no aparelho',
    offlineBanner: 'Cofre local protegido neste aparelho (IndexedDB)',
  },
  auth: {
    brandSubtitle: 'Cofre Local Vinculado ao CPF · PIN de 4 Dígitos & Biometria',
    stageCpfKicker: 'Identificação por CPF',
    stageCpfTitle: 'Informe seu CPF para acessar ou criar seu cofre',
    stageCpfDesc: 'Seus dados ficam vinculados ao CPF e preservados com segurança mesmo após atualização ou reinstalação.',
    cpfLabel: 'CPF do Titular',
    revealCpf: 'Revelar CPF',
    maskCpf: 'Mascarar CPF',
    clearSwitchCpf: 'Limpar / Trocar CPF',
    cpfHintEmpty: 'Validação real dos dígitos verificadores (Receita/CPF)',
    cpfDigitsCount: 'dígitos informados',
    cpfRememberedReady: 'Último CPF lembrado · pronto para autenticar',
    cpfValid: 'CPF válido',
    cpfInvalidCheck: 'Dígitos verificadores inválidos',
    lastVaultDevice: 'Último cofre acessado neste dispositivo:',
    quickAccess: 'Acesso rápido (PIN / Biometria)',
    forgetCpf: 'Esquecer CPF',
    checkingCpf: 'Verificando CPF...',
    continueBtn: 'Continuar',
    backChangeCpf: 'Trocar CPF',
    pinLabel: 'Senha numérica (PIN de 4 dígitos)',
    enterWithBio: 'Entrar com Biometria',
    validatingBio: 'Validando biometria...',
    enterWithPin: 'Desbloquear Cofre com PIN',
    unlockingAccount: 'Desbloqueando cofre local...',
    newRegKicker: 'Novo Cadastro',
    step3Title: 'PIN de 4 Dígitos & Digital',
    zeroGridTag: 'Primeiro Acesso Real (Grade Zerada)',
    regPinLabel: 'Senha numérica (PIN de 4 dígitos) *',
    confirmPinLabel: 'Confirmar PIN (4 dígitos) *',
    enableBioLabel: 'Ativar Digital / Biometria neste dispositivo',
    zeroStartBanner: 'Primeiro Acesso Real: sua grade iniciará totalmente zerada (R$ 0,00 e 0/5 contas) pronta para seus lançamentos reais.',
    finishCreateBtn: 'Concluir Cadastro e Acessar',
    creatingVaultBtn: 'Criando Cofre Seguro...',
    footerSecurity: 'PIN protegido com hash criptográfico · Recuperação persistente por CPF',
  },
  daily: {
    comparison: {
      title: 'Resumo Mensal Comparativo',
      vsLabel: 'vs',
      income: 'Receitas',
      expenses: 'Despesas Totais',
      netResult: 'Saldo Líquido',
      noPrevMonthData: 'Sem base no mês anterior',
      prevPrefix: 'Ant.:',
    },
    tabs: {
      recurring: 'Contas Recorrentes',
      limits: 'Limites por Categoria',
      installments: 'Parcelas Futuras',
      search: 'Busca Rápida',
    },
    recurring: {
      title: 'Contas Recorrentes & Vencimentos',
      subtitle: 'Acompanhe contas fixas mensais, datas de vencimento e pendências do mês',
      pendingMonthTotal: 'Pendente no mês',
      overdueAlertSingular: 'conta atrasada requer atenção imediata',
      overdueAlertPlural: 'contas atrasadas requerem atenção imediata',
      dueSoonAlert: 'conta(s) vencendo nos próximos dias',
      addBtn: 'Nova Conta Fixa',
      titleLabel: 'Descrição da Conta',
      titlePlaceholder: 'Ex.: Aluguel, Energia, Internet, Academia',
      amountLabel: 'Valor (R$)',
      dueDayLabel: 'Dia Venc.',
      categoryLabel: 'Categoria (opcional)',
      noCategory: 'Sem vínculo na grade',
      saveBtn: 'Salvar Conta',
      cancelBtn: 'Cancelar',
      statusPaid: 'Pago',
      statusPending: 'Pendente',
      statusOverdue: 'Atrasado',
      dueDayShort: 'Venc. D/',
      dueToday: 'Vence hoje',
      dueInDaysPrefix: 'Vence em',
      dueInDaysSuffix: 'd',
      emptyTitle: 'Nenhuma conta recorrente cadastrada ainda. Adicione aluguel, luz, internet ou assinaturas.',
      deleteTitle: 'Remover conta recorrente',
    },
    limits: {
      title: 'Planejamento & Limites por Categoria',
      subtitle: 'Defina tetos mensais de gasto e acompanhe o consumo em tempo real',
      overCeilingBadge: 'Acima do teto',
      nearCeilingBadge: 'Perto do limite',
      healthyBadge: 'Dentro do teto',
      noLimitBadge: 'Sem limite definido',
      setLimitBtn: 'Definir limite',
      editLimitBtn: 'Editar',
      limitPlaceholder: 'Limite (R$)',
      saveBtn: 'Salvar',
      clearBtn: 'Remover',
      spentOf: 'de',
      remainingPrefix: 'Restam',
      exceededPrefix: 'Excedido em',
      emptyCategories: 'Nenhuma categoria de despesa ativa encontrada.',
    },
    search: {
      title: 'Busca Rápida de Lançamentos',
      subtitle: 'Filtre instantaneamente por descrição, estabelecimento, categoria, valor ou status',
      placeholder: 'Buscar ex.: mercado, 885, pago, pendente, aluguel...',
      clearBtn: 'Limpar',
      resultsSuffix: 'lançamento(s)',
      emptyHint: 'Digite um termo ou selecione um filtro rápido para localizar lançamentos em',
      noResults: 'Nenhum lançamento encontrado para esta busca.',
      openCellHint: 'Abrir célula',
      statusPaid: 'Pago',
      statusPending: 'Pendente',
      statusProjected: 'Projetado',
    },
    installments: {
      title: 'Controle de Parcelas Futuras',
      subtitle: 'Acompanhe compras parceladas, parcelas pagas, restantes e impacto nos próximos meses',
      activePlans: 'Parcelamentos Ativos',
      totalRemaining: 'Saldo Total a Pagar',
      nextMonthCommitted: 'Comprometido Próx. Mês',
      paidCountLabel: 'pagas',
      remainingCountLabel: 'restantes',
      upcomingTitle: 'Projeção dos Próximos Meses',
      emptyTitle: 'Nenhuma compra parcelada registrada ainda (ex.: 2/10 em Novo Lançamento).',
      paidLabel: 'Pagas:',
      remainingLabel: 'Restantes:',
      perMonthShort: '/mês',
    },
  },
};

const EN_TRANSLATIONS: AppTranslations = {
  sidebar: {
    subtitle: 'Financial Control',
    closeMenu: 'Close menu',
    navAria: 'Main navigation',
    nav: {
      matrix: 'Monthly Grid',
      cards: 'Cards',
      downloads: 'Downloads',
      settings: 'Settings',
    },
    lockSession: 'Lock Session',
    logoutSwitchCpf: 'Sign Out / Switch CPF',
  },
  topBar: {
    tabs: {
      matrix: {
        section: 'Annual Financial Matrix',
        subtitle: 'Account balance, card invoices, consolidated cash flow',
      },
      cards: {
        section: 'Credit Cards & Installments',
        subtitle: 'Available limits, 1x–24x installments, closing dates & best purchase day',
      },
      downloads: {
        section: 'Download Center',
        subtitle: 'CSV/Excel spreadsheet import and PDF report export',
      },
      settings: {
        section: 'Settings Center',
        subtitle: 'Language, automated monitoring, grid structure and privacy',
      },
    },
    openMenu: 'Open menu',
    showValuesTitle: 'Show financial values',
    hideValuesTitle: 'Hide financial values',
    hiddenValues: 'Values Hidden',
    hideValues: 'Hide Values',
    toLightTheme: 'Switch to Light Mode',
    toDarkTheme: 'Switch to Dark Mode',
    toggleThemeAria: 'Toggle theme',
    newEntry: 'New Entry',
  },
  settings: {
    languageCardTitle: 'Application Language',
    languageCardSubtitle: 'Switch the interface language immediately. Portuguese is the default native language.',
    languageActiveLabel: 'Active',
    languageSwitchedNotice: 'Language updated to English.',
    subTabs: {
      monitoring: 'Auto Monitoring',
      goals: 'Savings Goals',
      grid: 'Grid & Monthly Cycle',
      security: 'Security & Privacy',
    },
    monitoring: {
      syncFrequency: 'Automated Check Frequency',
      every15m: 'Every 15 minutes',
      every30m: 'Every 30 minutes',
      every1h: 'Every 1 hour',
      every6h: 'Every 6 hours',
      anomalySensitivity: 'Spike Detector Sensitivity (% above average)',
      alertsInCenter: 'Alerts in Control Center',
      autoRulesTitle: 'Bank Auto-Categorization Rules',
      autoRulesDesc: 'Keywords detected in bank descriptions are automatically routed to the matching grid row.',
      keywordPlaceholder: 'Keyword (e.g. uber, grocery, pix)',
      addRule: 'Add Rule',
      limitsTitle: 'Category Alert Ceilings (Monthly Cap in BRL)',
      averageLabel: 'Avg',
      noLimitPlaceholder: 'No cap',
      recurringTitle: 'Detected Subscriptions & Recurring Commitments',
      anomaliesTitle: 'Anomalies & Out-of-Pattern Spikes',
      noAnomalies: 'No anomalies or budget ceiling breaches detected.',
    },
    goals: {
      createTitle: 'Create New Savings Goal',
      createDesc: 'Each goal creates a real-time progress bar on the Monthly Grid and Annual PDF Report.',
      titleLabel: 'Goal Title',
      titlePlaceholder: 'e.g. Save R$ 10,000 by December',
      targetLabel: 'Target Amount (R$)',
      deadlineLabel: 'Deadline (Month)',
      baseLabel: 'Tracking Basis',
      baseResult: 'Net Result',
      baseSavings: 'Saved Reserve',
      baseCombined: 'Saved + Net Result',
      createBtn: 'Create Goal',
      monitoredTitle: 'Monitored Goals',
      noGoals: 'No savings goals created yet.',
      removeGoal: 'Remove goal',
      realProgress: 'Real progress',
    },
    grid: {
      closingDay: 'Monthly Closing / Cutoff Day',
      variationDisplay: 'Variation Display',
      varBoth: 'Amount (R$) and Percent (%)',
      varCurrency: 'Amount Only (R$)',
      varPercent: 'Percent Only (%)',
      showZeroMonths: 'Show Zeroed Months (Jan/Feb/Dec)',
      manageRowsTitle: 'Manage Grid Rows (Edit D/XX Days, Reorder, Hide or Add)',
      blockIncome: 'Income',
      blockFixed: 'Fixed Expenses',
      blockVariable: 'Variable Expenses',
      blockSavings: 'Savings Reserve',
      newRowPlaceholder: 'New row name',
      dayPlaceholder: 'Day (1-31)',
      createRowBtn: 'Create Row',
      dayLabel: 'Day:',
      visibleLabel: 'Visible',
      hiddenLabel: 'Unhide',
    },
    security: {
      bioTitle: 'Android Native Biometrics & WebAuthn',
      bioActive: 'Active in Vault',
      bioInactive: 'Disabled',
      registeredDevice: 'Registered device:',
      noDeviceLinked: 'No device linked',
      bioReady: 'Biometric authentication is ready on this device.',
      bioReinstallHint: 'This device is not paired yet (e.g. after reinstall). Re-enable below.',
      bioEnableHint: 'Enable to unlock with Android Native Biometrics (BiometricPrompt) or WebAuthn Passkey.',
      reenableBio: 'Re-enable on This Device',
      enableBio: 'Enable Biometrics',
      testBio: 'Test Biometrics',
      disableBio: 'Disable',
      pinTitle: 'Contingency PIN & Session Privacy',
      currentPin: 'Current PIN',
      newPin: 'New PIN',
      confirmPin: 'Confirm',
      updatePinBtn: 'Update Encrypted PIN',
      autoLock: 'Auto-Lock Timeout',
      minutesSuffix: 'minutes',
      hideOnOpen: 'Hide Values on Open',
      lockOnBackground: 'Lock on Minimize or Tab Switch',
      lockOnBackgroundHint: 'Requires PIN or biometrics when returning after minimizing, switching tabs or locking the screen.',
      rememberedCpfLabel: 'Remembered CPF on sign-in screen:',
      noSavedCpf: 'No saved CPF',
      forgetCpf: 'Forget CPF on this device',
      maskCpfOnLogin: 'Mask pre-filled CPF until focused/edited (Privacy)',
      portabilityTitle: 'Portability, Recovery & Operational Data',
      portabilityDesc: 'Your data is securely stored locally on this device (IndexedDB + localStorage) with 24h automatic snapshots. Export or import .json backups anytime as a voluntary safety copy.',
      exportPdfBtn: 'Annual Report (PDF)',
      exportJsonBtn: 'Export Backup (.json)',
      importJsonBtn: 'Import Backup (JSON)',
      simulateReinstallBtn: 'Simulate Reinstall (Clear Cache & Sign Out)',
      loadDemoBtn: 'Load Sample Data (2026)',
      confirmLoadDemoBtn: 'Confirm Load 2026 Sample',
      clearAllBtn: 'Reset All Operational Data',
      confirmClearAllBtn: 'Confirm Reset All',
      cancelBtn: 'Cancel',
      msgJsonOk: 'JSON backup imported and synced to your vault.',
      msgJsonExported: 'JSON backup generated and downloaded safely.',
      msgJsonInvalid: 'Invalid JSON backup structure.',
      msgPinDigits: 'Enter your current PIN and a new 4-digit numeric PIN.',
      msgPinMismatch: 'New PIN confirmation does not match.',
      msgPinUpdated: 'PIN updated with cryptographic hash in your vault.',
      msgPinError: 'Failed to update PIN.',
      msgBioLinked: 'Biometrics linked to this device',
      msgBioConfigError: 'Failed to configure biometrics.',
      msgBioMissingLocal: 'Local biometric key not found on this browser. Click Re-enable.',
      msgBioValidated: 'Biometrics verified successfully',
      msgBioTestError: 'Failed to test biometrics.',
      msgBioDisabled: 'Biometrics disabled. PIN access remains active.',
      msgBioDisableError: 'Failed to disable biometrics.',
      msgCpfForgotten: 'Last CPF removed from quick memory on this device.',
      msgDemoLoaded: '2026 sample data loaded into grid, accounts and goals.',
      msgClearedAll: 'All operational data reset to zero (R$ 0.00 / 0 of 5 accounts).',
    },
  },
  matrix: {
    monthInFocus: 'Focus Month · Primary Overview',
    incomeIn: 'Income in',
    incomeSub: 'Inflows and cash balance this month',
    expensesIn: 'Expenses in',
    fixedShort: 'Fixed',
    varShort: 'Var',
    resultOf: 'Net Result',
    surplusSub: 'Monthly surplus available',
    deficitSub: 'Warning: monthly deficit',
    cardInvoices: 'Card Invoices',
    openFinanceTitle: 'Cards, Methods & Invoices',
    paymentDist: 'Spending by Payment Method',
    credit: 'Credit',
    debit: 'Debit',
    pix: 'Pix',
    spotMonth: 'Spot / One-time',
    installmentsMonth: 'Installments',
    remShort: 'Rem.',
    dedupLabel: 'internal transfer(s)/bill payment(s) deduplicated',
    invoicesIn: 'Credit Card Invoices in',
    closingShort: 'Close',
    dueShort: 'Due',
    availLimit: 'Avail. limit',
    ofWord: 'of',
    directFeedTitle: 'Direct Account Feed · Where You Spent',
    directFeedSub: 'Tracking by merchant, connected bank and payment method (Credit / Debit / Pix)',
    filterAll: 'All',
    filterIncome: 'Inflows',
    searchFeedPlaceholder: 'Search merchant, category or bank...',
    noFeedMoves: 'No transactions found for this filter in',
    noDuplicateTag: 'Not double-counted',
    goalsTitle: 'Savings Goals',
    configureGoals: 'Configure Goals in Settings',
    noGoalsDefined: 'No savings goals defined yet.',
    addFirstGoal: 'Add first goal',
    deadlinePrefix: 'Deadline:',
    tracksSavings: 'Tracks Saved Reserve',
    tracksResult: 'Tracks Net Result',
    tracksCombined: 'Tracks Saved + Net Result',
    currentLabel: 'Current:',
    missingPrefix: 'Remaining',
    goalExceeded: 'exceeded',
    annualIncome: 'Annual Total Income',
    annualExpense: 'Annual Total Expenses',
    annualNetResult: 'Annual Net Result',
    annualSaved: 'Total Saved Reserve',
    autoDetectedPrefix: 'Automated monitoring detected',
    autoDetectedSuffix: 'attention event(s)',
    highlightPrefix: 'Highlight:',
    inspectCell: 'Inspect Cell',
    filterCategoryPlaceholder: 'Filter category...',
    hideZeroMonths: 'Hide Zero Months',
    showAll12Months: 'Show All 12 Months',
    downloadPdf: 'Download Annual Report (PDF)',
    addRow: 'Add Row',
    blockLabel: 'Block',
    rowNameLabel: 'Category / Source Name',
    rowNamePlaceholder: 'e.g. FREELANCE or GYM',
    refDayOpt: 'Ref. Day (optional)',
    createRow: 'Create Row',
    cancel: 'Cancel',
    colCategoryRef: 'Category / Reference',
    colConsolidated: 'Consolidated',
    block1Title: 'Block 1 · Income',
    block1Sub: 'Income streams, salaries, extras and cash on hand',
    totalIncome: 'TOTAL (Income)',
    annualGainSub: 'ANNUAL TOTAL INCOME',
    block2Title: 'Block 2 · Fixed Expenses',
    block2Sub: 'Recurring monthly commitments and subscriptions',
    totalFixed: 'TOTAL FIXED',
    block3Title: 'Block 3 · Variable Expenses',
    block3Sub: 'Daily spend, card bills, annual taxes and leisure',
    totalVariable: 'TOTAL VARIABLE',
    totalExpenseRow: 'TOTAL EXPENSES (Fixed + Variable)',
    annualSpendSub: 'ANNUAL TOTAL SPEND',
    resultRow: 'RESULT (Income − Expenses)',
    neutral: 'Neutral',
    surplus: 'Surplus',
    attention: 'Watch',
    deficit: 'Deficit',
    positiveBalance: 'Positive Balance',
    negativeBalance: 'Negative Balance',
    reserveContribution: 'Reserve Contribution',
    totalValueSub: 'TOTAL SAVED',
    footerHint: 'Click any cell or month column header to inspect transactions, bills or switch focus month.',
    activeCategories: 'active categories',
    entriesShort: 'entries',
    moveUp: 'Move up',
    moveDown: 'Move down',
    hideRow: 'Hide row',
  },
  cards: {
    title: 'Credit Cards & Installments',
    subtitle: 'Track your cards, monthly invoices, available limits and best purchase day.',
    newCardBtn: 'New Card',
    newPurchaseBtn: 'New Purchase',
  },
  modals: {
    newEntryTitle: 'New Entry',
    categoryRowLabel: 'Category / Grid Row',
    groupIncome: 'Income',
    groupFixed: 'Fixed Expenses',
    groupVariable: 'Variable Expenses',
    groupSavings: 'Wealth / Savings',
    monthLabel: 'Month',
    dayLabel: 'Day',
    amountLabel: 'Amount (R$)',
    methodLabel: 'Method',
    accountLabel: 'Bank Account / Card',
    manualAccount: 'Manual / Cash',
    statusLabel: 'Status',
    statusPaid: 'Paid / Received',
    statusPending: 'Pending',
    statusProjected: 'Projected',
    natureLabel: 'Nature',
    natureReal: 'Standard',
    natureInternal: 'Internal Transfer',
    natureInvoice: 'Bill Payment',
    installmentLabel: 'Installment',
    ofTotalLabel: 'Of (Total)',
    merchantLabel: 'Merchant / Where spent',
    merchantPlaceholder: 'e.g. Supermarket, Gas Station, Restaurant...',
    cancel: 'Cancel',
    saveEntry: 'Save Entry',
    cellTotal: 'Cell Total',
    monthlyAvg: 'Monthly Average',
    overLimitTitle: 'Category ceiling exceeded',
    overLimitDesc: 'Configured limit:',
    directEditLabel: 'Direct Consolidated Value Override (R$)',
    applyTotal: 'Apply Total',
    cellEntriesTitle: 'Entries composing this cell',
    noCellEntries: 'No entries recorded for this month yet. Use the form below to add one.',
    addSingleEntryTitle: 'Add Single Entry',
    addEntryToCellBtn: 'Add Entry to Cell',
    notSummedTag: 'Excluded from expense sum',
    dayShort: 'Day',
    lockTitle: 'Protected Session',
    pinInputLabel: 'Access PIN (4 digits)',
    unlockBtn: 'Unlock Dashboard',
    validating: 'Validating...',
    unlockWithBio: 'Unlock with',
    waitingBio: 'Waiting for biometrics...',
    endSessionSwitchCpf: 'End Session / Switch CPF',
    bioNativeFooter: 'Android Native Biometrics · CPF Vault',
    bioServerFooter: 'Local cryptographic verification · On-device vault',
    offlineBanner: 'Protected local vault on this device (IndexedDB)',
  },
  auth: {
    brandSubtitle: 'CPF-Linked Local Vault · 4-Digit PIN & Biometrics',
    stageCpfKicker: 'CPF Identification',
    stageCpfTitle: 'Enter your CPF to sign in or create your vault',
    stageCpfDesc: 'Your data remains linked to your CPF and safely preserved even after app update or reinstall.',
    cpfLabel: 'Holder CPF',
    revealCpf: 'Reveal CPF',
    maskCpf: 'Mask CPF',
    clearSwitchCpf: 'Clear / Switch CPF',
    cpfHintEmpty: 'Real check-digit validation (Receita/CPF)',
    cpfDigitsCount: 'digits entered',
    cpfRememberedReady: 'Last CPF remembered · ready to sign in',
    cpfValid: 'Valid CPF',
    cpfInvalidCheck: 'Invalid check digits',
    lastVaultDevice: 'Last vault accessed on this device:',
    quickAccess: 'Quick access (PIN / Biometrics)',
    forgetCpf: 'Forget CPF',
    checkingCpf: 'Checking CPF...',
    continueBtn: 'Continue',
    backChangeCpf: 'Switch CPF',
    pinLabel: 'Numeric PIN (4 digits)',
    enterWithBio: 'Sign In with Biometrics',
    validatingBio: 'Validating biometrics...',
    enterWithPin: 'Unlock Vault with PIN',
    unlockingAccount: 'Unlocking local vault...',
    newRegKicker: 'New Account',
    step3Title: '4-Digit PIN & Biometrics',
    zeroGridTag: 'Clean First Access (Zeroed Grid)',
    regPinLabel: 'Numeric PIN (4 digits) *',
    confirmPinLabel: 'Confirm PIN (4 digits) *',
    enableBioLabel: 'Enable Fingerprint / Biometrics on this device',
    zeroStartBanner: 'Clean First Access: your grid starts completely zeroed (R$ 0.00 and 0/5 accounts), ready for your real records.',
    finishCreateBtn: 'Complete Registration & Open Vault',
    creatingVaultBtn: 'Creating Secure Vault...',
    footerSecurity: 'Cryptographically hashed PIN · Persistent recovery by CPF',
  },
  daily: {
    comparison: {
      title: 'Monthly Comparative Summary',
      vsLabel: 'vs',
      income: 'Income',
      expenses: 'Total Expenses',
      netResult: 'Net Balance',
      noPrevMonthData: 'No previous month baseline',
      prevPrefix: 'Prev.:',
    },
    tabs: {
      recurring: 'Recurring Bills',
      limits: 'Category Limits',
      installments: 'Future Installments',
      search: 'Quick Search',
    },
    recurring: {
      title: 'Recurring Bills & Due Alerts',
      subtitle: 'Track fixed monthly bills, due dates and pending items for the month',
      pendingMonthTotal: 'Pending this month',
      overdueAlertSingular: 'overdue bill requires immediate attention',
      overdueAlertPlural: 'overdue bills require immediate attention',
      dueSoonAlert: 'bill(s) due in the next few days',
      addBtn: 'New Recurring Bill',
      titleLabel: 'Bill Description',
      titlePlaceholder: 'e.g. Rent, Power, Internet, Gym',
      amountLabel: 'Amount (R$)',
      dueDayLabel: 'Due Day',
      categoryLabel: 'Category (optional)',
      noCategory: 'Unlinked',
      saveBtn: 'Save Bill',
      cancelBtn: 'Cancel',
      statusPaid: 'Paid',
      statusPending: 'Pending',
      statusOverdue: 'Overdue',
      dueDayShort: 'Due D/',
      dueToday: 'Due today',
      dueInDaysPrefix: 'Due in',
      dueInDaysSuffix: 'd',
      emptyTitle: 'No recurring bills registered yet. Add rent, utilities, internet or subscriptions.',
      deleteTitle: 'Remove recurring bill',
    },
    limits: {
      title: 'Monthly Planning & Category Limits',
      subtitle: 'Set monthly spending ceilings per category and monitor progress',
      overCeilingBadge: 'Over limit',
      nearCeilingBadge: 'Near limit',
      healthyBadge: 'Within budget',
      noLimitBadge: 'No limit set',
      setLimitBtn: 'Set limit',
      editLimitBtn: 'Edit',
      limitPlaceholder: 'Limit (R$)',
      saveBtn: 'Save',
      clearBtn: 'Clear',
      spentOf: 'of',
      remainingPrefix: 'Remaining',
      exceededPrefix: 'Exceeded by',
      emptyCategories: 'No active expense categories found.',
    },
    search: {
      title: 'Quick Entry Search',
      subtitle: 'Instantly filter entries by description, merchant, category, amount or status',
      placeholder: 'Search e.g. grocery, 885, paid, pending, rent...',
      clearBtn: 'Clear',
      resultsSuffix: 'entry(ies)',
      emptyHint: 'Type a keyword or select a quick filter to locate entries in',
      noResults: 'No entries match your search.',
      openCellHint: 'Open cell',
      statusPaid: 'Paid',
      statusPending: 'Pending',
      statusProjected: 'Projected',
    },
    installments: {
      title: 'Future Installments Tracker',
      subtitle: 'Track installment plans, paid vs remaining count and upcoming monthly commitments',
      activePlans: 'Active Plans',
      totalRemaining: 'Total Remaining',
      nextMonthCommitted: 'Next Month Committed',
      paidCountLabel: 'paid',
      remainingCountLabel: 'remaining',
      upcomingTitle: 'Upcoming Months Commitment',
      emptyTitle: 'No installment purchases recorded yet (e.g. 2/10 in New Entry).',
      paidLabel: 'Paid:',
      remainingLabel: 'Remaining:',
      perMonthShort: '/mo',
    },
  },
};

const ES_TRANSLATIONS: AppTranslations = {
  sidebar: {
    subtitle: 'Control Financiero',
    closeMenu: 'Cerrar menú',
    navAria: 'Navegación principal',
    nav: {
      matrix: 'Matriz Mensual',
      cards: 'Tarjetas',
      downloads: 'Descargas',
      settings: 'Configuración',
    },
    lockSession: 'Bloquear Sesión',
    logoutSwitchCpf: 'Salir / Cambiar CPF',
  },
  topBar: {
    tabs: {
      matrix: {
        section: 'Matriz Financiera Anual',
        subtitle: 'Saldo en cuenta, facturas, flujo consolidado de ingresos y gastos',
      },
      cards: {
        section: 'Tarjetas de Crédito y Cuotas',
        subtitle: 'Límites libres, cuotas 1x–24x, cierre y mejor día de compra',
      },
      downloads: {
        section: 'Centro de Descargas',
        subtitle: 'Importación de planilla (CSV/Excel) e informe en PDF',
      },
      settings: {
        section: 'Centro de Configuración',
        subtitle: 'Idioma, monitoreo automático, estructura de la matriz y privacidad',
      },
    },
    openMenu: 'Abrir menú',
    showValuesTitle: 'Mostrar valores financieros',
    hideValuesTitle: 'Ocultar valores financieros',
    hiddenValues: 'Valores Ocultos',
    hideValues: 'Ocultar Valores',
    toLightTheme: 'Cambiar a Modo Claro',
    toDarkTheme: 'Cambiar a Modo Oscuro',
    toggleThemeAria: 'Cambiar tema',
    newEntry: 'Nuevo Movimiento',
  },
  settings: {
    languageCardTitle: 'Idioma de la Aplicación',
    languageCardSubtitle: 'Cambia el idioma de la interfaz de inmediato. El portugués es el idioma nativo predeterminado.',
    languageActiveLabel: 'Activo',
    languageSwitchedNotice: 'Idioma actualizado a Español.',
    subTabs: {
      monitoring: 'Monitoreo Automático',
      goals: 'Metas de Ahorro',
      grid: 'Matriz y Ciclo Mensual',
      security: 'Seguridad y Privacidad',
    },
    monitoring: {
      syncFrequency: 'Frecuencia de Revisión Automática',
      every15m: 'Cada 15 minutos',
      every30m: 'Cada 30 minutos',
      every1h: 'Cada 1 hora',
      every6h: 'Cada 6 horas',
      anomalySensitivity: 'Sensibilidad del Detector de Picos (% sobre el promedio)',
      alertsInCenter: 'Alertas en la Central',
      autoRulesTitle: 'Reglas de Autocategorización Bancaria',
      autoRulesDesc: 'Las palabras clave detectadas en descripciones bancarias se asignan automáticamente a la fila correspondiente.',
      keywordPlaceholder: 'Palabra clave (ej.: uber, mercado, pix)',
      addRule: 'Agregar Regla',
      limitsTitle: 'Límites de Alerta por Categoría (Tope Mensual en R$)',
      averageLabel: 'Prom.',
      noLimitPlaceholder: 'Sin límite',
      recurringTitle: 'Suscripciones y Compromisos Recurrentes Detectados',
      anomaliesTitle: 'Anomalías y Picos Atípicos',
      noAnomalies: 'No se detectaron anomalías ni excesos de límite por el momento.',
    },
    goals: {
      createTitle: 'Definir Nueva Meta de Ahorro',
      createDesc: 'Cada meta genera automáticamente una barra de progreso en tiempo real en la Matriz Mensual y en el Reporte PDF.',
      titleLabel: 'Título de la Meta',
      titlePlaceholder: 'Ej.: Ahorrar R$ 10.000 hasta Diciembre',
      targetLabel: 'Monto Objetivo (R$)',
      deadlineLabel: 'Plazo (Mes)',
      baseLabel: 'Base de Cálculo',
      baseResult: 'Resultado Neto',
      baseSavings: 'Reserva Guardada',
      baseCombined: 'Guardado + Resultado',
      createBtn: 'Crear Meta',
      monitoredTitle: 'Metas Monitoreadas',
      noGoals: 'Aún no hay metas registradas.',
      removeGoal: 'Eliminar meta',
      realProgress: 'Progreso real',
    },
    grid: {
      closingDay: 'Día de Cierre / Corte del Mes',
      variationDisplay: 'Visualización de Variaciones',
      varBoth: 'Monto (R$) y Porcentaje (%)',
      varCurrency: 'Solo Monto (R$)',
      varPercent: 'Solo Porcentaje (%)',
      showZeroMonths: 'Mostrar Meses en Cero (Ene/Feb/Dic)',
      manageRowsTitle: 'Gestionar Filas de la Matriz (Editar Días D/XX, Reordenar, Ocultar o Crear)',
      blockIncome: 'Ingresos',
      blockFixed: 'Gastos Fijos',
      blockVariable: 'Gastos Variables',
      blockSavings: 'Reserva',
      newRowPlaceholder: 'Nombre de la nueva fila',
      dayPlaceholder: 'Día (1-31)',
      createRowBtn: 'Crear Fila',
      dayLabel: 'Día:',
      visibleLabel: 'Visible',
      hiddenLabel: 'Mostrar',
    },
    security: {
      bioTitle: 'Biometría Nativa Android y WebAuthn',
      bioActive: 'Activa en la Bóveda',
      bioInactive: 'Desactivada',
      registeredDevice: 'Dispositivo registrado:',
      noDeviceLinked: 'Ningún dispositivo vinculado',
      bioReady: 'Autenticación biométrica lista en este dispositivo.',
      bioReinstallHint: 'Este dispositivo aún no está vinculado (ej. tras reinstalar). Reactiva abajo.',
      bioEnableHint: 'Actívala para desbloquear con Biometría Nativa Android (BiometricPrompt) o Passkey WebAuthn.',
      reenableBio: 'Reactivar en este Dispositivo',
      enableBio: 'Activar Biometría',
      testBio: 'Probar Biometría',
      disableBio: 'Desactivar',
      pinTitle: 'PIN de Contingencia y Privacidad de Sesión',
      currentPin: 'PIN Actual',
      newPin: 'Nuevo PIN',
      confirmPin: 'Confirmar',
      updatePinBtn: 'Actualizar PIN Cifrado',
      autoLock: 'Bloqueo Automático',
      minutesSuffix: 'minutos',
      hideOnOpen: 'Ocultar Valores al Abrir',
      lockOnBackground: 'Bloquear al Minimizar o Cambiar de Pestaña',
      lockOnBackgroundHint: 'Exige PIN o biometría al volver tras minimizar la app, cambiar de pestaña o bloquear la pantalla.',
      rememberedCpfLabel: 'Memoria del último CPF en la identificación:',
      noSavedCpf: 'Ningún CPF guardado',
      forgetCpf: 'Olvidar CPF en este dispositivo',
      maskCpfOnLogin: 'Ocultar dígitos del CPF prellenado hasta enfocar/editar (Privacidad)',
      portabilityTitle: 'Portabilidad, Recuperación y Datos Operativos',
      portabilityDesc: 'Tus datos se guardan localmente en este dispositivo de forma segura (IndexedDB + localStorage) con respaldos automáticos cada 24h. Exporta o importa archivos .json cuando desees una copia adicional.',
      exportPdfBtn: 'Reporte Anual (PDF)',
      exportJsonBtn: 'Exportar Respaldo (.json)',
      importJsonBtn: 'Importar Respaldo (JSON)',
      simulateReinstallBtn: 'Simular Reinstalación (Limpiar Caché y Salir)',
      loadDemoBtn: 'Cargar Datos de Ejemplo (2026)',
      confirmLoadDemoBtn: 'Confirmar Carga Ejemplo 2026',
      clearAllBtn: 'Reiniciar Todos los Datos Operativos',
      confirmClearAllBtn: 'Confirmar Reinicio Total',
      cancelBtn: 'Cancelar',
      msgJsonOk: 'Respaldo JSON importado y sincronizado con tu bóveda.',
      msgJsonExported: 'Respaldo JSON generado y descargado con éxito.',
      msgJsonInvalid: 'Estructura de archivo JSON inválida.',
      msgPinDigits: 'Ingresa tu PIN actual y un nuevo PIN numérico de 4 dígitos.',
      msgPinMismatch: 'La confirmación del nuevo PIN no coincide.',
      msgPinUpdated: 'PIN actualizado con hash criptográfico en tu bóveda.',
      msgPinError: 'Error al actualizar el PIN.',
      msgBioLinked: 'Biometría vinculada a este dispositivo',
      msgBioConfigError: 'Error al configurar la biometría.',
      msgBioMissingLocal: 'Clave biométrica local no encontrada en este navegador. Pulsa Reactivar.',
      msgBioValidated: 'Biometría validada con éxito',
      msgBioTestError: 'Error al probar la biometría.',
      msgBioDisabled: 'Biometría desactivada. Acceso mantenido con PIN.',
      msgBioDisableError: 'Error al desactivar la biometría.',
      msgCpfForgotten: 'Último CPF eliminado de la memoria rápida de este dispositivo.',
      msgDemoLoaded: 'Datos de ejemplo 2026 cargados en la matriz, cuentas y metas.',
      msgClearedAll: 'Todos los datos operativos fueron reiniciados (R$ 0,00 / 0 de 5 cuentas).',
    },
  },
  matrix: {
    monthInFocus: 'Mes en Foco · Vista Principal',
    incomeIn: 'Ingresos en',
    incomeSub: 'Entradas y saldo de caja del mes',
    expensesIn: 'Gastos en',
    fixedShort: 'Fijos',
    varShort: 'Var',
    resultOf: 'Resultado de',
    surplusSub: 'Superávit disponible del mes',
    deficitSub: 'Atención: déficit en el mes',
    cardInvoices: 'Facturas de Tarjeta',
    openFinanceTitle: 'Tarjetas, Modalidades y Facturas',
    paymentDist: 'Distribución por Medio de Pago',
    credit: 'Crédito',
    debit: 'Débito',
    pix: 'Pix',
    spotMonth: 'Al Contado en el Mes',
    installmentsMonth: 'En Cuotas',
    remShort: 'Rest.',
    dedupLabel: 'transf. interna(s)/pago(s) de factura deduplicados',
    invoicesIn: 'Facturas de Tarjeta de Crédito en',
    closingShort: 'Cierre',
    dueShort: 'Venc.',
    availLimit: 'Lím. disp.',
    ofWord: 'de',
    directFeedTitle: 'Extracto Directo de Cuentas · Dónde se Gastó',
    directFeedSub: 'Seguimiento por comercio, banco conectado y modalidad (Crédito / Débito / Pix)',
    filterAll: 'Todos',
    filterIncome: 'Ingresos',
    searchFeedPlaceholder: 'Buscar comercio, categoría o banco...',
    noFeedMoves: 'No se encontraron movimientos para este filtro en',
    noDuplicateTag: 'No duplica gasto',
    goalsTitle: 'Metas de Ahorro',
    configureGoals: 'Configurar Metas en Ajustes',
    noGoalsDefined: 'No hay metas de ahorro definidas.',
    addFirstGoal: 'Agregar primera meta',
    deadlinePrefix: 'Plazo:',
    tracksSavings: 'Sigue Reserva Guardada',
    tracksResult: 'Sigue Resultado Neto',
    tracksCombined: 'Sigue Guardado + Resultado',
    currentLabel: 'Actual:',
    missingPrefix: 'Faltan',
    goalExceeded: 'superada',
    annualIncome: 'Ingreso Total Anual',
    annualExpense: 'Gasto Total Anual',
    annualNetResult: 'Resultado Neto Anual',
    annualSaved: 'Total Guardado',
    autoDetectedPrefix: 'El monitoreo automático detectó',
    autoDetectedSuffix: 'evento(s) de atención',
    highlightPrefix: 'Destacado:',
    inspectCell: 'Inspeccionar Celda',
    filterCategoryPlaceholder: 'Filtrar categoría...',
    hideZeroMonths: 'Ocultar Meses en Cero',
    showAll12Months: 'Mostrar los 12 Meses',
    downloadPdf: 'Descargar Reporte Anual (PDF)',
    addRow: 'Agregar Fila',
    blockLabel: 'Bloque',
    rowNameLabel: 'Nombre de Categoría / Fuente',
    rowNamePlaceholder: 'Ej.: FREELANCE o GIMNASIO',
    refDayOpt: 'Día Ref. (opcional)',
    createRow: 'Crear Fila',
    cancel: 'Cancelar',
    colCategoryRef: 'Categoría / Referencia',
    colConsolidated: 'Consolidado',
    block1Title: 'Bloque 1 · Ingresos',
    block1Sub: 'Fuentes de ingreso, salarios, extras y caja disponible',
    totalIncome: 'TOTAL (Ingresos)',
    annualGainSub: 'INGRESO TOTAL ANUAL',
    block2Title: 'Bloque 2 · Gastos Fijos',
    block2Sub: 'Compromisos mensuales recurrentes y suscripciones',
    totalFixed: 'TOTAL FIJOS',
    block3Title: 'Bloque 3 · Gastos Variables',
    block3Sub: 'Consumo, facturas de tarjeta, impuestos anuales y ocio',
    totalVariable: 'TOTAL VARIABLES',
    totalExpenseRow: 'TOTAL DE GASTO (Fijos + Variables)',
    annualSpendSub: 'GASTO TOTAL ANUAL',
    resultRow: 'RESULTADO (Ingresos − Gastos)',
    neutral: 'Neutro',
    surplus: 'Superávit',
    attention: 'Atención',
    deficit: 'Déficit',
    positiveBalance: 'Saldo Positivo',
    negativeBalance: 'Saldo Negativo',
    reserveContribution: 'Aporte Reserva',
    totalValueSub: 'VALOR TOTAL',
    footerHint: 'Haz clic en cualquier celda o columna de mes para detallar movimientos, facturas o cambiar el mes en foco.',
    activeCategories: 'categorías activas',
    entriesShort: 'mov.',
    moveUp: 'Subir',
    moveDown: 'Bajar',
    hideRow: 'Ocultar fila',
  },
  cards: {
    title: 'Tarjetas de Crédito y Cuotas',
    subtitle: 'Gestiona tus tarjetas, facturas mensuales, límites disponibles y mejor día de compra.',
    newCardBtn: 'Nueva Tarjeta',
    newPurchaseBtn: 'Nueva Compra',
  },
  modals: {
    newEntryTitle: 'Nuevo Movimiento',
    categoryRowLabel: 'Categoría / Fila de la Matriz',
    groupIncome: 'Ingresos',
    groupFixed: 'Gastos Fijos',
    groupVariable: 'Gastos Variables',
    groupSavings: 'Patrimonio / Guardado',
    monthLabel: 'Mes',
    dayLabel: 'Día',
    amountLabel: 'Monto (R$)',
    methodLabel: 'Modalidad',
    accountLabel: 'Cuenta Bancaria / Tarjeta',
    manualAccount: 'Manual / Efectivo',
    statusLabel: 'Estado',
    statusPaid: 'Pagado / Recibido',
    statusPending: 'Pendiente',
    statusProjected: 'Proyectado',
    natureLabel: 'Naturaleza',
    natureReal: 'Real',
    natureInternal: 'Transf. Interna',
    natureInvoice: 'Pago Factura',
    installmentLabel: 'Cuota',
    ofTotalLabel: 'De (Total)',
    merchantLabel: 'Comercio / Dónde se gastó',
    merchantPlaceholder: 'Ej.: Supermercado, Gasolinera, Restaurante...',
    cancel: 'Cancelar',
    saveEntry: 'Guardar Movimiento',
    cellTotal: 'Total de la Celda',
    monthlyAvg: 'Promedio Mensual',
    overLimitTitle: 'Límite de categoría superado',
    overLimitDesc: 'Límite configurado en',
    directEditLabel: 'Edición Directa del Total Consolidado (R$)',
    applyTotal: 'Aplicar Total',
    cellEntriesTitle: 'Movimientos que componen esta celda',
    noCellEntries: 'No hay movimientos registrados en este mes. Usa el formulario abajo para agregar.',
    addSingleEntryTitle: 'Agregar Nuevo Movimiento Puntual',
    addEntryToCellBtn: 'Agregar Movimiento a la Celda',
    notSummedTag: 'No sumado al gasto',
    dayShort: 'Día',
    lockTitle: 'Sesión Protegida',
    pinInputLabel: 'PIN de Acceso (4 dígitos)',
    unlockBtn: 'Desbloquear Panel',
    validating: 'Validando...',
    unlockWithBio: 'Desbloquear con',
    waitingBio: 'Esperando biometría...',
    endSessionSwitchCpf: 'Cerrar Sesión / Cambiar CPF',
    bioNativeFooter: 'Biometría Nativa Android · Bóveda por CPF',
    bioServerFooter: 'Validación criptográfica local · Bóveda en el dispositivo',
    offlineBanner: 'Bóveda local protegida en este dispositivo (IndexedDB)',
  },
  auth: {
    brandSubtitle: 'Bóveda Local Vinculada al CPF · PIN de 4 Dígitos y Biometría',
    stageCpfKicker: 'Identificación por CPF',
    stageCpfTitle: 'Ingresa tu CPF para acceder o crear tu bóveda',
    stageCpfDesc: 'Tus datos quedan vinculados al CPF y preservados con seguridad incluso tras actualizar o reinstalar.',
    cpfLabel: 'CPF del Titular',
    revealCpf: 'Mostrar CPF',
    maskCpf: 'Ocultar CPF',
    clearSwitchCpf: 'Limpiar / Cambiar CPF',
    cpfHintEmpty: 'Validación real de dígitos verificadores (Receita/CPF)',
    cpfDigitsCount: 'dígitos ingresados',
    cpfRememberedReady: 'Último CPF recordado · listo para autenticar',
    cpfValid: 'CPF válido',
    cpfInvalidCheck: 'Dígitos verificadores inválidos',
    lastVaultDevice: 'Última bóveda accedida en este dispositivo:',
    quickAccess: 'Acceso rápido (PIN / Biometría)',
    forgetCpf: 'Olvidar CPF',
    checkingCpf: 'Verificando CPF...',
    continueBtn: 'Continuar',
    backChangeCpf: 'Cambiar CPF',
    pinLabel: 'Contraseña numérica (PIN de 4 dígitos)',
    enterWithBio: 'Entrar con Biometría',
    validatingBio: 'Validando biometría...',
    enterWithPin: 'Desbloquear Bóveda con PIN',
    unlockingAccount: 'Desbloqueando bóveda local...',
    newRegKicker: 'Nuevo Registro',
    step3Title: 'PIN de 4 Dígitos y Huella',
    zeroGridTag: 'Primer Acceso Real (Matriz en Cero)',
    regPinLabel: 'Contraseña numérica (PIN de 4 dígitos) *',
    confirmPinLabel: 'Confirmar PIN (4 dígitos) *',
    enableBioLabel: 'Activar Huella / Biometría en este dispositivo',
    zeroStartBanner: 'Primer Acceso Real: tu matriz iniciará totalmente en cero (R$ 0,00 y 0/5 cuentas), lista para tus registros reales.',
    finishCreateBtn: 'Completar Registro y Acceder',
    creatingVaultBtn: 'Creando Bóveda Segura...',
    footerSecurity: 'PIN protegido con hash criptográfico · Recuperación persistente por CPF',
  },
  daily: {
    comparison: {
      title: 'Resumen Mensual Comparativo',
      vsLabel: 'vs',
      income: 'Ingresos',
      expenses: 'Gastos Totales',
      netResult: 'Saldo Neto',
      noPrevMonthData: 'Sin base del mes anterior',
      prevPrefix: 'Ant.:',
    },
    tabs: {
      recurring: 'Cuentas Recurrentes',
      limits: 'Límites por Categoría',
      installments: 'Cuotas Futuras',
      search: 'Búsqueda Rápida',
    },
    recurring: {
      title: 'Cuentas Recurrentes y Vencimientos',
      subtitle: 'Controla cuentas fijas mensuales, fechas de vencimiento y pendientes del mes',
      pendingMonthTotal: 'Pendiente en el mes',
      overdueAlertSingular: 'cuenta atrasada requiere atención inmediata',
      overdueAlertPlural: 'cuentas atrasadas requieren atención inmediata',
      dueSoonAlert: 'cuenta(s) por vencer en los próximos días',
      addBtn: 'Nueva Cuenta Fija',
      titleLabel: 'Descripción de la Cuenta',
      titlePlaceholder: 'Ej.: Alquiler, Luz, Internet, Gimnasio',
      amountLabel: 'Monto (R$)',
      dueDayLabel: 'Día Venc.',
      categoryLabel: 'Categoría (opcional)',
      noCategory: 'Sin vínculo en matriz',
      saveBtn: 'Guardar Cuenta',
      cancelBtn: 'Cancelar',
      statusPaid: 'Pagado',
      statusPending: 'Pendiente',
      statusOverdue: 'Atrasado',
      dueDayShort: 'Venc. D/',
      dueToday: 'Vence hoy',
      dueInDaysPrefix: 'Vence en',
      dueInDaysSuffix: 'd',
      emptyTitle: 'Aún no hay cuentas recurrentes registradas. Agrega alquiler, servicios o suscripciones.',
      deleteTitle: 'Eliminar cuenta recurrente',
    },
    limits: {
      title: 'Planificación y Límites por Categoría',
      subtitle: 'Define topes mensuales de gasto y monitorea el avance en tiempo real',
      overCeilingBadge: 'Sobre el límite',
      nearCeilingBadge: 'Cerca del límite',
      healthyBadge: 'Dentro del tope',
      noLimitBadge: 'Sin límite definido',
      setLimitBtn: 'Definir límite',
      editLimitBtn: 'Editar',
      limitPlaceholder: 'Límite (R$)',
      saveBtn: 'Guardar',
      clearBtn: 'Quitar',
      spentOf: 'de',
      remainingPrefix: 'Restan',
      exceededPrefix: 'Excedido en',
      emptyCategories: 'No se encontraron categorías de gasto activas.',
    },
    search: {
      title: 'Búsqueda Rápida de Movimientos',
      subtitle: 'Filtra al instante por descripción, comercio, categoría, monto o estado',
      placeholder: 'Buscar ej.: mercado, 885, pagado, pendiente, alquiler...',
      clearBtn: 'Limpiar',
      resultsSuffix: 'movimiento(s)',
      emptyHint: 'Escribe un término o elige un filtro rápido para ubicar movimientos en',
      noResults: 'No se encontraron movimientos para esta búsqueda.',
      openCellHint: 'Abrir celda',
      statusPaid: 'Pagado',
      statusPending: 'Pendiente',
      statusProjected: 'Proyectado',
    },
    installments: {
      title: 'Control de Cuotas Futuras',
      subtitle: 'Monitorea compras en cuotas, cuotas pagadas, restantes y compromiso futuro',
      activePlans: 'Planes Activos',
      totalRemaining: 'Saldo Total por Pagar',
      nextMonthCommitted: 'Comprometido Próx. Mes',
      paidCountLabel: 'pagadas',
      remainingCountLabel: 'restantes',
      upcomingTitle: 'Proyección de Próximos Meses',
      emptyTitle: 'Aún no hay compras en cuotas registradas (ej.: 2/10 en Nuevo Movimiento).',
      paidLabel: 'Pagadas:',
      remainingLabel: 'Restantes:',
      perMonthShort: '/mes',
    },
  },
};

const TRANSLATIONS: Record<AppLanguage, AppTranslations> = {
  pt: PT_TRANSLATIONS,
  en: EN_TRANSLATIONS,
  es: ES_TRANSLATIONS,
};

export function getTranslations(lang?: AppLanguage): AppTranslations {
  return TRANSLATIONS[normalizeLanguage(lang)];
}
