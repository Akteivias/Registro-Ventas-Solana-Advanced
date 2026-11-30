import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { huellaIdl, validarIdl } from './contrato-idl.mjs';

export const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const DEFAULT_RPC_URL = 'https://api.devnet.solana.com';
const DEFAULT_PROGRAM_KEYPAIR = '~/.config/solana/registro-devnet-program-keypair.json';
const DEFAULT_AUTHORITY_KEYPAIR = '~/.config/solana/registro-devnet-tester-keypair.json';
const BPF_LOADER_UPGRADEABLE_ID = 'BPFLoaderUpgradeab1e11111111111111111111111';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(dirname(__filename), '..');

function expandHome(rawPath) {
  if (rawPath === '~') return homedir();
  if (rawPath.startsWith('~/') || rawPath.startsWith('~' + sep)) {
    return join(homedir(), rawPath.slice(2));
  }
  return rawPath;
}

function resolveRealWithMissing(targetPath) {
  let current = resolve(targetPath);
  const trailing = [];
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    trailing.unshift(basename(current));
    current = parent;
  }
  const realBase = existsSync(current) ? realpathSync(current) : current;
  return trailing.length > 0 ? join(realBase, ...trailing) : realBase;
}

/**
 * Ensures a keypair path resolves strictly outside the repository root,
 * accounting for `~` expansion, `..` traversal, and symlinks.
 */
export function assertExternalPath(rawPath, repoRoot = REPO_ROOT) {
  if (!rawPath || typeof rawPath !== 'string') {
    throw new Error('Ruta de keypair invalida o vacia.');
  }
  const expanded = expandHome(rawPath.trim());
  const realRepoRoot = realpathSync(repoRoot);
  const realTarget = resolveRealWithMissing(expanded);
  const rel = relative(realRepoRoot, realTarget);
  if (rel === '' || isAbsolute(rel) || (!rel.startsWith('..' + sep) && rel !== '..')) {
    throw new Error(`El keypair debe vivir fuera del repositorio: ${rawPath}`);
  }
  return realTarget;
}

function runCmd(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    stdio: opts.capture ? 'pipe' : 'inherit',
    cwd: opts.cwd,
    env: opts.env ?? process.env,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const detail = opts.capture ? `\n${res.stderr || res.stdout || ''}`.trim() : '';
    throw new Error(`Fallo ${cmd} ${args.join(' ')} (exit ${res.status})${detail ? ': ' + detail : ''}`);
  }
  return res;
}

/**
 * Resolves an execution environment for SBF compilation and IDL generation.
 * cargo-build-sbf invokes `cargo +<toolchain>` directives, which require
 * Rustup-managed Cargo (~/.cargo/bin/cargo). If PATH selects Homebrew or another
 * non-rustup cargo, cargo fails with `error: no such command: +<toolchain>`.
 *
 * This function ensures ~/.cargo/bin is prioritized when present, and verifies
 * that the resolved `cargo` binary supports toolchain directives, failing early
 * with a clear actionable prerequisite error if not.
 */
