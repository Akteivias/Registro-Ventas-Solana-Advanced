/**
 * tests/verificacion-browser.ts
 *
 * Automated Browser Verification
 * Covers the offline simulated-wallet and public-read browser checks from
 * docs/PRUEBAS-AUTOMATIZADAS.md using the chrome-devtools CLI (Option A)
 * without adding heavy dependencies (Playwright/Puppeteer) to package.json.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { REGISTRO_PROGRAM_ADDRESS } from '../clients/js/src/generated/index.js';
import {
  allocateRuntimeDir,
  CHROME_DEVTOOLS_MCP_PKG,
  ChromeDevToolsCli,
  registerSignalCleanup,
} from './helpers/chrome-devtools-cli.js';

const APP_URL = 'http://127.0.0.1:5173/';
const REPO_ROOT = resolve(import.meta.dirname, '..');
const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';

// --- OFFLINE SIMULATED WALLET INIT SCRIPT (Section 4 of PRUEBAS-AUTOMATIZADAS.md) ---
const OFFLINE_WALLET_INIT_SCRIPT = `
(() => {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin === location.origin) return originalFetch(input, init);
    try {
      const request = JSON.parse(typeof init?.body === 'string' ? init.body : '');
      const reply = (q) => {
        let result = null;
        if (q.method === 'getGenesisHash') result = '${DEVNET_GENESIS}';
        if (q.method === 'getAccountInfo') result = { context: { slot: 1 }, value: q.params?.[0] === '${REGISTRO_PROGRAM_ADDRESS}' ? { data: ['', 'base64'], executable: true, lamports: 1141440, owner: 'BPFLoaderUpgradeab1e11111111111111111111111', rentEpoch: 0, space: 36 } : null };
        if (q.method === 'getLatestBlockhash') result = { context: { slot: 1 }, value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 999999999 } };
        if (q.method === 'getBalance') result = { context: { slot: 1 }, value: 0 };
        return { jsonrpc: '2.0', id: q.id, result };
      };
      return new Response(JSON.stringify(Array.isArray(request) ? request.map(reply) : reply(request)), { status: 200, headers: { 'content-type': 'application/json' } });
    } catch { return new Response('', { status: 403 }); }
  };
  const address = '61mKpgKTsuBpSVrX3o2GtuXkLtcrwFkCSH9gnYVFnUTW';
  const publicKey = new Uint8Array([74,124,141,114,51,140,197,63,223,196,42,160,81,178,246,29,3,208,156,177,47,38,88,190,154,56,102,195,193,211,223,117]);
  const account = Object.freeze({ address, publicKey, chains: ['solana:devnet'], features: ['solana:signTransaction'] });
  let accounts = [];
  const listeners = new Set();
  window.__offlineSignCalls = 0;
  const wallet = {
    version: '1.0.0', name: 'Offline Test Wallet',
    icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiI+PC9zdmc+',
    chains: ['solana:devnet'], get accounts() { return accounts; },
    features: {
      'standard:connect': { version: '1.0.0', connect: async () => { accounts = [account]; listeners.forEach((f) => f({ accounts })); return { accounts }; } },
      'standard:disconnect': { version: '1.0.0', disconnect: async () => { accounts = []; listeners.forEach((f) => f({ accounts })); } },
      'standard:events': { version: '1.0.0', on: (event, f) => { if (event === 'change') listeners.add(f); return () => listeners.delete(f); } },
      'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: async () => { window.__offlineSignCalls += 1; throw new Error('User rejected the request'); } },
    },
  };
  const register = ({ register }) => register(wallet);
  window.addEventListener('wallet-standard:app-ready', (event) => register(event.detail));
  window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
})();
`;

// --- CHROME DEVTOOLS CLI WRAPPER (shared 1.13.0 with XDG_RUNTIME_DIR isolation) ---

// --- VITE SERVER PROBE & LIFECYCLE ---
async function isViteListening(): Promise<boolean> {
  try {
    const res = await fetch(APP_URL, { method: 'HEAD' });
    return res.ok || res.status === 200 || res.status === 304;
  } catch {
    return false;
  }
}

async function ensureViteServer(): Promise<ChildProcess | null> {
  if (await isViteListening()) {
    console.log('✔ Vite dev server is already running on ' + APP_URL);
    return null;
  }

  console.log('Starting local Vite dev server...');
  const viteProc = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
    cwd: REPO_ROOT,
    stdio: 'ignore',
  });

  const start = Date.now();
  while (Date.now() - start < 15000) {
    if (await isViteListening()) {
      console.log('✔ Vite dev server ready on ' + APP_URL);
      return viteProc;
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  viteProc.kill();
  throw new Error('Vite dev server failed to start on ' + APP_URL);
}

// --- SUITE 1: OFFLINE SIMULATED WALLET & BOUNDARIES ---
async function runOfflineWalletSuite(cli: ChromeDevToolsCli): Promise<number> {
  console.log('\n--- [Suite 1] Offline Simulated Wallet & Boundary Validation ---');

  // 1. Open new page and navigate with initScript
  console.log('1. Navigating with Offline Test Wallet initScript...');
  const pageId = cli.newPage('about:blank');
  cli.navigatePage(pageId, APP_URL, OFFLINE_WALLET_INIT_SCRIPT);
  await new Promise((r) => setTimeout(r, 1200));

  let snapshot = cli.takeSnapshot(pageId);

  // 2. Connect Offline Test Wallet
  console.log('2. Connecting Offline Test Wallet...');
  if (cli.hasText(snapshot, 'Conectar wallet')) {
    const connectUid = cli.findUid(snapshot, 'Conectar wallet', 'button');
    cli.click(pageId, connectUid);
    await new Promise((r) => setTimeout(r, 600));
    snapshot = cli.takeSnapshot(pageId);

    if (cli.hasText(snapshot, 'Offline Test Wallet')) {
      const walletItemUid = cli.findUid(snapshot, 'Offline Test Wallet', 'button');
      cli.click(pageId, walletItemUid);
      await new Promise((r) => setTimeout(r, 800));
      snapshot = cli.takeSnapshot(pageId);
    }
  }

  // Verify wallet is shown as connected with its short address
  if (!cli.hasText(snapshot, '61mK') && !cli.hasText(snapshot, 'FnUTW')) {
    throw new Error('Offline Test Wallet did not connect as expected.');
  }
  console.log('✔ Offline Test Wallet successfully connected (address: 61mKpgKT...FnUTW).');

  // Ensure autoridad textbox has the connected wallet address
  const authUid = cli.findUid(snapshot, 'Dirección de la autoridad', 'textbox');
  cli.fill(pageId, authUid, '61mKpgKTsuBpSVrX3o2GtuXkLtcrwFkCSH9gnYVFnUTW');
  await new Promise((r) => setTimeout(r, 400));
  snapshot = cli.takeSnapshot(pageId);

  // 3. Click "Crear registro" form submit button -> Verify rejection message
  console.log('3. Testing signature cancellation on "Crear registro"...');
  const crearRegistroBtnUid = cli.findFormButton(snapshot, 'Crear registro');
  cli.click(pageId, crearRegistroBtnUid);
  await new Promise((r) => setTimeout(r, 1200));
  snapshot = cli.takeSnapshot(pageId);

  if (!cli.hasText(snapshot, 'La firma fue cancelada en la wallet')) {
    throw new Error('Expected cancellation alert not found after clicking Crear registro.');
  }
  console.log('✔ Cancellation alert verified: «La firma fue cancelada en la wallet. Puedes volver a intentarlo.»');

  // 4. Test "Eliminar cliente" boundary validations
  console.log('4. Navigating to "Eliminar cliente" tab...');
  const eliminarTabUid = cli.findUid(snapshot, 'Eliminar cliente', 'button');
  cli.click(pageId, eliminarTabUid);
  await new Promise((r) => setTimeout(r, 600));
  snapshot = cli.takeSnapshot(pageId);

  // Test ID 0 -> boundary rejection
  console.log('5. Testing invalid customer ID "0" boundary validation...');
  // Find the actual input element (spinbutton or textbox) associated with ID del cliente
  let idInputUid: string;
  try {
    idInputUid = cli.findUid(snapshot, 'ID del cliente', 'spinbutton');
  } catch {
    idInputUid = cli.findUid(snapshot, 'ID del cliente', 'textbox');
  }
  cli.fill(pageId, idInputUid, '0');
  const submitEliminarUid = cli.findFormButton(snapshot, 'Eliminar cliente');
  cli.click(pageId, submitEliminarUid);
  await new Promise((r) => setTimeout(r, 600));
  snapshot = cli.takeSnapshot(pageId);
  if (cli.hasText(snapshot, 'La firma fue cancelada en la wallet')) {
    throw new Error('Boundary validation failed: form was submitted with invalid customer ID 0');
  }
  console.log('✔ ID 0 boundary validation verified (HTML5 input validation blocks submit).');

  // Test ID 1 -> wallet cancellation
  console.log('6. Testing customer ID "1" wallet cancellation...');
  cli.fill(pageId, idInputUid, '1');
  cli.click(pageId, submitEliminarUid);
  await new Promise((r) => setTimeout(r, 1200));
  snapshot = cli.takeSnapshot(pageId);

  if (!cli.hasText(snapshot, 'La firma fue cancelada en la wallet')) {
    throw new Error('Expected cancellation alert not found after submitting Eliminar cliente with ID 1.');
  }
  console.log('✔ Customer ID 1 cancellation verified: «La firma fue cancelada en la wallet. Puedes volver a intentarlo.»');

  // 7. Test "Registrar venta" and "Corregir importe" monto = 0 blocking + positive control (monto = 1)
  for (const spec of [
    { tab: 'Registrar venta', amountLabel: 'Importe', submit: 'Registrar venta' },
    { tab: 'Corregir importe', amountLabel: 'Nuevo importe', submit: 'Corregir importe' },
  ]) {
    console.log(`7. Testing "${spec.tab}" monto = 0 HTML5 rangeUnderflow + positive control (monto = 1)...`);
    cli.click(pageId, cli.findUid(snapshot, spec.tab, 'button'));
    await new Promise((r) => setTimeout(r, 500));
    snapshot = cli.takeSnapshot(pageId);

    const idUid = cli.findUid(snapshot, 'ID del cliente', 'spinbutton');
    cli.fill(pageId, idUid, '1');
    const skuUid = cli.findUid(snapshot, 'SKU', 'textbox');
    cli.fill(pageId, skuUid, 'CAF01');
    if (spec.tab === 'Registrar venta') {
      const descUid = cli.findUid(snapshot, 'Descripción', 'textbox');
      cli.fill(pageId, descUid, 'Cafe americano');
    }

    let amountUid: string;
    try {
      amountUid = cli.findUid(snapshot, spec.amountLabel, 'spinbutton');
    } catch {
      amountUid = cli.findUid(snapshot, spec.amountLabel, 'textbox');
    }
    cli.fill(pageId, amountUid, '0');
    const beforeZero = cli.evaluateScript(pageId, '() => ({ signCalls: window.__offlineSignCalls || 0 })');
    const submitUid = cli.findFormButton(snapshot, spec.submit);
    cli.click(pageId, submitUid);
    await new Promise((r) => setTimeout(r, 500));
    snapshot = cli.takeSnapshot(pageId);

    const zeroEval = cli.evaluateScript(
      pageId,
      `() => { const el = Array.from(document.querySelectorAll('form input[type="number"]')).find((i) => i.min === '1' && i.max === '4294967295'); return { value: el?.value ?? null, valid: el?.validity?.valid ?? null, rangeUnderflow: el?.validity?.rangeUnderflow ?? null, min: el?.min ?? null, signCalls: window.__offlineSignCalls || 0 }; }`,
    );
    const beforeCalls = Number(beforeZero.match(/"signCalls"\s*:\s*(\d+)/)?.[1] ?? '-1');
    const afterZeroCalls = Number(zeroEval.match(/"signCalls"\s*:\s*(\d+)/)?.[1] ?? '-1');
    if (!zeroEval.includes('"rangeUnderflow":true') || !zeroEval.includes('"valid":false') || afterZeroCalls !== beforeCalls) {
      throw new Error(`${spec.tab} monto=0 validation/no-sign check failed: ${zeroEval}`);
    }
    console.log(`✔ ${spec.tab} monto=0 blocked by HTML5 min="1" (rangeUnderflow=true, signCalls unchanged=${afterZeroCalls}).`);

    // Positive control: same completed form with amount 1 reaches the simulated wallet
    cli.fill(pageId, amountUid, '1');
    cli.click(pageId, submitUid);
    await new Promise((r) => setTimeout(r, 1200));
    snapshot = cli.takeSnapshot(pageId);
    const posEval = cli.evaluateScript(pageId, '() => ({ signCalls: window.__offlineSignCalls || 0 })');
    const afterPosCalls = Number(posEval.match(/"signCalls"\s*:\s*(\d+)/)?.[1] ?? '-1');
    if (afterPosCalls !== beforeCalls + 1 || !cli.hasText(snapshot, 'La firma fue cancelada en la wallet')) {
      throw new Error(`${spec.tab} positive control (monto=1) did not reach simulated wallet: ${posEval}`);
    }
    console.log(`✔ ${spec.tab} monto=1 positive control reached simulated wallet (signCalls=${afterPosCalls}).`);
  }

  return pageId;
}

// --- SUITE 2: COORDINATED DEVNET READ OBSERVATION ---
async function runReadObservationSuite(cli: ChromeDevToolsCli, pageId: number, businessName?: string, authorityPubkey?: string): Promise<void> {
  console.log('\n--- [Suite 2] Public Read Observation ---');

  const biz = businessName || 'DevnetD5-og2vqf';
  const auth = authorityPubkey || 'A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t';

  console.log(`1. Navigating to ${APP_URL} for clean public query...`);
  cli.navigatePage(pageId, APP_URL);
  await new Promise((r) => setTimeout(r, 1200));

  let snapshot = cli.takeSnapshot(pageId);

  console.log(`2. Querying business "${biz}" with authority "${auth}"...`);
  const nombreUid = cli.findUid(snapshot, 'Nombre exacto del negocio', 'textbox');
  cli.fill(pageId, nombreUid, biz);

  const authUid = cli.findUid(snapshot, 'Dirección de la autoridad', 'textbox');
  cli.fill(pageId, authUid, auth);

  const consultarUid = cli.findUid(snapshot, 'Consultar registro', 'button');
  cli.click(pageId, consultarUid);
  await new Promise((r) => setTimeout(r, 2000));

  snapshot = cli.takeSnapshot(pageId);
  if (cli.hasText(snapshot, 'El registro todavía no existe') || cli.hasText(snapshot, 'Clientes y ventas')) {
    console.log('✔ Public RPC query executed and response rendered reactively in UI.');
  } else {
    throw new Error('Public query did not produce expected UI reaction.');
  }
}

// --- MAIN RUNNER ---
async function main() {
  console.log('======================================================');
  console.log('  Automated Browser Verification (docs/PRUEBAS-AUTOMATIZADAS.md)');
  console.log(`  Driver: Option A (${CHROME_DEVTOOLS_MCP_PKG} CLI, isolated XDG_RUNTIME_DIR)`);
  console.log('======================================================');

  let viteProc: ChildProcess | null = null;
  const runtimeDir = allocateRuntimeDir();
  const cli = new ChromeDevToolsCli(runtimeDir);
  let startedDaemon = false;
  let pageId: number | null = null;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    console.log('\nTearing down owned browser daemon and test server...');
    if (pageId !== null) {
      try {
        cli.navigatePage(pageId, 'about:blank');
      } catch {
        // Best-effort cleanup
      }
    }
    if (startedDaemon) {
      cli.stop();
    }
    if (viteProc) {
      viteProc.kill('SIGTERM');
      console.log('✔ Vite child process terminated.');
    }
    rmSync(runtimeDir, { recursive: true, force: true });
  };

  const disposeSignals = registerSignalCleanup((sig) => {
    cleanup();
    process.exit(sig === 'SIGINT' ? 130 : 143);
  });

  try {
    viteProc = await ensureViteServer();

    if (cli.status() === 'stopped') {
      cli.startIsolated();
      startedDaemon = true;
    }

    // Run Suite 1
    pageId = await runOfflineWalletSuite(cli);

    // Run Suite 2
    await runReadObservationSuite(cli, pageId);

    console.log('\n======================================================');
    console.log('✔ ALL AUTOMATED BROWSER CHECKS PASSED SUCCESSFULLY!');
    console.log('======================================================');
    process.exitCode = 0;
  } catch (err: unknown) {
    console.error('\n❌ Browser verification failed:', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  } finally {
    disposeSignals();
    cleanup();
  }
}

main();
