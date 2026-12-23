// Test dymny buildu przeglądarkowego w prawdziwej przeglądarce (bez Electrona):
// Boot -> Menu -> City bez błędów w konsoli, a zapis dyżuru przetrwa przeładowanie strony.
//   npm run smoke:web                      (build + lokalny serwer)
//   node scripts/web-smoke.js <adres>      (sprawdzenie opublikowanej strony)
// Wymaga zainstalowanego Chrome; inna przeglądarka: BROWSER_CHANNEL=msedge.
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

const TIMEOUT_MS = 60_000;
let url = process.argv[2];
let server = null;
if (!url) {
  await build({ mode: 'web', logLevel: 'warn' });
  server = await preview({ mode: 'web', preview: { port: 4173, strictPort: false } });
  url = server.resolvedUrls.local[0];
}

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.setDefaultTimeout(TIMEOUT_MS);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  page.on('dialog', (d) => d.accept()); // potwierdzenie wyjścia z dyżuru

  const active = (key) => page.waitForFunction((k) => window.__game?.scene.isActive(k), key);
  const step = (msg) => console.log(`[web] ${msg}`);

  // ?debug=1 udostępnia window.__game.
  await page.goto(`${url}?debug=1`);
  await active('Menu');
  if (await page.evaluate(() => 'nexus' in window)) throw new Error('to nie jest przeglądarka');
  step('Boot -> Menu');

  await page.evaluate(() =>
    window.__game.scene.getScene('Menu').activate({ id: 'shifts', enabled: true }),
  );
  await active('ShiftSelect');
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter', { delay: 50 });
  await active('Briefing');
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter', { delay: 50 });
  await page.waitForFunction(
    () => window.__game.scene.isActive('City') && !!window.__game.scene.getScene('City').world,
  );
  await page.waitForTimeout(2000);
  step('Menu -> City');

  // Samouczek nie zapisuje dyżuru, więc zapis sprawdzamy na drugim uruchomieniu (po jego pominięciu).
  const skip = page.locator('.tutorial__skip');
  if (await skip.isVisible()) await skip.click();
  await page.locator('.btn--menu').click();
  await active('Menu');
  await page.evaluate(() =>
    window.__game.scene.getScene('Menu').scene.start('City', { shiftId: '02-rutyna' }),
  );
  await page.waitForFunction(
    () => window.__game.scene.isActive('City') && !!window.__game.scene.getScene('City').world,
  );
  await page.waitForTimeout(2000);
  await page.locator('.btn--menu').click();
  await active('Menu');
  await page.waitForFunction(() => localStorage.getItem('nexus.shiftSave') !== null);
  await page.reload();
  await active('Menu');
  const kind = await page.evaluate(() => window.__game.scene.getScene('Menu').target?.kind);
  if (kind !== 'resume') throw new Error(`po przeładowaniu brak "Kontynuuj" z zapisem (${kind})`);
  step('zapis dyżuru przetrwał przeładowanie strony');
  if (await page.locator('.crash').count()) throw new Error('pojawił się ekran awarii');
  if (errors.length) throw new Error(`błędy w konsoli:\n${errors.join('\n')}`);
  step('OK, konsola bez błędów');
} catch (err) {
  console.error(`[web] BŁĄD: ${err.message}`);
  if (errors.length) console.error(errors.join('\n'));
  code = 1;
} finally {
  await browser.close();
  await server?.close();
}
process.exit(code);