export function resolveSbfToolchainEnv(baseEnv = process.env, cargoHomeBin = join(homedir(), '.cargo', 'bin')) {
  const currentPath = baseEnv.PATH || '';

  let candidatePath = currentPath;
  if (currentPath && (existsSync(join(cargoHomeBin, 'cargo')) || existsSync(cargoHomeBin))) {
    const segments = currentPath.split(delimiter).filter(Boolean);
    if (!segments.includes(cargoHomeBin)) {
      candidatePath = [cargoHomeBin, ...segments].join(delimiter);
    } else if (segments[0] !== cargoHomeBin) {
      candidatePath = [cargoHomeBin, ...segments.filter((s) => s !== cargoHomeBin)].join(delimiter);
    }
  }

  const env = { ...baseEnv, PATH: candidatePath };

  const probe = spawnSync('cargo', ['+__sbf_probe__'], {
    encoding: 'utf8',
    stdio: 'pipe',
    env,
  });

  if (probe.error) {
    if (probe.error.code === 'ENOENT') {
      throw new Error(
        'Prerequisito faltante: No se encontro "cargo" en PATH. Se requiere Rust y Cargo administrados por rustup (~/.cargo/bin) para compilar programas SBF.',
      );
    }
    throw probe.error;
  }

  const stderr = (probe.stderr || probe.stdout || '').trim();
  if (stderr.includes('no such command') || stderr.includes('invoke `cargo` through `rustup`')) {
    throw new Error(
      `Prerequisito de toolchain SBF no cumplido: El comando "cargo" en PATH no soporta directivas "+toolchain".\n` +
      `Se detecto un Cargo no administrado por rustup (por ejemplo Homebrew cargo).\n` +
      `Accion requerida: Instala rustup o asegurate de que ~/.cargo/bin este antes en PATH (ej. export PATH="$HOME/.cargo/bin:$PATH").\n` +
      `Detalle: ${stderr.split('\n')[0]}`,
    );
  }

  return env;
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function loadKeypair(filePath) {
  const secret = JSON.parse(readFileSync(filePath, 'utf8'));
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}

function normalizar(valor) {
  return String(valor).replace(/_/g, '').toLowerCase();
}

function validarIdlCompleto(idl, programId) {
  const datos = validarIdl(idl, programId);
  const elimIx = idl.instructions?.find((item) => normalizar(item.name) === 'eliminarcliente');
  if (!elimIx || !Array.isArray(elimIx.args) || elimIx.args.length !== 1) {
    throw new Error('El IDL compilado no contiene eliminar_cliente con exactamente 1 argumento.');
  }
  const arg = elimIx.args[0];
  if (normalizar(arg.name) !== 'idcliente' || arg.type !== 'u16') {
    throw new Error(`Argumento inesperado en eliminar_cliente: ${arg.name}:${JSON.stringify(arg.type)}`);
  }
  return datos;
}

function ensureKeypair(keypairPath) {
  const parent = dirname(keypairPath);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  chmodSync(parent, 0o700);
  if (!existsSync(keypairPath)) {
    runCmd('solana-keygen', ['new', '--no-bip39-passphrase', '--silent', '--outfile', keypairPath]);
  }
  chmodSync(keypairPath, 0o600);
  return loadKeypair(keypairPath).publicKey.toBase58();
}

function runGenerarKeypairs() {
  const programPath = assertExternalPath(process.env.DEVNET_PROGRAM_KEYPAIR || DEFAULT_PROGRAM_KEYPAIR);
  const authorityPath = assertExternalPath(process.env.DEVNET_AUTHORITY_KEYPAIR || DEFAULT_AUTHORITY_KEYPAIR);
  const programPubkey = ensureKeypair(programPath);
  const authorityPubkey = ensureKeypair(authorityPath);
  console.log(`Program Keypair (${programPath}): ${programPubkey}`);
  console.log(`Authority Keypair (${authorityPath}): ${authorityPubkey}`);
}

function getToolchainVersion(cmd, args = ['--version']) {
  const res = spawnSync(cmd, args, { encoding: 'utf8', stdio: 'pipe' });
  if (res.error || res.status !== 0) return 'unknown';
  return (res.stdout || res.stderr || '').trim().split('\n')[0];
}

export function prepareTempWorkspaceManifests({ rawCargoToml, rawAnchorToml, rawLibRs, programId }) {
  const cargoMatches = rawCargoToml.match(/^\s*members\s*=\s*\[\s*"programa"\s*\]\s*$/gm) ?? [];
  if (cargoMatches.length !== 1) {
    throw new Error(`Cargo.toml debe contener exactamente una linea members = ["programa"] (encontradas: ${cargoMatches.length}).`);
  }
  const anchorMatches = rawAnchorToml.match(/^\s*registro\s*=\s*"[^"]*"\s*$/gm) ?? [];
  if (anchorMatches.length !== 1) {
    throw new Error(`Anchor.toml debe contener exactamente una declaracion registro = "..." (encontradas: ${anchorMatches.length}).`);
  }
  const libMatches = rawLibRs.match(/declare_id!\(\s*"[^"]*"\s*\)/g) ?? [];
  if (libMatches.length !== 1) {
    throw new Error(`programa/src/lib.rs debe contener exactamente una macro declare_id!("...") (encontradas: ${libMatches.length}).`);
  }

  const cargoToml = rawCargoToml.replace(/^\s*members\s*=\s*\[\s*"programa"\s*\]\s*$/m, 'members = ["programs/*"]');
  const anchorToml = rawAnchorToml.replace(/^\s*registro\s*=\s*"[^"]*"\s*$/m, `registro = "${programId}"`);
  const libRs = rawLibRs.replace(/declare_id!\(\s*"[^"]*"\s*\)/, `declare_id!("${programId}")`);

  if (!cargoToml.includes('members = ["programs/*"]')) {
    throw new Error('La copia temporal de Cargo.toml no contiene members = ["programs/*"].');
  }
  if (!anchorToml.includes(`registro = "${programId}"`)) {
    throw new Error(`La copia temporal de Anchor.toml no contiene registro = "${programId}".`);
  }
  if (!libRs.includes(`declare_id!("${programId}")`)) {
    throw new Error(`La copia temporal de lib.rs no contiene declare_id!("${programId}").`);
  }
  return { cargoToml, anchorToml, libRs };
}

function buildOfflineProgramAndIdl(programId, buildDir) {
  const cargoTomlSrc = resolve(REPO_ROOT, 'Cargo.toml');
  const cargoLockSrc = resolve(REPO_ROOT, 'Cargo.lock');
  const anchorTomlSrc = resolve(REPO_ROOT, 'Anchor.toml');
  const programCargoSrc = resolve(REPO_ROOT, 'programa/Cargo.toml');
  const libRsSrc = resolve(REPO_ROOT, 'programa/src/lib.rs');
  for (const requiredFile of [cargoTomlSrc, cargoLockSrc, anchorTomlSrc, programCargoSrc, libRsSrc]) {
    if (!existsSync(requiredFile)) {
      throw new Error(`Falta archivo del workspace persistente: ${requiredFile}`);
    }
  }
  const { cargoToml, anchorToml, libRs } = prepareTempWorkspaceManifests({
    rawCargoToml: readFileSync(cargoTomlSrc, 'utf8'),
    rawAnchorToml: readFileSync(anchorTomlSrc, 'utf8'),
    rawLibRs: readFileSync(libRsSrc, 'utf8'),
    programId,
  });

  const programDir = join(buildDir, 'programs', 'registro');
  mkdirSync(join(programDir, 'src'), { recursive: true });
  writeFileSync(join(buildDir, 'Cargo.toml'), cargoToml);
  cpSync(cargoLockSrc, join(buildDir, 'Cargo.lock'));
  cpSync(programCargoSrc, join(programDir, 'Cargo.toml'));
  writeFileSync(join(buildDir, 'Anchor.toml'), anchorToml);
  writeFileSync(join(programDir, 'src', 'lib.rs'), libRs);

  const sbfEnv = resolveSbfToolchainEnv(process.env);

  runCmd(
    'cargo-build-sbf',
    ['--manifest-path', 'programs/registro/Cargo.toml', '--tools-version', 'v1.57', '--arch', 'v3', '--sbf-out-dir', 'target/deploy', '--', '--locked'],
    { cwd: buildDir, env: sbfEnv },
  );
  const tempIdlPath = join(buildDir, 'idl.json');
  runCmd('anchor', ['idl', 'build', '-o', tempIdlPath, '--', '--locked'], { cwd: programDir, env: sbfEnv });

  const soPath = join(buildDir, 'target', 'deploy', 'registro.so');
  if (!existsSync(soPath)) {
    throw new Error(`No se encontro el binario SBF compilado en ${soPath}`);
  }
  const idl = JSON.parse(readFileSync(tempIdlPath, 'utf8'));
  validarIdlCompleto(idl, programId);
  return {
    soPath,
    tempIdlPath,
    idl,
    soSha256: sha256File(soPath),
    idlSha256: huellaIdl(idl),
    soBytes: statSync(soPath).size,
  };
}

/**
 * Stages IDL import and client generation in an isolated `.aula/local-runs` directory,
 * backs up the 5 repository target artifacts (including `.aula/idl-codama.json`),
 * applies the staged outputs, runs `verificar-contrato.mjs`, and rolls back all
 * 5 targets on any failure.
 */
export function stageIdlImport({ repoRoot = REPO_ROOT, idlPath, programId, backupDir, postApplyHook }) {
  const runsRoot = resolve(repoRoot, '.aula', 'local-runs');
  mkdirSync(runsRoot, { recursive: true });
  const stageDir = mkdtempSync(join(runsRoot, 'registro-idl-stage-'));
  try {
    const copyPairs = [
      'package.json',
      'codama.json',
      'idl.json',
      'src/config/programa.json',
      'clients/js/package.json',
      'scripts/configurar-idl.mjs',
      'scripts/generar-cliente.mjs',
      'scripts/contrato-idl.mjs',
      'scripts/verificar-contrato.mjs',
    ];
    for (const rel of copyPairs) {
      const src = resolve(repoRoot, rel);
      const dst = join(stageDir, rel);
      mkdirSync(dirname(dst), { recursive: true });
      cpSync(src, dst);
    }
    mkdirSync(join(stageDir, 'clients/js/src'), { recursive: true });
    cpSync(resolve(repoRoot, 'clients/js/src/generated'), join(stageDir, 'clients/js/src/generated'), { recursive: true });
    symlinkSync(resolve(repoRoot, 'node_modules'), join(stageDir, 'node_modules'), 'dir');

    runCmd(process.execPath, ['scripts/configurar-idl.mjs', resolve(idlPath), '--program-id', programId], { cwd: stageDir });
    runCmd(process.execPath, ['scripts/verificar-contrato.mjs'], { cwd: stageDir });

    mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    const targets = ['idl.json', '.aula/idl-codama.json', 'src/config/programa.json', 'clients/js/package.json'];
    const hadTarget = new Map();
    for (const rel of targets) {
      const src = resolve(repoRoot, rel);
      const exists = existsSync(src);
      hadTarget.set(rel, exists);
      if (exists) {
        const dst = join(backupDir, rel);
        mkdirSync(dirname(dst), { recursive: true });
        cpSync(src, dst);
      }
    }
    const repoGenerated = resolve(repoRoot, 'clients/js/src/generated');
    const backupGenerated = join(backupDir, 'clients/js/src/generated');
    mkdirSync(dirname(backupGenerated), { recursive: true });
    cpSync(repoGenerated, backupGenerated, { recursive: true });

    try {
      for (const rel of targets) {
        const dst = resolve(repoRoot, rel);
        mkdirSync(dirname(dst), { recursive: true });
        cpSync(join(stageDir, rel), dst);
      }
      rmSync(repoGenerated, { recursive: true, force: true });
      cpSync(join(stageDir, 'clients/js/src/generated'), repoGenerated, { recursive: true });
      runCmd(process.execPath, ['scripts/verificar-contrato.mjs'], { cwd: repoRoot });
      if (postApplyHook) postApplyHook();
    } catch (applyErr) {
      try {
        for (const rel of targets) {
          const dst = resolve(repoRoot, rel);
          if (hadTarget.get(rel)) {
            mkdirSync(dirname(dst), { recursive: true });
            cpSync(join(backupDir, rel), dst);
          } else {
            rmSync(dst, { force: true });
          }
        }
        rmSync(repoGenerated, { recursive: true, force: true });
        cpSync(backupGenerated, repoGenerated, { recursive: true });
      } catch (rollbackErr) {
        throw new Error(
          `Fallo al aplicar IDL (${applyErr.message}) y fallo el rollback (${rollbackErr.message}). Respaldo en: ${backupDir}`,
        );
      }
      throw new Error(`Fallo al aplicar IDL; rollback completo restaurado. Program ID ${programId}, IDL en ${idlPath}. Causa: ${applyErr.message}`);
    }
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

async function ensureDevnetFunding(connection, authorityPubkey, estimatedRequired) {
  const pk = new PublicKey(authorityPubkey);
  let balance = await connection.getBalance(pk, 'confirmed');
  if (balance >= estimatedRequired) return balance;

  console.log(`Balance actual: ${balance} lamports; estimado requerido: ${estimatedRequired} lamports. Intentando airdrop Devnet (max 2)...`);
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = spawnSync('solana', ['airdrop', '2', authorityPubkey, '--url', connection.rpcEndpoint], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    if (res.status === 0) {
      balance = await connection.getBalance(pk, 'confirmed');
      if (balance >= estimatedRequired) return balance;
    } else {
      console.warn(`Airdrop intento ${attempt}/2 fallo: ${(res.stderr || res.stdout || '').trim()}`);
    }
  }

  const shortfall = estimatedRequired - balance;
  const powCheck = spawnSync('which', ['devnet-pow'], { encoding: 'utf8', stdio: 'pipe' });
  const powNote = powCheck.status === 0
    ? 'devnet-pow disponible: verifica `devnet-pow get-all-faucets --url devnet` antes de minar.'
    : 'devnet-pow no esta instalado en PATH.';
  throw new Error(
    `Fondos insuficientes en Devnet para ${authorityPubkey}. Balance=${balance}, estimado=${estimatedRequired}, faltante=${shortfall} lamports. ${powNote} Fondea manualmente esta direccion publica y reintenta.`,
  );
}

function parseStringFlag(argv, flag) {
  const idx = argv.indexOf(flag);
  if (idx < 0) return undefined;
  const val = argv[idx + 1];
  if (!val || val.startsWith('--')) throw new Error(`Falta el valor de ${flag}.`);
  return val;
}

function parseArgs(argv) {
  const soloBuild = argv.includes('--solo-build');
  const generarKeypairs = argv.includes('--generar-keypairs');
  const upgrade = argv.includes('--upgrade');
  const rawPid = parseStringFlag(argv, '--program-id');
  const programIdArg = rawPid ? new PublicKey(rawPid).toBase58() : undefined;
  const outDirArg = parseStringFlag(argv, '--out-dir');
  const workDirArg = parseStringFlag(argv, '--work-dir');
  return { soloBuild, generarKeypairs, upgrade, programIdArg, outDirArg, workDirArg };
}

function assertEmptyOrNewDir(targetPath) {
  const resolved = resolve(targetPath);
  if (existsSync(resolved)) {
    const entries = readdirSync(resolved);
    if (entries.length > 0) {
      throw new Error(`--out-dir debe estar vacio o no existir: ${resolved}`);
    }
  }
  return resolved;
}

/**
 * Creates a run-owned `registro-devnet-build-*` child directory inside `workDirArg`
 * (or `.aula/local-runs/` when omitted) and removes only that child directory in `finally`,
 * leaving any caller-owned `workDirArg` and its pre-existing contents intact.
 */
export function withWorkDir(workDirArg, fn) {
  let buildDir;
  if (workDirArg) {
    const workRoot = resolve(workDirArg);
    mkdirSync(workRoot, { recursive: true });
    buildDir = mkdtempSync(join(workRoot, 'registro-devnet-build-'));
  } else {
    const runsRoot = resolve(REPO_ROOT, '.aula', 'local-runs');
    mkdirSync(runsRoot, { recursive: true });
    buildDir = mkdtempSync(join(runsRoot, 'registro-devnet-build-'));
  }
  try {
    return fn(buildDir);
  } finally {
    rmSync(buildDir, { recursive: true, force: true });
  }
}

async function main() {
  const { soloBuild, generarKeypairs, upgrade, programIdArg, outDirArg, workDirArg } = parseArgs(process.argv.slice(2));
  if (generarKeypairs) {
    runGenerarKeypairs();
    return;
  }

  if (soloBuild) {
    let programId = programIdArg;
    if (!programId) {
      const candidatePath = assertExternalPath(process.env.DEVNET_PROGRAM_KEYPAIR || DEFAULT_PROGRAM_KEYPAIR);
      programId = existsSync(candidatePath)
        ? loadKeypair(candidatePath).publicKey.toBase58()
        : Keypair.generate().publicKey.toBase58();
    }
    const outDir = outDirArg ? assertEmptyOrNewDir(outDirArg) : undefined;
    withWorkDir(workDirArg, (buildDir) => {
      const built = buildOfflineProgramAndIdl(programId, buildDir);
      let retained;
      if (outDir) {
        mkdirSync(outDir, { recursive: true });
        const soOut = join(outDir, 'registro.so');
        const idlOut = join(outDir, 'idl.json');
        cpSync(built.soPath, soOut);
        cpSync(built.tempIdlPath, idlOut);
        retained = { soPath: soOut, idlPath: idlOut };
      }
      console.log(JSON.stringify({
        mode: 'solo-build',
        programId,
        soBytes: built.soBytes,
        soSha256: built.soSha256,
        idlSha256: built.idlSha256,
        ...(retained ?? {}),
      }, null, 2));
    });
    return;
  }

  const programKeypairPath = assertExternalPath(process.env.DEVNET_PROGRAM_KEYPAIR || DEFAULT_PROGRAM_KEYPAIR);
  const authorityKeypairPath = assertExternalPath(process.env.DEVNET_AUTHORITY_KEYPAIR || DEFAULT_AUTHORITY_KEYPAIR);
  if (!existsSync(programKeypairPath) || !existsSync(authorityKeypairPath)) {
    throw new Error('Faltan keypairs externos. Ejecuta primero: node scripts/desplegar-devnet.mjs --generar-keypairs');
  }
  const programKeypair = loadKeypair(programKeypairPath);
  const authorityKeypair = loadKeypair(authorityKeypairPath);
  const programId = programKeypair.publicKey.toBase58();
  const authorityPubkey = authorityKeypair.publicKey.toBase58();

  const rpcUrl = process.env.DEVNET_RPC_URL || DEFAULT_RPC_URL;
  const connection = new Connection(rpcUrl, 'confirmed');
  const genesis = await connection.getGenesisHash();
  if (genesis !== DEVNET_GENESIS) {
    throw new Error(`RPC no corresponde a Devnet (genesis=${genesis}, esperado=${DEVNET_GENESIS}).`);
  }

  const existingInfo = await connection.getAccountInfo(programKeypair.publicKey, 'confirmed');
  if (existingInfo !== null) {
    if (!existingInfo.executable || existingInfo.owner.toBase58() !== BPF_LOADER_UPGRADEABLE_ID) {
      throw new Error(`La cuenta ${programId} ya existe en Devnet pero no es un programa BPFUpgradeable ejecutable.`);
    }
    const showRes = runCmd(
      'solana',
      ['program', 'show', programId, '--url', rpcUrl, '--keypair', authorityKeypairPath, '--output', 'json'],
      { capture: true },
    );
    const showJson = JSON.parse(showRes.stdout);
    if (showJson.authority !== authorityPubkey) {
      throw new Error(`Upgrade authority mismatch: en cadena=${showJson.authority}, local=${authorityPubkey}.`);
    }
    if (!upgrade) {
      console.log(`El programa ${programId} ya existe en Devnet bajo la autoridad ${authorityPubkey}. Una cuenta ejecutable existente por si sola no prueba bytecode ni IDL coincidentes; pasa --upgrade para redesplegar.`);
      return;
    }
  }

  const runsRoot = resolve(REPO_ROOT, '.aula', 'local-runs');
  mkdirSync(runsRoot, { recursive: true });
  const buildDir = workDirArg
    ? mkdtempSync(join(resolve(workDirArg), 'registro-devnet-build-'))
    : mkdtempSync(join(runsRoot, 'registro-devnet-build-'));
  let recoveryDir;
  let bufferPubkey;
  try {
    const built = buildOfflineProgramAndIdl(programId, buildDir);
    recoveryDir = mkdtempSync(join(homedir(), '.config', 'solana', `registro-devnet-recovery-${programId.slice(0, 8)}-`));
    chmodSync(recoveryDir, 0o700);
    const savedIdlPath = join(recoveryDir, 'idl.json');
    cpSync(built.tempIdlPath, savedIdlPath);
    writeFileSync(
      join(recoveryDir, 'provenance.json'),
      JSON.stringify({
        programId,
        authorityPubkey,
        soSha256: built.soSha256,
        idlSha256: built.idlSha256,
        soBytes: built.soBytes,
        toolchain: {
          cargoBuildSbf: getToolchainVersion('cargo-build-sbf'),
          rustc: getToolchainVersion('rustc'),
          anchor: getToolchainVersion('anchor'),
          solana: getToolchainVersion('solana'),
        },
      }, null, 2) + '\n',
    );

    const rentRetry = async (fn) => {
      try {
        return await fn();
      } catch {
        return await fn();
      }
    };
    const rentProgramData = await rentRetry(() => connection.getMinimumBalanceForRentExemption(45 + built.soBytes));
    const rentProgram = await rentRetry(() => connection.getMinimumBalanceForRentExemption(36));
    const estimatedRequired = rentProgramData + rentProgram + 10_000_000;
    await rentRetry(() => ensureDevnetFunding(connection, authorityPubkey, estimatedRequired));

    const bufferKeypairPath = join(recoveryDir, 'buffer-keypair.json');
    runCmd('solana-keygen', ['new', '--no-bip39-passphrase', '--silent', '--outfile', bufferKeypairPath]);
    chmodSync(bufferKeypairPath, 0o600);
    bufferPubkey = loadKeypair(bufferKeypairPath).publicKey.toBase58();
    writeFileSync(
      join(recoveryDir, 'buffer-info.json'),
      JSON.stringify({ bufferPubkey, programId, authorityPubkey, rpcUrl }, null, 2) + '\n',
    );

    try {
      runCmd('solana', [
        'program',
        'deploy',
        built.soPath,
        '--program-id',
        programKeypairPath,
        '--buffer',
        bufferKeypairPath,
        '--keypair',
        authorityKeypairPath,
        '--url',
        rpcUrl,
        '--commitment',
        'confirmed',
      ]);
    } catch (deployErr) {
      console.error(`Despliegue fallido. Directorio de recuperacion preservado en: ${recoveryDir}`);
      console.error(`Para recuperar SOL del buffer, ejecuta:\nsolana program close ${bufferPubkey} --authority ${authorityKeypairPath} --recipient ${authorityPubkey} --url ${rpcUrl}`);
      throw deployErr;
    }

    stageIdlImport({
      repoRoot: REPO_ROOT,
      idlPath: savedIdlPath,
      programId,
      backupDir: join(recoveryDir, 'pre-import-backup'),
    });

    rmSync(bufferKeypairPath, { force: true });
    console.log(JSON.stringify({
      status: 'deploy-ready',
      programId,
      authorityPubkey,
      soSha256: built.soSha256,
      idlSha256: built.idlSha256,
      recoveryDir,
    }, null, 2));
  } finally {
    rmSync(buildDir, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(__filename);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
