/** Browser lifecycle regression; synthetic storage only, no signing or submission. */
import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const base = process.env.PREVIEW_URL || 'http://localhost:4317';
try {
  // Match src/index.tsx. createRoot would automatically batch the worker callback
  // and conceal a discarded history target in the installed extension.
  const receipt = await browser.newPage();
  await receipt.route('**/src/preview/index.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `
      import React from '/node_modules/.vite/deps/react.js';
      import ReactDOM from '/node_modules/.vite/deps/react-dom.js';
      import { useSubmittedTransaction } from '/src/app/hooks/useSubmittedTransaction.ts';
      let resolveHistory;
      const history = new Promise(resolve => { resolveHistory = resolve; });
      window.chrome = { runtime: {
        sendMessage: () => history,
        onMessage: { addListener() {}, removeListener() {} },
      }};
      function Harness() {
        const [view, setView] = React.useState('swap');
        const [tx, select] = React.useState(null);
        const { openSubmittedTransaction, loadingSubmission } = useSubmittedTransaction({
          view, setView, persistent: true, unlocked: true, requestActivity() {},
          setSelectedCompletedTx: select, setSelectedUnshieldOperation: () => {},
        });
        window.submit = () => Promise.resolve().then(() => openSubmittedTransaction('bridge'));
        window.deliver = () => resolveHistory({id:'bridge'});
        const content = loadingSubmission ? 'loading' : tx?.id ?? 'empty';
        return React.createElement('div', null, view + ':' + content);
      }
      ReactDOM.render(React.createElement(Harness), document.getElementById('preview-root'));
    `,
  }));
  await receipt.goto(base + '/preview');
  await expect(receipt.getByText('swap:empty')).toBeVisible();
  await receipt.evaluate(() => window.submit());
  await expect(receipt.getByText('txDetail:loading')).toBeVisible();
  await receipt.evaluate(() => window.deliver());
  await expect(receipt.getByText('txDetail:bridge')).toBeVisible();
  await receipt.close();
  console.log('Extension renderer: delayed submission opened transaction details');

  for (const wallet of ['privateKey', 'seedPhrase', 'ledger', 'trezor', 'bankr', 'impersonator', 'walletConnect']) {
    const scenarios = ['storage', 'focus', 'staged', 'staged-focus', 'unrelated-batch', 'already-resolved', 'popup', 'selection-changed'];
    if (wallet === 'walletConnect') scenarios.push('remote-signing');
    for (const scenario of scenarios) {
      const page = await browser.newPage();
      await page.route('**/src/preview/index.tsx*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `
          import React from '/node_modules/.vite/deps/react.js';
          import ReactDOMClient from '/node_modules/.vite/deps/react-dom_client.js';
          import { useResolvedTransactionNavigation } from '/src/app/hooks/useResolvedTransactionNavigation.ts';
          let pending = ${scenario === 'already-resolved' ? '[]' : "[{id:'a', accountType:'" + wallet + "'}]"};
          let flights = [];
          let crossDappBatch;
          const listeners = new Set();
          window.chrome = {storage: {local: {get: async keys => ({
            pendingTxRequests: pending, walletConnectSignerFlights: flights,
            crossDappBatch: keys.includes('crossDappBatch') ? crossDappBatch : undefined,
          })},
            onChanged: {addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn)}}};
          let select;
          window.qa = {
            remove(notify = true) {
              pending = [];
              const parent = ${scenario.startsWith('staged') ? "'a'" : scenario === 'unrelated-batch' ? "'b'" : 'null'};
              if (parent) crossDappBatch = {entries: [
                {txId: parent, source: {kind: 'eth_sendTransaction'}},
                {txId: 'revoke', source: {kind: 'walletGenerated', parentTxId: parent}},
              ]};
              if (notify) for (const fn of listeners) fn({pendingTxRequests:{}}, 'local'); },
            flights(value) {
              flights = value;
              for (const fn of listeners) fn({walletConnectSignerFlights:{}}, 'local');
            },
            focus() { window.dispatchEvent(new Event('focus')); },
            changeSelection() { select('b'); },
          };
          function Harness() {
            const [view, setView] = React.useState('Confirm');
            const [id, setId] = React.useState('a'); select = setId;
            useResolvedTransactionNavigation({enabled: ${scenario !== 'popup'} && view === 'Confirm', requestId: id,
              onStaged: batch => setView('Batch-' + batch.entries.length),
              onResolved: () => setView('Activity')});
            return React.createElement('div', null, view + ':' + id);
          }
          ReactDOMClient.createRoot(document.getElementById('preview-root')).render(React.createElement(Harness));
        `,
      }));
      await page.goto(base + '/preview');
      if (scenario === 'already-resolved') {
        await expect(page.getByText('Activity:a', {exact: true})).toBeVisible();
      } else {
        await expect(page.getByText('Confirm:a', {exact: true})).toBeVisible();
        if (scenario === 'remote-signing') {
          await page.evaluate(() => {
            window.qa.flights([{kind:'tx', id:'a'}]);
            window.qa.remove();
            window.qa.focus();
          });
          await page.waitForTimeout(100);
          await expect(page.getByText('Confirm:a', {exact: true})).toBeVisible();
          await page.evaluate(() => window.qa.flights([{kind:'sig', id:'a'}, {kind:'tx', id:'b'}]));
          await expect(page.getByText('Activity:a', {exact: true})).toBeVisible();
        } else if (scenario === 'selection-changed') {
          // A new request selection must reconcile independently of the old one.
          await page.evaluate(() => window.qa.changeSelection());
          await expect(page.getByText('Activity:b', {exact: true})).toBeVisible();
        } else {
          await page.evaluate(notify => window.qa.remove(notify), !scenario.endsWith('focus'));
          if (scenario.endsWith('focus')) await page.evaluate(() => window.qa.focus());
          if (scenario.startsWith('staged')) {
            await expect(page.getByText('Batch-2:a', {exact: true})).toBeVisible();
          } else if (scenario === 'popup') {
            await page.waitForTimeout(100);
            await expect(page.getByText('Confirm:a', {exact: true})).toBeVisible();
          } else await expect(page.getByText('Activity:a', {exact: true})).toBeVisible();
        }
      }
      await page.close();
    }
    console.log(wallet + ': all lifecycle scenarios passed');
  }
} finally { await browser.close(); }
