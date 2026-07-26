"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveWhisperCli = resolveWhisperCli;
exports.ensureWhisperCli = ensureWhisperCli;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_util_1 = require("node:util");
const paths_1 = require("./paths");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
// Bundled binaries take priority. They are statically linked and require nothing
// on the user's machine. System paths are only fallbacks for development.
const FALLBACK_SEARCH_PATHS = [
    '/opt/homebrew/bin/whisper-cli',
    '/usr/local/bin/whisper-cli',
    '/opt/local/bin/whisper-cli',
    '/usr/bin/whisper-cli'
];
let cachedPath = null;
function bundledWhisperCli() {
    try {
        const p = (0, paths_1.assetPath)('whisper/whisper-cli');
        if (!(0, node_fs_1.existsSync)(p))
            return null;
        try {
            const st = (0, node_fs_1.statSync)(p);
            if (!(st.mode & 0o111))
                (0, node_fs_1.chmodSync)(p, 0o755);
        }
        catch {
            // ignore
        }
        return p;
    }
    catch {
        return null;
    }
}
async function tryUserShellPath() {
    // macOS apps launched via Finder/Dock get a minimal PATH. Resolve from the user's login shell.
    const shell = process.env.SHELL || '/bin/zsh';
    try {
        const { stdout } = await execFileAsync(shell, ['-ilc', 'command -v whisper-cli || true'], {
            timeout: 4000
        });
        const p = stdout.trim();
        if (p && (0, node_fs_1.existsSync)(p))
            return p;
    }
    catch {
        // ignore
    }
    return null;
}
async function resolveWhisperCli() {
    if (cachedPath)
        return cachedPath;
    const bundled = bundledWhisperCli();
    if (bundled) {
        cachedPath = bundled;
        return bundled;
    }
    for (const p of FALLBACK_SEARCH_PATHS) {
        if ((0, node_fs_1.existsSync)(p)) {
            cachedPath = p;
            return p;
        }
    }
    const fromShell = await tryUserShellPath();
    if (fromShell) {
        cachedPath = fromShell;
        return fromShell;
    }
    return 'whisper-cli';
}
async function ensureWhisperCli() {
    const path = await resolveWhisperCli();
    return new Promise((resolve) => {
        const child = (0, node_child_process_1.spawn)(path, ['--help']);
        let resolved = false;
        const finish = (result) => {
            if (resolved)
                return;
            resolved = true;
            resolve(result);
        };
        child.on('error', (err) => finish({ available: false, path, error: err.message }));
        child.on('close', (code) => finish({ available: code === 0, path, error: code === 0 ? undefined : `exit ${code}` }));
        setTimeout(() => {
            if (!resolved) {
                try {
                    child.kill('SIGKILL');
                }
                catch {
                    // ignore
                }
                finish({ available: false, path, error: 'timeout' });
            }
        }, 5000);
    });
}
