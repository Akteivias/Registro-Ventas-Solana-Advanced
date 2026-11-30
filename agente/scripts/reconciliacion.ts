/**
 * agente/scripts/reconciliacion.ts
 *
 * Funciones puras de clasificación de estado y reconciliación para el
 * aprovisionador y verificador del fixture de Devnet.
 * Extraídas para permitir pruebas unitarias 100% deterministas y offline.
 */

export type FixtureStatus =
  | 'NUEVO'
  | 'COMPLETO'
  | 'REANUDABLE'
  | 'CONFLICTO';

export type ReconcileCheckInput = {
  accountExists: boolean;
  recordedSig?: string;
  isConfirmedOrFinalized?: boolean;
};

export type ReconcileCheckResult =
  | { action: 'USE_RECORDED'; sig: string }
  | { action: 'PROCEED_TO_SEND' }
  | { action: 'RECONCILIATION_ERROR'; reason: string };

/**
 * Evalúa si una operación transaccional puede continuar, reutilizar una firma previa,
 * o si representa un conflicto irrecuperable.
 */
export function reconciliarOperacion(input: ReconcileCheckInput, stepLabel: string): ReconcileCheckResult {
  const { accountExists, recordedSig, isConfirmedOrFinalized } = input;

  if (accountExists) {
    if (recordedSig) {
      return { action: 'USE_RECORDED', sig: recordedSig };
    }
    return {
      action: 'RECONCILIATION_ERROR',
      reason: `La cuenta destino para "${stepLabel}" ya existe on-chain pero no existe una firma registrada previamente en el estado local. Abortando para evitar colisión o corrupción de datos.`,
    };
  }

  // La cuenta no existe aún on-chain
  if (recordedSig) {
    if (isConfirmedOrFinalized) {
      return { action: 'USE_RECORDED', sig: recordedSig };
    }
    return {
      action: 'RECONCILIATION_ERROR',
      reason: `Existe una firma previa registrada (${recordedSig}) para "${stepLabel}", pero la cuenta no existe on-chain y la transacción no figura como confirmada/finalizada.`,
    };
  }

  // Ni existe la cuenta ni hay firma registrada -> proceder al envío
  return { action: 'PROCEED_TO_SEND' };
}

export type FixtureClassificationInput = {
  registroExistsOnChain: boolean;
  hasLocalState: boolean;
  isCompletedInState: boolean;
};

/**
 * Clasifica el estado general del fixture para decidir si crear, reanudar o abortar.
 */
export function clasificarEstadoFixture(input: FixtureClassificationInput): FixtureStatus {
  const { registroExistsOnChain, hasLocalState, isCompletedInState } = input;

  if (!registroExistsOnChain && !hasLocalState) {
    return 'NUEVO';
  }

  if (registroExistsOnChain && hasLocalState && isCompletedInState) {
    return 'COMPLETO';
  }

  if (hasLocalState && !isCompletedInState) {
    return 'REANUDABLE';
  }

  // registroExistsOnChain && !hasLocalState -> colisión con negocio preexistente desconocido
  return 'CONFLICTO';
}
