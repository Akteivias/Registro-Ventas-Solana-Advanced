import '../../src/polyfills';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
} from '@solana/web3.js';
import { address, createNoopSigner, createSolanaRpc } from '@solana/kit';
import {
  REGISTRO_PROGRAM_ADDRESS,
  fetchMaybeRegistro,
  fetchAllCliente,
  fetchAllVenta,
  getCrearClienteInstruction,
  getCrearRegistroInstruction,
  getRegistrarVentaInstruction,
} from '../../clients/js/src/generated';
import { pdaCliente, pdaRegistro, pdaVenta } from '../../src/solana/pdas';
import { aWeb3, confirmarEnvio } from '../../src/solana/tx';
import { clasificarEstadoFixture, reconciliarOperacion } from './reconciliacion';

const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const DEFAULT_KEYPAIR_PATH = '~/.config/solana/registro-devnet-tester-keypair.json';
const DEFAULT_RPC_URL = 'https://api.devnet.solana.com';
const FIXTURE_NEGOCIO = process.env.FIXTURE_NEGOCIO?.trim() || 'T1-Agente-20261130-a7k9';
const MAX_AUTHORIZED_SPEND_SOL = 0.05;
const MAX_AUTHORIZED_SPEND_LAMPORTS = Math.round(MAX_AUTHORIZED_SPEND_SOL * LAMPORTS_PER_SOL);

