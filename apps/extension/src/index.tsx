import React from "react";
import ReactDOM from "react-dom";
import App from "./App";
import { ThemeProvider } from "@/theme";
import "./index.css";
import { NetworksProvider } from "@/contexts/NetworksContext";
import { bootstrapThemeAttribute } from "@/theme/bootstrap";
import { preloadAvatarCache } from "@/lib/avatarCacheClient";
import { applyExtensionSurfaceClass, bootstrapExtensionSurfaceClass } from "@/app/extensionSurface";

// Resolve and apply the active theme to <html data-theme=...> BEFORE React
// renders so the very first paint matches the user's selection (no flash).
bootstrapThemeAttribute();
const shellSigningTab = location.search === "?route=keycard-sign";
if (shellSigningTab) applyExtensionSurfaceClass("fullscreen-tab");
else bootstrapExtensionSurfaceClass();
void preloadAvatarCache().catch(() => {});

const ShellSigning = React.lazy(() => import("./components/KeycardShell/Signing"));

ReactDOM.render(
  <ThemeProvider>
    {shellSigningTab ? <React.Suspense fallback={null}><ShellSigning /></React.Suspense> : <NetworksProvider>
      <App />
    </NetworksProvider>}
  </ThemeProvider>,
  document.getElementById("root"),
);
