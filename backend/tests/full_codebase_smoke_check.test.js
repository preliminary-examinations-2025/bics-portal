/**
 * Deep Codebase Integrity & Smoke Verification Suite
 * Prevents syntax errors, async-inside-sync callbacks, missing module exports,
 * broken relative imports, or router-mount crashes from reaching Render production.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

function walkFiles(dir, exts, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || entry.name === '.user_uploaded') {
            continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(full, exts, out);
        } else if (exts.some(ext => entry.name.endsWith(ext))) {
            out.push(full);
        }
    }
    return out;
}

function resolveRelativeImport(fromFile, spec) {
    const base = path.resolve(path.dirname(fromFile), spec);
    const candidates = [
        base,
        `${base}.js`,
        `${base}.jsx`,
        `${base}.mjs`,
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.js'),
        path.join(base, 'index.jsx')
    ];
    return candidates.find(p => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

async function runAudit() {
    console.log('==================================================================');
    console.log('🔎 RUNNING FULL CODEBASE SYNTAX, BOOT & IMPORT AUDIT');
    console.log('==================================================================');

    // 1. Strict Node syntax check on every single backend .js file (including scripts & tests)
    const backendJsFiles = walkFiles(BACKEND_DIR, ['.js', '.mjs']);
    let checkedCount = 0;
    for (const file of backendJsFiles) {
        execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
        checkedCount++;
    }
    console.log(`✅ [1/5] Node --check passed cleanly for all ${checkedCount} backend JS files.`);

    // 2. Real Node.js module loading audit (server.js + config, models, middleware, utils, services, workers, routes)
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    const app = require('../server');
    assert.ok(app && typeof app.use === 'function', 'server.js must export an Express application');

    const runtimeFolders = ['config', 'models', 'middleware', 'utils', 'services', 'workers', 'routes'].map(d => `${path.sep}${d}${path.sep}`);
    const moduleFiles = backendJsFiles.filter(f =>
        runtimeFolders.some(folder => f.includes(folder))
    );
    let requiredModulesCount = 0;
    for (const f of moduleFiles) {
        const loaded = require(f);
        assert.notStrictEqual(loaded, undefined, `Module exported undefined: ${f}`);
        requiredModulesCount++;
    }
    console.log(`✅ [2/5] Server boot & runtime module load passed (${requiredModulesCount} modules + server.js loaded cleanly).`);

    // 3. Destructured local require() symbol verification across all runtime backend files
    const reqDestructRegex = /(?:const|let|var)\s*\{([^}]+)\}\s*=\s*require\(['"](\.[^'"]+)['"]\)/g;
    let verifiedSymbols = 0;
    for (const f of [path.join(BACKEND_DIR, 'server.js'), ...moduleFiles]) {
        const src = fs.readFileSync(f, 'utf8');
        let match;
        while ((match = reqDestructRegex.exec(src)) !== null) {
            const rawNames = match[1].split(',').map(s => s.trim().split(':')[0].split('=')[0].trim()).filter(Boolean);
            const relSpec = match[2];
            const resolved = resolveRelativeImport(f, relSpec);
            assert.ok(resolved, `Unresolved backend relative require "${relSpec}" in ${f}`);
            const mod = require(resolved);
            for (const sym of rawNames) {
                if (sym.startsWith('...')) continue;
                assert.notStrictEqual(mod[sym], undefined, `Missing backend export "${sym}" required from "${relSpec}" in ${f}`);
                verifiedSymbols++;
            }
        }
    }
    console.log(`✅ [3/5] Verified ${verifiedSymbols} destructured backend module exports across all runtime files.`);

    // 4. Verify critical Express routers are mounted on server.js
    const mountedPatterns = (app._router?.stack || [])
        .map(l => String(l.regexp || ''))
        .join('\n');

    const expectedMounts = [
        '/api/courses',
        '/api/admin/courses',
        '/api/results',
        '/api/admin/results',
        '/api/transcripts',
        '/api/admin/transcripts',
        '/api/re-ese',
        '/api/admin/re-ese',
        '/api/admin/marks-ledger'
    ];
    for (const mount of expectedMounts) {
        const escaped = mount.replace(/\//g, '\\/');
        assert.ok(mountedPatterns.includes(escaped) || mountedPatterns.includes(mount), `Missing Express router mount: ${mount}`);
    }
    console.log(`✅ [4/5] All ${expectedMounts.length} critical API router mounts verified on server.js.`);

    // 5. Static relative import & named export verification across frontend/src (.js / .jsx)
    const frontendSrcFiles = walkFiles(path.join(FRONTEND_DIR, 'src'), ['.js', '.jsx']);
    const importRegex = /^\s*import\s+([\w*\s{},]+)\s+from\s+['"](\.[^'"]+)['"]/gm;
    let importCount = 0;
    const fileContentCache = new Map();
    const readCached = (p) => {
        if (!fileContentCache.has(p)) fileContentCache.set(p, fs.readFileSync(p, 'utf8'));
        return fileContentCache.get(p);
    };

    for (const f of frontendSrcFiles) {
        const src = readCached(f);
        let match;
        while ((match = importRegex.exec(src)) !== null) {
            const clause = match[1];
            const relSpec = match[2];
            const resolved = resolveRelativeImport(f, relSpec);
            assert.ok(resolved, `Unresolved relative frontend import "${relSpec}" in ${f}`);
            importCount++;

            // Verify any { NamedA, NamedB } exports exist in the target file if target is JS/JSX
            const namedMatch = clause.match(/\{([^}]+)\}/);
            if (namedMatch && (resolved.endsWith('.js') || resolved.endsWith('.jsx'))) {
                const targetSrc = readCached(resolved);
                const syms = namedMatch[1].split(',').map(s => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
                for (const sym of syms) {
                    const hasExport =
                        new RegExp(`export\\s+(?:const|let|var|function|async\\s+function|class)\\s+${sym}\\b`).test(targetSrc) ||
                        new RegExp(`export\\s*\\{[^}]*\\b${sym}\\b[^}]*\\}`).test(targetSrc);
                    assert.ok(hasExport, `Missing named export "${sym}" imported from "${relSpec}" in ${f}`);
                }
            }
        }
    }
    console.log(`✅ [5/5] Verified ${importCount} relative imports & named exports across ${frontendSrcFiles.length} frontend source files.`);

    process.env.NODE_ENV = prevNodeEnv;
    console.log('==================================================================');
    console.log('🎉 FULL CODEBASE SMOKE & INTEGRITY AUDIT PASSED 100%!');
    console.log('==================================================================');
    process.exit(0);
}

runAudit().catch(err => {
    console.error('❌ CODEBASE INTEGRITY AUDIT FAILED:', err);
    process.exit(1);
});
