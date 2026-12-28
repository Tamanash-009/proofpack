// ProofPack end-to-end audit. Drives the real production build in Chrome.
// No mocks: every assertion reads the rendered page, IndexedDB, or a downloaded file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import JSZip from 'jszip';

const ROOT = path.resolve('.');
const PORT = 4319;
const BASE = `http://127.0.0.1:${PORT}`;
const DL = path.join(ROOT, '.qa-downloads');
const SHOTS = path.join(ROOT, 'screenshots');
const results = [];
const consoleErrors = [];
const requests = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || '');
  } catch (err) {
    record(name, false, err.message);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function textOf(page, selector) {
  return page.$eval(selector, (el) => el.textContent.trim()).catch(() => null);
}

async function clickText(page, selector, text) {
  const handles = await page.$$(selector);
  for (const h of handles) {
    const t = await h.evaluate((el) => (el.textContent || '').trim());
    if (t === text || t.includes(text)) {
      await h.click();
      return;
    }
  }
  throw new Error(`No ${selector} matching "${text}"`);
}

async function clickInCard(page, index, text) {
  const cards = await page.$$('.claim');
  if (!cards[index]) throw new Error(`claim ${index} not present`);
  const btns = await cards[index].$$('button');
  for (const b of btns) {
    const t = await b.evaluate((el) => (el.textContent || '').trim());
    if (t.includes(text)) { await b.click(); return; }
  }
  throw new Error(`no button "${text}" in claim ${index}`);
}

async function shot(page, name) {
  await page.addStyleTag({ content: '.toasts{display:none !important} .topbar{position:static !important}' });
  await new Promise((r) => setTimeout(r, 150));
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true });
}

async function claims(page) {
  return page.$$eval('.claim', (els) =>
    els.map((el) => ({
      text: el.querySelector('.claim-text')?.textContent?.trim() || '',
      badges: Array.from(el.querySelectorAll('.badge')).map((b) => b.textContent.trim()),
      gaps: Array.from(el.querySelectorAll('.gaps li')).map((li) => li.textContent.trim()),
    }))
  );
}

