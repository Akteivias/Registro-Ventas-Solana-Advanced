import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const CHROME_DEVTOOLS_MCP_VERSION = '1.13.0';
export const CHROME_DEVTOOLS_MCP_PKG = `chrome-devtools-mcp@${CHROME_DEVTOOLS_MCP_VERSION}`;
const MAX_UNIX_SOCKET_BYTES = 103;
const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

export function allocateRuntimeDir(
  baseRoot = join(REPO_ROOT, '.aula', 'r'),
  nextId: () => string = () => randomBytes(1).toString('hex'),
): string {
  mkdirSync(baseRoot, { recursive: true });
  for (let i = 0; i < 64; i++) {
    const id = nextId();
    const dir = join(baseRoot, id);
    const sockPath = join(dir, 'chrome-devtools-mcp', 'server.sock');
    if (Buffer.byteLength(sockPath, 'utf8') > MAX_UNIX_SOCKET_BYTES) {
      throw new Error(
        `Unix socket path exceeds ${MAX_UNIX_SOCKET_BYTES} bytes (${Buffer.byteLength(sockPath, 'utf8')}): ${sockPath}`,
      );
    }
    try {
      mkdirSync(dir, { mode: 0o700 });
      return dir;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') continue;
      throw err;
    }
  }
  throw new Error(`Could not allocate free runtime directory under ${baseRoot}`);
}

export class ChromeDevToolsCli {
  private readonly useGlobalBin: boolean;
  readonly runtimeDir: string;

  constructor(runtimeDir: string) {
    this.runtimeDir = runtimeDir;
    let hasExactGlobal = false;
    try {
      const ver = execFileSync('chrome-devtools', ['--version'], {
        encoding: 'utf8',
        timeout: 5000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      hasExactGlobal = ver === CHROME_DEVTOOLS_MCP_VERSION;
    } catch {
      hasExactGlobal = false;
    }
    this.useGlobalBin = hasExactGlobal;
  }

  private runCli(subcommand: string, args: string[] = []): string {
    const cmd = this.useGlobalBin ? 'chrome-devtools' : 'npx';
    const fullArgs = this.useGlobalBin
      ? [subcommand, ...args]
      : ['-p', CHROME_DEVTOOLS_MCP_PKG, 'chrome-devtools', subcommand, ...args];
    try {
      return execFileSync(cmd, fullArgs, {
        encoding: 'utf8',
        timeout: 45000,
        env: { ...process.env, NODE_NO_WARNINGS: '1', XDG_RUNTIME_DIR: this.runtimeDir },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`chrome-devtools (${CHROME_DEVTOOLS_MCP_PKG}) [${subcommand}] failed: ${msg}`);
    }
  }

  status(): 'running' | 'stopped' {
    const out = this.runCli('status');
    if (out.includes('daemon is running')) return 'running';
    if (out.includes('not running')) return 'stopped';
    throw new Error(`Unexpected chrome-devtools status output: ${out}`);
  }

  startIsolated(): string {
    return this.runCli('start', ['--isolated']);
  }

  stop(): void {
    try {
      this.runCli('stop');
    } catch {
      // Best-effort cleanup of this run's owned daemon
    }
  }

  newPage(url: string): number {
    const out = this.runCli('new_page', [url]);
    const lines = out.split('\n');
    for (const line of lines) {
      if (line.includes('[selected]')) {
        const m = line.match(/^(\d+):/);
        if (m) return Number(m[1]);
      }
    }
    const matches = [...out.matchAll(/^(\d+):/gm)];
    if (matches.length > 0) return Number(matches[matches.length - 1][1]);
    throw new Error(`Could not determine pageId from new_page output:\n${out}`);
  }

  navigatePage(pageId: number, url: string, initScript?: string): string {
    const args = [String(pageId), '--type', 'url', '--url', url];
    if (initScript) args.push('--initScript', initScript);
    return this.runCli('navigate_page', args);
  }

  takeSnapshot(pageId: number): string {
    return this.runCli('take_snapshot', [String(pageId)]);
  }

  fill(pageId: number, uid: string, value: string): string {
    return this.runCli('fill', [String(pageId), uid, value]);
  }

  click(pageId: number, uid: string): string {
    return this.runCli('click', [String(pageId), uid]);
  }

  evaluateScript(pageId: number, fnSource: string): string {
    return this.runCli('evaluate_script', [fnSource, '--pageId', String(pageId)]);
  }

  resizePage(pageId: number, width: number, height: number): string {
    return this.runCli('resize_page', [String(pageId), String(width), String(height)]);
  }

  screencastStart(pageId: number, filePath: string): string {
    return this.runCli('screencast_start', [String(pageId), '--filePath', filePath]);
  }

  screencastStop(pageId: number): string {
    return this.runCli('screencast_stop', [String(pageId)]);
  }

  findUid(snapshot: string, label: string | RegExp, role?: string): string {
    for (const line of snapshot.split('\n')) {
      if (role && !line.includes(role)) continue;
      const matches = typeof label === 'string' ? line.includes(label) : label.test(line);
      if (matches) {
        const m = line.match(/uid=([^\s]+)/);
        if (m) return m[1];
      }
    }
    throw new Error(`Element matching "${label}" (role: ${role || 'any'}) not found in snapshot.`);
  }

  findFormButton(snapshot: string, label: string): string {
    const lines = snapshot.split('\n');
    let insideForm = false;
    for (const line of lines) {
      if (line.includes('form')) insideForm = true;
      if (insideForm && line.includes('button') && line.includes(`"${label}"`)) {
        const m = line.match(/uid=([^\s]+)/);
        if (m) return m[1];
      }
    }
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].includes('button') && lines[i].includes(`"${label}"`)) {
        const m = lines[i].match(/uid=([^\s]+)/);
        if (m) return m[1];
      }
    }
    throw new Error(`Form submit button matching "${label}" not found.`);
  }

  hasText(snapshot: string, text: string | RegExp): boolean {
    return typeof text === 'string' ? snapshot.includes(text) : text.test(snapshot);
  }
}

export function registerSignalCleanup(onSignal: (signal: NodeJS.Signals) => void): () => void {
  let handled = false;
  const onSigInt = () => {
    if (handled) return;
    handled = true;
    onSignal('SIGINT');
  };
  const onSigTerm = () => {
    if (handled) return;
    handled = true;
    onSignal('SIGTERM');
  };
  process.once('SIGINT', onSigInt);
  process.once('SIGTERM', onSigTerm);
  return () => {
    process.off('SIGINT', onSigInt);
    process.off('SIGTERM', onSigTerm);
  };
}
