// Real-browser proof that a redirect target receives nothing. Local listeners only.
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from '@playwright/test';
import { createBoundary } from './boundary.mjs';

const listen = handler => new Promise(resolve => { const server = http.createServer(handler).listen(0, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` })); });
let reached = 0;
const target = await listen((request, response) => { reached += 1; response.setHeader('Access-Control-Allow-Origin', '*'); response.end('reached'); });
const source = await listen((request, response) => {
  if (request.url === '/page') { response.setHeader('Content-Type', 'text/html'); return response.end('<!doctype html><title>ok</title>'); }
  const status = Number(request.url.slice(1));
  response.writeHead(status, { Location: `${target.origin}/secret` });
  return response.end();
});
const browser = await chromium.launch();
try {
  for (const guarded of [true, false]) {
    const context = await browser.newContext();
    const problems = []; const refused = [];
    if (guarded) await context.route('**/*', createBoundary({ judge: request => ({ allowed: request.url().startsWith(`${source.origin}/`), category: 'other host' }), onRefused: verdict => refused.push(verdict), onProblem: problem => problems.push(problem), onResponse: async () => {} }));
    const page = await context.newPage();
    await page.goto(`${source.origin}/page`);
    reached = 0;
    for (const status of [301, 302, 303, 307, 308]) {
      await page.evaluate(path => fetch(path, { method: 'POST', body: 'private' }).catch(() => {}), `/${status}`);
      const visit = await context.newPage();
      await visit.goto(`${source.origin}/${status}`).catch(() => {});
      await visit.close();
    }
    await page.evaluate(url => fetch(url).catch(() => {}), `${target.origin}/direct`);
    if (guarded) { assert.equal(reached, 0); assert.equal(problems.filter(problem => problem === 'redirect refused').length, 10); assert.equal(refused.length, 1); }
    // Control: without the boundary the same actions do reach the target.
    else assert.ok(reached > 0);
    console.log(`${guarded ? 'guarded' : 'control'}: target received ${reached} requests`);
    await context.close();
  }
} finally { await browser.close(); source.server.close(); target.server.close(); }
