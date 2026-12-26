export async function routeSendPreview(page, wallet, theme, marker) {
  await page.route("**/src/preview/index.tsx*", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `
      import React from '/node_modules/.vite/deps/react.js';
      import ReactDOMClient from '/node_modules/.vite/deps/react-dom_client.js';
      import { ThemeProvider, SELECTED_THEME_STORAGE_KEY } from '/src/theme/index.ts';
      import { NetworksProvider } from '/src/contexts/NetworksContext.tsx';
      import { installPreviewChrome } from '/src/preview/previewChrome.ts';
      import { getPreviewWallet } from '/src/preview/fixtures.ts';
      import { previewPortfolioResponse } from '/src/preview/previewEnvironment.ts';
      import TokenTransfer from '/src/components/Transfer/TokenTransfer.tsx';
      import '/src/index.css';
      import '/src/preview/preview.css';
      installPreviewChrome();
      localStorage.setItem(SELECTED_THEME_STORAGE_KEY, '${theme}');
      await chrome.storage.local.set({ [SELECTED_THEME_STORAGE_KEY]: '${theme}' });
      document.body.classList.add('preview-canvas');
      const account = getPreviewWallet('${wallet === 'ledger' ? 'privateKey' : wallet}');
      window[${JSON.stringify(marker)}] = '${wallet}';
      ReactDOMClient.createRoot(document.getElementById('preview-root')).render(
        React.createElement(ThemeProvider, null,
          React.createElement(NetworksProvider, null,
            React.createElement(TokenTransfer, { token: previewPortfolioResponse.tokens[1],
              fromAddress: account.address, chainId: 8453, accountType: '${wallet}',
              accounts: [], onBack() {}, onTransferInitiated() {} }))));
    `,
  }));
}
