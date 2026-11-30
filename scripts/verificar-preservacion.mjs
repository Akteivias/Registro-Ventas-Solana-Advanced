import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { resolveSbfToolchainEnv } from './desplegar-devnet.mjs';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(dirname(__filename), '..');

function walkSorted(rootDir, relDir) {
  const absDir = resolve(rootDir, relDir);
  if (!existsSync(absDir)) return [];
  const out = [];
  for (const entry of readdirSync(absDir).sort()) {
    const relPath = join(relDir, entry);
    const absPath = join(absDir, entry);
    if (statSync(absPath).isDirectory()) {
      out.push(...walkSorted(rootDir, relPath));
    } else {
      out.push(relPath);
    }
  }
  return out;
}

/**
 * Captures sorted relative paths and SHA-256 digests for the IDL, program
 * config, generated Codama client tree, and persistent Cargo/Anchor files.
 */
export function snapshotProjectTree(repoRoot = REPO_ROOT) {
  const staticFiles = [
    'idl.json',
    '.aula/idl-codama.json',
    'src/config/programa.json',
    'clients/js/package.json',
    'programa/src/lib.rs',
    'Cargo.toml',
    'programa/Cargo.toml',
    'Cargo.lock',
    'Anchor.toml',
  ];
  const allFiles = [...staticFiles, ...walkSorted(repoRoot, 'clients/js/src/generated')].sort();
  const entries = new Map();
  for (const rel of allFiles) {
    const abs = resolve(repoRoot, rel);
    if (!existsSync(abs)) continue;
    entries.set(rel, createHash('sha256').update(readFileSync(abs)).digest('hex'));
  }
  return entries;
}

/**
 * Compares two project-tree snapshots and reports added, removed, or changed paths.
 */
export function diffSnapshots(before, after) {
  const added = [];
  const removed = [];
  const changed = [];
  for (const [path, hash] of before.entries()) {
    if (!after.has(path)) removed.push(path);
    else if (after.get(path) !== hash) changed.push(path);
  }
  for (const path of after.keys()) {
    if (!before.has(path)) added.push(path);
  }
  return { added, removed, changed };
}

function main() {
  const sbfEnv = resolveSbfToolchainEnv({ ...process.env, NO_DNA: '1' });
  const before = snapshotProjectTree(REPO_ROOT);
  const runsRoot = resolve(REPO_ROOT, '.aula', 'local-runs');
  mkdirSync(runsRoot, { recursive: true });
  const runBase = mkdtempSync(join(runsRoot, 'preservacion-'));

  try {
    const devnetId = 'F4DhinubMRrYQ3zFCKDe8xW4mu8gKFdkXTEKigwKGMht';
    const altId = Keypair.generate().publicKey.toBase58();

    for (const [label, pid] of [['devnet', devnetId], ['alt', altId]]) {
      const outDir = join(runBase, `out-${label}`);
      const workDir = join(runBase, `work-${label}`);
      execFileSync(
        process.execPath,
        [
          'scripts/desplegar-devnet.mjs',
          '--solo-build',
          '--program-id',
          pid,
          '--out-dir',
          outDir,
          '--work-dir',
          workDir,
        ],
        { cwd: REPO_ROOT, stdio: 'inherit', env: sbfEnv },
      );
      const builtIdl = JSON.parse(readFileSync(join(outDir, 'idl.json'), 'utf8'));
      if (builtIdl.address !== pid) {
        throw new Error(`IDL address inesperado para ${label}: ${builtIdl.address} !== ${pid}`);
      }
      console.log(`Preservation --solo-build (${label}) IDL address verified: ${builtIdl.address}`);
    }

    const nonEmptyOut = join(runBase, 'out-nonempty');
    mkdirSync(nonEmptyOut, { recursive: true });
    writeFileSync(join(nonEmptyOut, 'keep.txt'), 'intact');
    const failRes = spawnSync(
      process.execPath,
      ['scripts/desplegar-devnet.mjs', '--solo-build', '--out-dir', nonEmptyOut],
      { cwd: REPO_ROOT, encoding: 'utf8', stdio: 'pipe', env: sbfEnv },
    );
    if (failRes.status === 0) {
      throw new Error('Se esperaba fallo de --solo-build con --out-dir no vacio.');
    }
    if (readFileSync(join(nonEmptyOut, 'keep.txt'), 'utf8') !== 'intact') {
      throw new Error('El archivo previo en --out-dir no vacio fue modificado.');
    }

    execFileSync(
      process.execPath,
      ['scripts/probar-local.mjs'],
      { cwd: REPO_ROOT, stdio: 'inherit', env: sbfEnv },
    );

    const after = snapshotProjectTree(REPO_ROOT);
    const diff = diffSnapshots(before, after);
    if (diff.added.length > 0 || diff.removed.length > 0 || diff.changed.length > 0) {
      throw new Error(`Preservation check failed: ${JSON.stringify(diff)}`);
    }
    console.log(`Preservation check passed: ${before.size} files identical (added=0, removed=0, changed=0).`);
  } finally {
    rmSync(runBase, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(__filename);
if (isMain) {
  main();
}