function expandHome(inputPath: string): string {
  if (inputPath === '~') return homedir();
  if (inputPath.startsWith('~/') || inputPath.startsWith(`~${sep}`)) {
    return join(homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function resolveWithExistingAncestor(targetPath: string): string {
  const abs = resolve(targetPath);
  const trailing: string[] = [];
  let cursor = abs;
  while (!existsSync(cursor)) {
    const parent = dirname(cursor);
    if (parent === cursor) break;
    trailing.unshift(cursor.slice(parent.length === 1 ? 1 : parent.length + 1));
    cursor = parent;
  }
  const realBase = existsSync(cursor) ? resolve(cursor) : cursor;
  return trailing.length > 0 ? join(realBase, ...trailing) : realBase;
}

function assertExternalPath(rawPath: string, repoRoot: string): string {
  const expanded = expandHome(rawPath.trim());
  const realRepoRoot = resolve(repoRoot);
  const realTarget = resolveWithExistingAncestor(expanded);
  const rel = relative(realRepoRoot, realTarget);
  if (rel === '' || isAbsolute(rel) || (!rel.startsWith(`..${sep}`) && rel !== '..')) {
    throw new Error(`Keypair path must reside strictly outside the repository: ${rawPath}`);
  }
  return realTarget;
}

function loadExternalKeypair(rawPath: string, repoRoot: string): { keypair: Keypair; resolvedPath: string } {
  const resolvedPath = assertExternalPath(rawPath, repoRoot);
  if (!existsSync(resolvedPath)) {
    throw new Error(`Keypair not found at external path: ${resolvedPath}`);
  }
  const raw = JSON.parse(readFileSync(resolvedPath, 'utf8'));
  if (!Array.isArray(raw) || raw.length !== 64) {
    throw new Error(`Invalid keypair format at ${resolvedPath}`);
  }
  return {
    keypair: Keypair.fromSecretKey(Uint8Array.from(raw)),
    resolvedPath,
  };
}

export type FixtureRunState = {
  biz: string;
  authority: string;
  startedAt: string;
  completedAt?: string;
  signatures: {
    registro?: string;
    clientes: Record<string, { id: number; nombre: string; sig: string; pda: string }>;
    ventas: Record<string, { idCliente: number; sku: string; monto: number; sig: string; pda: string }>;
  };
};

export const TOPOLOGY = {
  clientes: [
    { id: 1, nombre: 'Ana' },
    { id: 2, nombre: 'Bruno' },
    { id: 3, nombre: 'Carla' },
    { id: 4, nombre: 'Diego' },
    { id: 5, nombre: 'Elena' },
  ],
  ventas: [
    { idCliente: 1, sku: 'CF001', descripcion: 'Cafe Espresso', monto: 50 },
    { idCliente: 1, sku: 'CF002', descripcion: 'Cafe Americano Doble', monto: 80 },
    { idCliente: 1, sku: 'CF003', descripcion: 'Latte Especial Vainilla', monto: 120 },
    { idCliente: 2, sku: 'CF004', descripcion: 'Capuchino Canela', monto: 60 },
    { idCliente: 2, sku: 'CF005', descripcion: 'Mocha Chocolate Oscuro', monto: 90 },
    { idCliente: 3, sku: 'CF006', descripcion: 'Te Matcha Latte', monto: 140 },
  ],
};

async function checkAccountExists(connection: Connection, pubkey: PublicKey): Promise<boolean> {
  const info = await connection.getAccountInfo(pubkey, 'confirmed');
  return info !== null;
}

async function verifyOrSendTx(
  connection: Connection,
  signerKeypair: Keypair,
  txInstruction: any,
  stepLabel: string,
  targetPda: PublicKey,
  existingSig?: string,
): Promise<string> {
  const accountExists = await checkAccountExists(connection, targetPda);
  let isConfirmedOrFinalized = false;

  if (existingSig) {
    const statuses = await connection.getSignatureStatuses([existingSig], { searchTransactionHistory: true });
    const st = statuses.value[0];
    isConfirmedOrFinalized = Boolean(
      st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized') && st.err === null,
    );
  }

  const reconciliation = reconciliarOperacion({ accountExists, recordedSig: existingSig, isConfirmedOrFinalized }, stepLabel);

  if (reconciliation.action === 'RECONCILIATION_ERROR') {
    throw new Error(`[RECONCILIACIÓN FALLIDA] ${reconciliation.reason}`);
  }

  if (reconciliation.action === 'USE_RECORDED') {
    console.log(`[RECONCILIADO] ${stepLabel} ya confirmada previamente (${reconciliation.sig}).`);
    return reconciliation.sig;
  }

  // reconciliation.action === 'PROCEED_TO_SEND'
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({
    feePayer: signerKeypair.publicKey,
    blockhash,
    lastValidBlockHeight,
  });
  tx.add(aWeb3(txInstruction));
  tx.sign(signerKeypair);

  console.log(`[ENVIANDO] ${stepLabel}...`);
  const rawTx = tx.serialize();
  const sig = await connection.sendRawTransaction(rawTx, {
    preflightCommitment: 'confirmed',
    skipPreflight: false,
  });

  console.log(`[CONFIRMANDO] ${stepLabel} (tx: ${sig})...`);
  await confirmarEnvio(connection, { signature: sig, blockhash, lastValidBlockHeight });
  console.log(`[CONFIRMADA] ${stepLabel} -> https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  return sig;
}

/**
 * Modo de solo lectura: verifica la topología completa on-chain sin llaves privadas ni firmas.
 */
async function ejecutarVerificacionSoloLectura(
  rpcUrl: string,
  nombreNegocio: string,
  authorityPubkeyStr: string,
) {
  console.log('=== VERIFICACIÓN DE SOLO LECTURA EN DEVNET (--verify-only) ===');
  console.log(`Negocio objetivo: "${nombreNegocio}"`);
  console.log(`Autoridad esperada: ${authorityPubkeyStr}`);
  console.log(`RPC Endpoint: ${rpcUrl}`);

  const authorityPubkey = new PublicKey(authorityPubkeyStr);
  const connection = new Connection(rpcUrl, 'confirmed');

  // 1. Validar Génesis de Red
  const genesisHash = await connection.getGenesisHash();
  console.log(`Genesis Hash: ${genesisHash}`);
  if (genesisHash !== DEVNET_GENESIS) {
    throw new Error(`Cluster inválido: esperado Devnet ${DEVNET_GENESIS}, obtenido ${genesisHash}`);
  }

  // 2. Validar Programa ejecutable
  const programAccount = await connection.getAccountInfo(new PublicKey(REGISTRO_PROGRAM_ADDRESS), 'confirmed');
  if (!programAccount || !programAccount.executable) {
    throw new Error(`El programa ${REGISTRO_PROGRAM_ADDRESS} no existe o no es ejecutable en Devnet.`);
  }
  console.log(`Programa verificado: ${REGISTRO_PROGRAM_ADDRESS} (ejecutable: true)`);

  // 3. Validar Registro PDA
  const rpc = createSolanaRpc(rpcUrl);
  const regAddress = pdaRegistro(nombreNegocio, address(authorityPubkey.toBase58()));
  console.log(`PDA Registro: ${regAddress}`);

  const maybeRegistro = await fetchMaybeRegistro(rpc, regAddress);
  if (!maybeRegistro.exists) {
    throw new Error(`El registro "${nombreNegocio}" para la autoridad ${authorityPubkeyStr} no existe on-chain.`);
  }

  const registroData = maybeRegistro.data;
  assert.equal(
    registroData.owner,
    address(authorityPubkey.toBase58()),
    `El owner del registro on-chain (${registroData.owner}) no coincide con la autoridad esperada (${authorityPubkeyStr}).`,
  );
  assert.equal(
    registroData.nombreNegocio,
    nombreNegocio,
    `El nombre de negocio on-chain (${registroData.nombreNegocio}) no coincide con el esperado (${nombreNegocio}).`,
  );

  console.log(`✓ Registro verificado. Owner: ${registroData.owner}, Clientes en vector: ${registroData.clientes.length}, Último ID: ${registroData.idCounter}`);

  // 4. Validar Clientes y Ventas
  const cuentasCliente = await fetchAllCliente(rpc, registroData.clientes);
  assert.equal(cuentasCliente.length, TOPOLOGY.clientes.length, `Se esperaban ${TOPOLOGY.clientes.length} clientes, encontrados ${cuentasCliente.length}`);

  let totalVentasActivas = 0;
  let montoTotal = 0;
  const resumenClientes: Array<{ id: number; nombre: string; compras: number; monto: number }> = [];

  for (const expectedCli of TOPOLOGY.clientes) {
    const foundCli = cuentasCliente.find((c) => c.data.idCliente === expectedCli.id);
    if (!foundCli) {
      throw new Error(`No se encontró el Cliente #${expectedCli.id} (${expectedCli.nombre}) en el vector de clientes.`);
    }
    assert.equal(foundCli.data.nombre, expectedCli.nombre, `Nombre de cliente mismatch: esperado ${expectedCli.nombre}, obtenido ${foundCli.data.nombre}`);

    const expectedVentas = TOPOLOGY.ventas.filter((v) => v.idCliente === expectedCli.id);
    assert.equal(
      foundCli.data.compras,
      expectedVentas.length,
      `Compras para cliente #${expectedCli.id} mismatch: esperadas ${expectedVentas.length}, obtenidas ${foundCli.data.compras}`,
    );

    const ventas = await fetchAllVenta(rpc, foundCli.data.historial);
    assert.equal(ventas.length, expectedVentas.length, `Historial de ventas mismatch para cliente #${expectedCli.id}`);

    let montoCliente = 0;
    for (const expectedV of expectedVentas) {
      const foundV = ventas.find((v) => v.data.sku === expectedV.sku);
      if (!foundV) {
        throw new Error(`Venta SKU "${expectedV.sku}" no encontrada en el historial del cliente #${expectedCli.id}`);
      }
      assert.equal(foundV.data.descripcion, expectedV.descripcion, `Descripción mismatch en SKU ${expectedV.sku}`);
      assert.equal(foundV.data.monto, expectedV.monto, `Monto mismatch en SKU ${expectedV.sku}`);
      montoCliente += foundV.data.monto;
    }

    totalVentasActivas += foundCli.data.compras;
    montoTotal += montoCliente;
    resumenClientes.push({
      id: expectedCli.id,
      nombre: expectedCli.nombre,
      compras: foundCli.data.compras,
      monto: montoCliente,
    });
  }

  assert.equal(totalVentasActivas, 6, `Total de ventas activas esperado: 6, obtenido: ${totalVentasActivas}`);
  assert.equal(montoTotal, 540, `Monto total acumulado esperado: 540, obtenido: ${montoTotal}`);

  console.log('\n--- Resumen de Topología Verificada on-chain ---');
  for (const c of resumenClientes) {
    console.log(`- Cliente #${c.id} (${c.nombre}): ${c.compras} compras activas, ${c.monto} unidades`);
  }
  console.log(`Total Clientes: ${cuentasCliente.length}`);
  console.log(`Total Ventas Activas: ${totalVentasActivas}`);
  console.log(`Monto Total Acumulado: ${montoTotal} unidades`);
  console.log(`Mejor Cliente: Ana (ID 1, con 3 compras)`);
  console.log('\n✓ VERIFICACIÓN DE SOLO LECTURA EXITOSA: El fixture cumple al 100% con la especificación on-chain.');
}

async function main() {
  const args = process.argv.slice(2);
  const verifyOnly = args.includes('--verify-only') || process.env.VERIFY_ONLY === 'true';
  const rpcUrl = process.env.RPC_URL?.trim() || DEFAULT_RPC_URL;

  if (verifyOnly) {
    const authorityPubkey = process.env.DEVNET_AUTHORITY_PUBKEY?.trim() || process.env.OWNER?.trim();
    if (!authorityPubkey) {
      throw new Error(
        'El modo --verify-only requiere la variable de entorno DEVNET_AUTHORITY_PUBKEY (o OWNER). No utiliza claves privadas.',
      );
    }
    await ejecutarVerificacionSoloLectura(rpcUrl, FIXTURE_NEGOCIO, authorityPubkey);
    return;
  }

  // --- Modo de Aprovisionamiento Normal (Requiere keypair externo) ---
  const repoRoot = resolve(import.meta.dirname, '../..');
  const keypairArg = process.env.DEVNET_AUTHORITY_KEYPAIR?.trim() || DEFAULT_KEYPAIR_PATH;

  console.log('=== APROVISIONADOR DE FIXTURE DEDICADO TALLER 1 ===');
  console.log(`Negocio objetivo: "${FIXTURE_NEGOCIO}"`);
  console.log(`RPC Endpoint: ${rpcUrl}`);

  // 1. Validar ruta externa de keypair y cargar en memoria
  const { keypair, resolvedPath } = loadExternalKeypair(keypairArg, repoRoot);
  const authorityPubkey = keypair.publicKey;
  console.log(`Autoridad pública: ${authorityPubkey.toBase58()}`);
  console.log(`Ruta externa de keypair verificada: ${resolvedPath}`);

  const connection = new Connection(rpcUrl, 'confirmed');

  // 2. Preflight de Red: Génesis de Devnet
  const genesisHash = await connection.getGenesisHash();
  console.log(`Genesis Hash: ${genesisHash}`);
  if (genesisHash !== DEVNET_GENESIS) {
    throw new Error(`Cluster inválido: esperado Devnet ${DEVNET_GENESIS}, obtenido ${genesisHash}`);
  }

  // 3. Preflight de Programa On-Chain
  const programAccount = await connection.getAccountInfo(new PublicKey(REGISTRO_PROGRAM_ADDRESS), 'confirmed');
  if (!programAccount || !programAccount.executable) {
    throw new Error(`El programa ${REGISTRO_PROGRAM_ADDRESS} no existe o no es ejecutable en Devnet.`);
  }
  console.log(`Programa verificado: ${REGISTRO_PROGRAM_ADDRESS} (ejecutable: true)`);

  // 4. Preflight de Renta en Vivo y Costos
  const [rentRegistro, rentCliente, rentVenta] = await Promise.all([
    connection.getMinimumBalanceForRentExemption(400),
    connection.getMinimumBalanceForRentExemption(370),
    connection.getMinimumBalanceForRentExemption(75),
  ]);

  const totalRentLamports = rentRegistro + 5 * rentCliente + 6 * rentVenta;
  const estimatedTxFees = 12 * 5000;
  const safetyBuffer = 2_000_000;
  const totalSpendLamports = totalRentLamports + estimatedTxFees + safetyBuffer;

  console.log('\n--- Estimación de Costos en Vivo ---');
  console.log(`- Rent Registro (400B): ${rentRegistro} lamports`);
  console.log(`- Rent 5x Clientes (370B): ${5 * rentCliente} lamports`);
  console.log(`- Rent 6x Ventas (75B): ${6 * rentVenta} lamports`);
  console.log(`- Total Rent Exento: ${totalRentLamports} lamports (${(totalRentLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL)`);
  console.log(`- Comisiones estimadas (12 tx): ${estimatedTxFees} lamports`);
  console.log(`- Gasto total requerido c/buffer: ${totalSpendLamports} lamports (${(totalSpendLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL)`);
  console.log(`- Límite máximo autorizado: ${MAX_AUTHORIZED_SPEND_LAMPORTS} lamports (${MAX_AUTHORIZED_SPEND_SOL} SOL)`);

  if (totalSpendLamports > MAX_AUTHORIZED_SPEND_LAMPORTS) {
    throw new Error(`El gasto requerido (${totalSpendLamports}) supera el máximo autorizado (${MAX_AUTHORIZED_SPEND_LAMPORTS}).`);
  }

  // 5. Preflight de Saldo del Firmante
  const initialBalance = await connection.getBalance(authorityPubkey, 'confirmed');
  console.log(`Saldo actual del firmante: ${initialBalance} lamports (${(initialBalance / LAMPORTS_PER_SOL).toFixed(6)} SOL)`);
  if (initialBalance < totalSpendLamports) {
    throw new Error(`Saldo insuficiente: se requieren ${totalSpendLamports} lamports, saldo disponible: ${initialBalance}`);
  }

  // 6. Preparar área de persistencia local aprobada (.aula/local-runs/)
  const runDir = join(repoRoot, '.aula', 'local-runs');
  if (!existsSync(runDir)) {
    mkdirSync(runDir, { recursive: true });
  }
  const stateFile = join(runDir, `fixture-${FIXTURE_NEGOCIO}.json`);

  let runState: FixtureRunState = {
    biz: FIXTURE_NEGOCIO,
    authority: authorityPubkey.toBase58(),
    startedAt: new Date().toISOString(),
    signatures: {
      clientes: {},
      ventas: {},
    },
  };

  const regAddress = pdaRegistro(FIXTURE_NEGOCIO, address(authorityPubkey.toBase58()));
  const regPubkey = new PublicKey(regAddress);
  const regExists = await checkAccountExists(connection, regPubkey);
  const hasLocalState = existsSync(stateFile);

  if (hasLocalState) {
    console.log(`Cargando estado previo desde: ${stateFile}`);
    const loaded = JSON.parse(readFileSync(stateFile, 'utf8')) as FixtureRunState;
    if (loaded.biz === FIXTURE_NEGOCIO && loaded.authority === authorityPubkey.toBase58()) {
      runState = loaded;
    } else {
      throw new Error(`El archivo de estado pertenece a otro negocio o autoridad (${loaded.biz} vs ${FIXTURE_NEGOCIO}).`);
    }
  }

  const fixtureStatus = clasificarEstadoFixture({
    registroExistsOnChain: regExists,
    hasLocalState,
    isCompletedInState: Boolean(runState.completedAt),
  });

  console.log(`\nEstado clasificado del fixture: ${fixtureStatus}`);
  console.log(`PDA de Registro calculada: ${regAddress}`);

  if (fixtureStatus === 'CONFLICTO') {
    throw new Error(
      `El registro "${FIXTURE_NEGOCIO}" ya existe on-chain en ${regAddress} pero no hay archivo de estado local coincidente. Abortando para evitar colisión de claves o datos.`,
    );
  }

  if (fixtureStatus === 'COMPLETO') {
    console.log('El fixture ya ha sido completamente aprovisionado según el estado local y la cuenta on-chain.');
    console.log('Para verificar la consistencia on-chain en modo seguro, ejecuta con --verify-only.');
    return;
  }

  // FASE 1: Crear Registro
  if (!runState.signatures.registro) {
    console.log('\n--- FASE 1: Crear Registro ---');
    const authoritySigner = createNoopSigner(address(authorityPubkey.toBase58()));
    const ixRegistro = getCrearRegistroInstruction({
      owner: authoritySigner,
      registro: address(regAddress),
      nombreNegocio: FIXTURE_NEGOCIO,
    });
    const sig = await verifyOrSendTx(
      connection,
      keypair,
      ixRegistro,
      `Crear Registro "${FIXTURE_NEGOCIO}"`,
      regPubkey,
      runState.signatures.registro,
    );
    runState.signatures.registro = sig;
    writeFileSync(stateFile, JSON.stringify(runState, null, 2), 'utf8');
  } else {
    console.log(`\n--- FASE 1: Registro ya aprovisionado (${runState.signatures.registro}) ---`);
  }

  // FASE 2: Crear Clientes Secuenciales (Ana=1, Bruno=2, Carla=3, Diego=4, Elena=5)
  console.log('\n--- FASE 2: Crear 5 Clientes Secuenciales ---');
  for (const c of TOPOLOGY.clientes) {
    const cliAddress = await pdaCliente(regAddress, c.id);
    const cliPubkey = new PublicKey(cliAddress);
    const existingEntry = runState.signatures.clientes[String(c.id)];

    if (!existingEntry?.sig) {
      const authoritySigner = createNoopSigner(address(authorityPubkey.toBase58()));
      const ixCliente = getCrearClienteInstruction({
        owner: authoritySigner,
        registro: address(regAddress),
        cliente: address(cliAddress),
        nombre: c.nombre,
      });
      const sig = await verifyOrSendTx(
        connection,
        keypair,
        ixCliente,
        `Crear Cliente #${c.id} (${c.nombre})`,
        cliPubkey,
        existingEntry?.sig,
      );
      runState.signatures.clientes[String(c.id)] = {
        id: c.id,
        nombre: c.nombre,
        sig,
        pda: cliAddress,
      };
      writeFileSync(stateFile, JSON.stringify(runState, null, 2), 'utf8');
    } else {
      console.log(`[PREVIO] Cliente #${c.id} (${c.nombre}) ya registrado con sig: ${existingEntry.sig}`);
    }
  }

  // FASE 3: Registrar Ventas (6 ventas)
  console.log('\n--- FASE 3: Registrar 6 Ventas ---');
  for (const v of TOPOLOGY.ventas) {
    const cliAddress = await pdaCliente(regAddress, v.idCliente);
    const ventaAddress = await pdaVenta(cliAddress, v.sku);
    const ventaPubkey = new PublicKey(ventaAddress);
    const ventaKey = `${v.idCliente}_${v.sku}`;
    const existingEntry = runState.signatures.ventas[ventaKey];

    if (!existingEntry?.sig) {
      const authoritySigner = createNoopSigner(address(authorityPubkey.toBase58()));
      const ixVenta = getRegistrarVentaInstruction({
        owner: authoritySigner,
        registro: address(regAddress),
        cliente: address(cliAddress),
        venta: address(ventaAddress),
        idCliente: v.idCliente,
        sku: v.sku,
        descripcion: v.descripcion,
        monto: v.monto,
      });
      const sig = await verifyOrSendTx(
        connection,
        keypair,
        ixVenta,
        `Registrar Venta ${v.sku} (${v.descripcion}, ${v.monto}u) para Cliente #${v.idCliente}`,
        ventaPubkey,
        existingEntry?.sig,
      );
      runState.signatures.ventas[ventaKey] = {
        idCliente: v.idCliente,
        sku: v.sku,
        monto: v.monto,
        sig,
        pda: ventaAddress,
      };
      writeFileSync(stateFile, JSON.stringify(runState, null, 2), 'utf8');
    } else {
      console.log(`[PREVIO] Venta ${v.sku} para Cliente #${v.idCliente} ya registrada con sig: ${existingEntry.sig}`);
    }
  }

  runState.completedAt = new Date().toISOString();
  writeFileSync(stateFile, JSON.stringify(runState, null, 2), 'utf8');

  // Gasto final observado
  const finalBalance = await connection.getBalance(authorityPubkey, 'confirmed');
  const spentLamports = initialBalance - finalBalance;
  console.log('\n=== APROVISIONAMIENTO COMPLETADO CON ÉXITO ===');
  console.log(`Negocio: ${FIXTURE_NEGOCIO}`);
  console.log(`PDA Registro: ${regAddress}`);
  console.log(`Gasto total real observado: ${spentLamports} lamports (${(spentLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL)`);
  console.log(`Estado persistido en: ${stateFile}`);
}

main().catch((err) => {
  console.error('\n[ERROR]:', err);
  process.exit(1);
});
