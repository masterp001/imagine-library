// Smoke test for the packaged desktop app (run in CI after electron-builder).
// Launches the unpacked build, checks the preload bridge and the Grok sign-in UI,
// and opens the sign-in window. Prints SMOKE lines; exits 1 on failure.
const path = require('node:path');
const fs = require('node:fs');
const { _electron } = require('playwright-core');

const dir = path.join(__dirname, '..', 'release');
const unpacked = fs.readdirSync(dir).find((d) => /-unpacked$/.test(d));
const exe = fs.readdirSync(path.join(dir, unpacked)).find((f) => /^Imagine Library(\.exe)?$/.test(f) || f === 'imagine-library');
const log = (...a) => console.log('SMOKE', ...a);

(async () => {
  let fail = 0;
  const check = (ok, what, extra = '') => {
    log(ok ? 'PASS' : 'FAIL', what, extra);
    if (!ok) fail++;
  };
  log('launch', path.join(dir, unpacked, exe));
  const app = await _electron.launch({ executablePath: path.join(dir, unpacked, exe), args: process.platform === 'linux' ? ['--no-sandbox'] : [], timeout: 90_000 });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2500);
  log('url', page.url());
  const bridge = await page.evaluate(() => typeof window.imagineDesktop);
  check(bridge === 'object', 'preload bridge window.imagineDesktop', bridge);
  if (bridge === 'object') log('info', JSON.stringify(await page.evaluate(() => window.imagineDesktop.info())));
  await page.setViewportSize?.({ width: 1400, height: 900 }).catch(() => {});
  check((await page.getByRole('button', { name: /Sign in to Grok/ }).count()) > 0, 'rail button "Sign in to Grok"');
  await page.getByRole('button', { name: 'Offline', exact: true }).click();
  await page.waitForTimeout(800);
  check((await page.getByText('Grok account', { exact: true }).count()) > 0, 'Offline tab: "Grok account" card');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.waitForTimeout(800);
  check((await page.getByText('Live sync with Grok').count()) > 0, 'Import tab: live sync card');
  // Open the sign-in window
  const winP = app.waitForEvent('window', { timeout: 30_000 }).catch(() => null);
  await page.getByRole('button', { name: /Sign in to Grok/ }).first().click();
  const login = await winP;
  let url = '';
  if (login) {
    await login.waitForLoadState('domcontentloaded', { timeout: 30_000 }).catch(() => {});
    url = login.url();
  }
  check(!!login && /grok\.com/.test(url), 'sign-in window opens grok.com', url);
  const shot = path.join(dir, 'smoke.png');
  await page.screenshot({ path: shot }).catch(() => {});
  await app.close().catch(() => {});
  log(fail ? `RESULT ${fail} failed` : 'RESULT all passed');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  log('ERROR', e && e.stack ? e.stack : String(e));
  process.exit(1);
});
