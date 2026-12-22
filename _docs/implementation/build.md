# Extension packaging

## Build Configuration

The extension has 5 build targets:

| Target     | Config File               | Output                        |
| ---------- | ------------------------- | ----------------------------- |
| Popup      | vite.config.ts            | build/static/js/main.js       |
| Onboarding | vite.config.onboarding.ts | build/static/js/onboarding.js |
| Inpage     | vite.config.inpage.ts     | build/static/js/inpage.js     |
| Inject     | vite.config.inject.ts     | build/static/js/inject.js     |
| Background | vite.config.background.ts | build/static/js/background.js |

Build command: `pnpm build`

## Manifest Configuration

`public/manifest.json` key configurations:

```json
{
  "background": {
    "service_worker": "static/js/background.js",
    "type": "module"
  },
  "permissions": [
    "activeTab",
    "favicon",
    "storage",
    "sidePanel",
    "notifications",
    "tabs",
    "declarativeNetRequestWithHostAccess",
    "unlimitedStorage"
  ]
}
```

### Permissions

| Permission                         | Purpose                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `activeTab`                        | Access to the currently active tab                                      |
| `favicon`                          | Read Chrome's processed favicon for exact local IPFS/IPNS and approved hosted gateway pages |
| `storage`                          | Store encrypted API key, settings, transaction history                  |
| `sidePanel`                        | Enable sidepanel mode (Chrome 114+)                                     |
| `notifications`                    | Show transaction success/failure notifications                          |
| `tabs`                             | Query and close extension tabs (e.g., onboarding page)                  |
| `declarativeNetRequestWithHostAccess` | Scope ENS Browsing redirects and local IPFS HTTPS-upgrade exemptions |
| `unlimitedStorage`                 | Keep storage.local quota headroom for wallet-critical persistent writes |