async function waitForFile(dir, predicate, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const files = fs.readdirSync(dir).filter((f) => !f.endsWith('.crdownload'));
    const hit = files.find(predicate);
    if (hit) {
      const p = path.join(dir, hit);
      const size = fs.statSync(p).size;
      if (size > 0) {
        await new Promise((r) => setTimeout(r, 250));
        return p;
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for a download in ${dir}`);
}

const server = spawn('node', ['scripts/serve.mjs', String(PORT), 'out'], { stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('server did not start')), 10000);
  server.stdout.on('data', (d) => {
    if (String(d).includes('ProofPack static server')) { clearTimeout(timer); resolve(); }
  });
  server.stderr.on('data', (d) => process.stderr.write(String(d)));
});

fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.PROOFPACK_CHROME_PATH || '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', ...(process.env.PROOFPACK_HEADLESS_SHELL === '1' ? ['--no-zygote', '--single-process'] : [])],
});

const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
page.on('request', (r) => requests.push(r.url()));
const cdp = await page.createCDPSession();
await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });

try {
  // ---------- 1. boot + empty state ----------
  await check('App boots to the empty dashboard', async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#empty-title', { timeout: 10000 });
    const h1 = await textOf(page, 'h1');
    assert(/Claims are cheap/.test(h1), `unexpected h1: ${h1}`);
    return 'empty state rendered';
  });

  await check('CSP meta tag is present and blocks external connections', async () => {
    const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', (m) => m.getAttribute('content'));
    assert(/connect-src 'self'/.test(csp), 'connect-src not restricted');
    assert(/object-src 'none'/.test(csp), 'object-src not locked');
    return csp.slice(0, 48) + '…';
  });

  await shot(page, '01-dashboard-empty.png');

  // ---------- 2. create project ----------
  await check('Create a project from the dashboard', async () => {
    await clickText(page, 'button', 'New project');
    await page.waitForSelector('#np-name');
    await page.type('#np-name', 'Orbit Notes');
    await page.type('#np-tagline', 'Offline-first note capture for field researchers');
    await page.type('#np-role', 'Solo build');
    await page.type('#np-timeframe', 'Nov 2026');
    await page.type('#np-repo', 'https://github.com/example/orbit-notes');
    await clickText(page, 'button', 'Create project');
    await page.waitForSelector('#claim-text', { timeout: 10000 });
    const h1 = await textOf(page, 'h1');
    assert(h1 === 'Orbit Notes', `project header was ${h1}`);
    return 'project view opened';
  });

  // ---------- 3. claims ----------
  await check('Add three claims', async () => {
    const add = async (text) => {
      await page.click('#claim-text', { clickCount: 3 });
      await page.type('#claim-text', text);
      await clickText(page, 'button', 'Add claim');
      await new Promise((r) => setTimeout(r, 350));
    };
    await add('Cut cold start from 900ms to 240ms by moving note parsing into a worker.');
    await add('Replaced weekly sync calls with a shared field log.');
    await add('Survives 1,200 concurrent note edits without losing a write.');
    const c = await claims(page);
    assert(c.length === 3, `expected 3 claims, got ${c.length}`);
    return `${c.length} claims listed`;
  });

  await check('A claim with no evidence is flagged Missing proof', async () => {
    const c = await claims(page);
    const third = c.find((x) => x.text.includes('1,200 concurrent'));
    assert(third, 'third claim not found');
    assert(third.badges.includes('Missing proof'), `badges: ${third.badges.join(',')}`);
    assert(third.gaps.some((g) => /No evidence attached/i.test(g)), `gaps: ${third.gaps.join(' | ')}`);
    return 'Missing proof badge + gap';
  });

  await check('A claim stating a number is flagged for a missing test report', async () => {
    const c = await claims(page);
    const first = c.find((x) => x.text.includes('900ms'));
    assert(first.gaps.some((g) => /states a number/i.test(g)), `gaps: ${first.gaps.join(' | ')}`);
    return 'metric gap raised';
  });

  // ---------- 4. evidence ----------
  const projectHash = await page.evaluate(() => location.hash);

  await check('Attach a screenshot to the first claim', async () => {
    await clickInCard(page, 0, 'Attach evidence');
    await page.waitForSelector('#evidence-form');
    const input = await page.$('#ev-file');
    await input.uploadFile(path.join(ROOT, 'tests/fixtures/capture.png'));
    await page.waitForFunction(() => document.querySelector('#evidence-form').textContent.includes('capture.png'));
    await page.click('button[form="evidence-form"]');
    await page.waitForFunction(() => !document.querySelector('#evidence-form'), { timeout: 8000 });
    const c = await claims(page);
    assert(c[0].badges.includes('Proven'), `badges after screenshot: ${c[0].badges.join(',')}`);
    return 'claim 1 is Proven';
  });

  await check('A test-report link clears the metric gap', async () => {
    await clickInCard(page, 0, 'Attach evidence');
    await page.waitForSelector('#evidence-form');
    await clickText(page, '#evidence-form button[role="radio"]', 'Link');
    await page.waitForSelector('#ev-url');
    await page.type('#ev-url', 'https://example.com/orbit-notes/benchmarks');
    await page.select('#ev-kind', 'Test report');
    await page.type('#ev-title', 'Cold start benchmark log');
    await page.click('button[form="evidence-form"]');
    await page.waitForFunction(() => !document.querySelector('#evidence-form'), { timeout: 8000 });
    const c = await claims(page);
    assert(!c[0].gaps.some((g) => /states a number/i.test(g)), `metric gap still present: ${c[0].gaps.join(' | ')}`);
    return 'metric gap cleared';
  });

  await check('"Mark all checked" records the author check', async () => {
    await clickText(page, '.claim button', 'Mark all checked');
    await new Promise((r) => setTimeout(r, 500));
    const c = await claims(page);
    assert(c[0].gaps.length === 0, `gaps remain: ${c[0].gaps.join(' | ')}`);
    return 'no gaps left on claim 1';
  });

  await check('A note-only claim is flagged as Thin proof', async () => {
    await clickInCard(page, 1, 'Attach evidence');
    await page.waitForSelector('#evidence-form');
    await clickText(page, '#evidence-form button[role="radio"]', 'Note');
    await page.type('#ev-note', 'Ran the log for three weeks with two researchers.');
    await page.click('button[form="evidence-form"]');
    await page.waitForFunction(() => !document.querySelector('#evidence-form'), { timeout: 8000 });
    const c = await claims(page);
    assert(c[1].badges.includes('Thin proof'), `badges: ${c[1].badges.join(',')}`);
    assert(c[1].gaps.some((g) => /Only a written note/i.test(g)), `gaps: ${c[1].gaps.join(' | ')}`);
    return 'Thin proof badge + note gap';
  });

  await check('An unsupported file type is refused with a readable error', async () => {
    await clickInCard(page, 2, 'Attach evidence');
    await page.waitForSelector('#evidence-form');
    const input = await page.$('#ev-file');
    await input.uploadFile(path.join(ROOT, 'tests/fixtures/bad.exe'));
    await page.waitForSelector('#evidence-form .err');
    const err = await textOf(page, '#evidence-form .err');
    assert(/Accepted:/.test(err), `unexpected error text: ${err}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#evidence-form'));
    return err.slice(0, 60) + '…';
  });

  await shot(page, '02-project-claims.png');

  await check('Readiness score reflects proven / thin / missing', async () => {
    const num = await textOf(page, '.big-num');
    const counts = await page.$eval('.counts', (el) => el.textContent.replace(/\s+/g, ' ').trim());
    assert(num.replace(/\s/g, '').startsWith('50/100'), `readiness showed ${num}`);
    assert(/1 proven/.test(counts) && /1 thin/.test(counts) && /1 missing/.test(counts), `counts: ${counts}`);
    return `${num.replace(/\s+/g, ' ')} · ${counts}`;
  });

  await check('Report preview renders the Markdown that will be exported', async () => {
    await clickText(page, 'button', 'Preview report');
    await page.waitForSelector('pre.report');
    const text = await textOf(page, 'pre.report');
    assert(text.includes('# Evidence pack — Orbit Notes'), 'missing title');
    assert(text.includes('**Status:** Proven'), 'missing status');
    assert(text.includes('## What this pack does not claim'), 'missing honesty section');
    await clickText(page, 'button', 'Hide report');
    return `${text.length} chars`;
  });

  // ---------- 5. exports ----------
  let mdPath = null;
  await check('Markdown export downloads a real file', async () => {
    await clickText(page, 'button', 'Export Markdown');
    mdPath = await waitForFile(DL, (f) => f.endsWith('.md'));
    const md = fs.readFileSync(mdPath, 'utf8');
    assert(md.includes('# Evidence pack — Orbit Notes'), 'title missing');
    assert(md.includes('Cut cold start from 900ms to 240ms'), 'claim text missing');
    assert(/format checked only, not fetched/.test(md), 'link honesty line missing');
    return path.basename(mdPath);
  });

  let zipPath = null;
  await check('ZIP export contains report, manifest, README and the evidence file', async () => {
    await clickText(page, 'button', 'Export ZIP pack');
    zipPath = await waitForFile(DL, (f) => f.endsWith('.zip'));
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const names = Object.keys(zip.files);
    assert(names.includes('report.md'), 'report.md missing');
    assert(names.includes('manifest.json'), 'manifest.json missing');
    assert(names.includes('README.txt'), 'README.txt missing');
    const evName = names.find((n) => n.startsWith('evidence/') && n.endsWith('.png'));
    assert(evName, `no evidence file in zip: ${names.join(',')}`);
    return `${names.length} entries`;
  });

  await check('ZIP hashes match the bytes actually inside the ZIP', async () => {
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
    const withHash = manifest.evidence.filter((e) => e.sha256);
    assert(withHash.length === 1, `expected 1 hashed file, got ${withHash.length}`);
    const entry = withHash[0];
    const bytes = await zip.file(entry.storedPath).async('nodebuffer');
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    assert(digest === entry.sha256, `hash mismatch: manifest ${entry.sha256} vs actual ${digest}`);
    assert(manifest.summary.claims === 3, 'manifest claim count wrong');
    return `sha256 ${digest.slice(0, 12)}… verified`;
  });

  // ---------- 6. persistence ----------
  await check('Data survives a reload (IndexedDB)', async () => {
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('.claim', { timeout: 10000 });
    const c = await claims(page);
    assert(c.length === 3, `expected 3 claims after reload, got ${c.length}`);
    assert(c[0].badges.includes('Proven'), 'claim 1 lost its evidence');
    return '3 claims restored';
  });

  // ---------- 7. PWA ----------
  await check('Manifest is served and installable', async () => {
    const manifest = await page.evaluate(async () => {
      const r = await fetch('/manifest.webmanifest');
      return { status: r.status, body: await r.json() };
    });
    assert(manifest.status === 200, `manifest status ${manifest.status}`);
    assert(manifest.body.display === 'standalone', 'display is not standalone');
    assert(manifest.body.icons.length >= 3, 'missing icons');
    const iconStatus = await page.evaluate(async () => (await fetch('/icons/icon-192.png')).status);
    assert(iconStatus === 200, 'icon not served');
    return `${manifest.body.icons.length} icons, ${manifest.body.display}`;
  });

  await check('Service worker registers and takes control', async () => {
    const state = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return { scope: reg.scope, active: Boolean(reg.active), controller: Boolean(navigator.serviceWorker.controller) };
    });
    assert(state.active, 'no active service worker');
    return `scope ${state.scope}, controller ${state.controller}`;
  });

  await check('App still opens with the network switched off', async () => {
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('.claim', { timeout: 10000 });
    await page.setOfflineMode(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1', { timeout: 15000 });
    const h1 = await textOf(page, 'h1');
    assert(h1 === 'Orbit Notes', `offline render showed ${h1}`);
    await shot(page, '03-offline-reload.png');
    await page.setOfflineMode(false);
    return 'rendered offline from cache';
  });

  // ---------- 8. mobile ----------
  await check('Mobile layout has no horizontal overflow', async () => {
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/${projectHash}`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.claim', { timeout: 10000 });
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      bodyScroll: document.body.scrollWidth,
    }));
    assert(metrics.scrollWidth <= metrics.innerWidth + 1, `page is ${metrics.scrollWidth}px wide in a ${metrics.innerWidth}px viewport`);
    await shot(page, '04-mobile-project.png');
    return `${metrics.scrollWidth}px / ${metrics.innerWidth}px`;
  });

  await check('Mobile dashboard has no horizontal overflow', async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.pcard', { timeout: 10000 });
    const metrics = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
    assert(metrics.scrollWidth <= metrics.innerWidth + 1, `page is ${metrics.scrollWidth}px wide in a ${metrics.innerWidth}px viewport`);
    await shot(page, '05-mobile-dashboard.png');
    return `${metrics.scrollWidth}px / ${metrics.innerWidth}px`;
  });

  // ---------- 9. accessibility ----------
  const axeSource = fs.readFileSync(path.join(ROOT, 'node_modules/axe-core/axe.min.js'), 'utf8');
  async function runAxe(label) {
    await page.addScriptTag({ content: axeSource });
    const res = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help }));
    });
    assert(res.length === 0, `${label}: ${res.map((v) => `${v.id} (${v.impact}, ${v.nodes} nodes)`).join('; ')}`);
    return 'no WCAG A/AA violations';
  }

  await check('Accessibility: dashboard', async () => {
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.pcard');
    return runAxe('dashboard');
  });

  await check('Accessibility: project view', async () => {
    await page.goto(`${BASE}/${projectHash}`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.claim');
    return runAxe('project');
  });

  await check('Keyboard: skip link and first control are focusable', async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => ({ text: document.activeElement?.textContent?.trim(), tag: document.activeElement?.tagName }));
    assert(/Skip to content/i.test(first.text || ''), `first tab stop was ${first.tag}: ${first.text}`);
    await page.keyboard.press('Tab');
    const second = await page.evaluate(() => document.activeElement?.textContent?.trim());
    assert(second, 'second tab stop empty');
    return `first stop "${first.text}", second "${second.slice(0, 24)}"`;
  });

  // ---------- 10. privacy ----------
  await check('No request leaves the origin during the whole session', async () => {
    const external = requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:'));
    assert(external.length === 0, `external requests: ${external.slice(0, 5).join(', ')}`);
    return `${requests.length} requests, all same-origin`;
  });

  // ---------- 11. backup + error states ----------
  let backupPath = null;
  await check('Backup export produces a restorable JSON file', async () => {
    await clickText(page, 'button', 'Export backup');
    backupPath = await waitForFile(DL, (f) => f.startsWith('proofpack-backup') && f.endsWith('.json'));
    const data = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(data.format === 'proofpack-backup', 'wrong format marker');
    assert(data.projects.length === 1, `expected 1 project, got ${data.projects.length}`);
    assert(data.files.length >= 1, 'no evidence files in backup');
    return `${data.projects.length} project, ${data.files.length} file`;
  });

  await check('Importing a non-backup file fails with a clear message', async () => {
    fs.writeFileSync(path.join(ROOT, 'tests/fixtures/not-a-backup.json'), '{"hello":"world"}');
    const inputs = await page.$$('input[type="file"][accept*="json"]');
    await inputs[0].uploadFile(path.join(ROOT, 'tests/fixtures/not-a-backup.json'));
    await page.waitForSelector('.toast.err', { timeout: 8000 });
    const msg = await textOf(page, '.toast.err');
    assert(/not a ProofPack backup/i.test(msg), `toast said: ${msg}`);
    return msg.slice(0, 70) + '…';
  });

  // Read back only fixtures generated by this browser. No external account data.
  async function backupState() {
    return page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('proofpack', 1);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      try {
        const get = (store) => new Promise((resolve, reject) => {
          const r = db.transaction(store, 'readonly').objectStore(store).getAll();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const projects = await get('projects');
        const files = await get('files');
        const hashes = await Promise.all(files.map(async (f) => ({
          id: f.id,
          hash: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await f.blob.arrayBuffer()))).map((x) => x.toString(16).padStart(2, '0')).join('')
        })));
        return { projects, files: hashes };
      } finally { db.close(); }
    });
  }
  await check('Backup restore creates a separate copy with identical evidence bytes', async () => {
    assert(backupPath, 'backup was not exported');
    const before = await backupState();
    const input = await page.$('input[type="file"][accept*="json"]');
    await input.uploadFile(backupPath);
    await page.waitForFunction(() => document.querySelectorAll('.pcard').length === 2, { timeout: 10000 });
    const after = await backupState();
    assert(after.projects.length === 2 && after.files.length === 2, 'expected a distinct project and file copy');
    assert(after.projects.some((p) => p.id === before.projects[0].id), 'original project no longer exists');
    const imported = after.projects.find((p) => p.id !== before.projects[0].id);
    assert(imported && imported.claims.length === before.projects[0].claims.length, 'imported claims missing');
    const sourceFile = before.files[0];
    const newFile = after.files.find((f) => f.id !== sourceFile.id);
    assert(newFile && newFile.hash === sourceFile.hash, 'restored evidence differs');
    assert(imported.claims.some((c) => c.evidence.some((e) => e.fileId === newFile.id)), 'imported evidence does not reference the copied file');
    return '2 distinct projects, matching SHA-256, original unchanged';
  });

  await check('Backup URLs and invalid nested records are rejected without writes or requests', async () => {
    const before = await backupState();
    const attacked = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    attacked.files[0].dataUrl = BASE + '/untrusted-backup-network-probe';
    const bad = path.join(DL, 'malformed-restore.json');
    fs.writeFileSync(bad, JSON.stringify(attacked));
    const input = await page.$('input[type="file"][accept*="json"]');
    await input.uploadFile(bad);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.toast.err')).some((el) => /records or embedded files are invalid/.test(el.textContent || '')), { timeout: 10000 });
    const after = await backupState();
    assert(JSON.stringify(before) === JSON.stringify(after), 'invalid backup altered stored data');
    assert(!requests.some((u) => u.includes('/untrusted-backup-network-probe')), 'network probe was attempted');
    return 'invalid input rejected, no data changed, no request';
  });

  await check('Unknown project id shows a real not-found state', async () => {
    await page.goto(`${BASE}/#/p/prj_does_not_exist`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('h1', { timeout: 8000 });
    const h1 = await textOf(page, 'h1');
    assert(/not on this device/i.test(h1), `h1 was ${h1}`);
    return h1;
  });

  await page.goto(`${BASE}/${projectHash}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.claim');
  await shot(page, '06-desktop-project.png');

  await check('No uncaught console errors during the run', async () => {
    const real = consoleErrors.filter((e) => !/favicon|Download the React DevTools/i.test(e));
    assert(real.length === 0, real.slice(0, 3).join(' | '));
    return 'clean console';
  });
} catch (err) {
  record('audit crashed', false, err.message);
} finally {
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  fs.writeFileSync(path.join(ROOT, 'qa-results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), passed, failed, results, consoleErrors }, null, 2));
  console.log(`\n${passed} passed, ${failed} failed`);
  await browser.close();
  server.kill();
  process.exit(failed === 0 ? 0 : 1);
}
