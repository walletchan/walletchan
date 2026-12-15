import type { BannerTheme } from "./types";

export const BANNER_HEIGHT_PX = 44;

export function createBannerStyles(theme: BannerTheme): HTMLStyleElement {
  const isMidnight = theme.themeId === "midnight";
  const radius = isMidnight ? "4px" : "0";
  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .bar {
      display: flex; align-items: center; gap: 12px;
      height: ${BANNER_HEIGHT_PX}px; padding: 0 14px;
      box-sizing: border-box; background: ${theme.bg}; color: ${theme.fg};
      border-bottom: ${isMidnight ? 1 : 2}px solid ${theme.border}; box-shadow: ${theme.shadow};
      font: 500 12px/1 "Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-font-smoothing: antialiased; letter-spacing: 0.02em;
    }
    .left, .right {
      display: inline-flex; align-items: center; gap: 10px;
      flex: 1 1 0; min-width: 0;
    }
    .right { justify-content: flex-end; }
    .brand-link {
      all: unset; display: inline-flex; align-items: center; gap: 10px;
      flex: none; height: 32px; padding: 0 6px 0 0;
      border-radius: ${isMidnight ? "6px" : "0"}; color: inherit;
      cursor: pointer; text-decoration: none;
      transition: background-color 150ms;
    }
    .brand-link:hover, .brand-link:focus-visible {
      background: ${theme.hover}; outline: none;
    }
    .brand { display: inline-flex; align-items: center; gap: 8px; flex: none; }
    .brand img {
      width: 26px; height: 26px; display: block;
      border-radius: ${theme.isDark ? "4px" : "0"}; flex: none;
    }
    .label {
      font-weight: 700; color: ${theme.fgMuted}; text-transform: uppercase;
      letter-spacing: 0.08em; font-size: 10px; white-space: nowrap;
    }
    .identity {
      display: inline-flex; align-items: center; gap: 8px;
      flex: 0 1 520px; min-width: 0; height: 26px; padding: 0 12px;
      background: ${theme.field}; border: 1px solid ${theme.border};
      border-radius: ${isMidnight ? "13px" : "0"};
      transition: border-color 150ms, background-color 150ms;
    }
    .identity:hover { background: ${theme.hover}; }
    .identity:focus-within {
      background: ${theme.field}; border-color: ${theme.accent};
    }
    .magnifier {
      width: 12px; height: 12px; color: ${theme.fgMuted};
      flex: none; display: block;
    }
    .urlfield {
      flex: 1 1 auto; min-width: 0;
      font: 500 12px/1 "JetBrains Mono", "SF Mono", Menlo, Consolas, ui-monospace, monospace;
      color: ${theme.fg}; text-align: center; white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis; outline: none; cursor: text;
    }
    .urlfield:empty::before { content: attr(data-placeholder); color: ${theme.fgMuted}; }
    .urlfield .u-host { color: ${theme.fg}; font-weight: 700; }
    .urlfield .u-path { color: ${theme.fgMuted}; }
    .urlfield::selection, .urlfield *::selection {
      background: ${theme.accent}; color: ${theme.selection};
    }
    .identity:has(.urlfield.shake) { border-color: ${theme.error}; }
    .urlfield.shake { animation: shake 0.4s ease; }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      25% { transform: translateX(-3px); }
      75% { transform: translateX(3px); }
    }
    .updated {
      background: ${theme.accent}; color: ${theme.selection}; font-weight: 700;
      padding: 4px 10px; cursor: pointer; border: ${isMidnight ? 1 : 2}px solid ${theme.border};
      font-size: 11px; border-radius: ${radius};
    }
    .star-btn {
      all: unset; display: inline-flex; align-items: center;
      justify-content: center; width: 22px; height: 22px; flex: none;
      border-radius: ${radius}; color: ${theme.fgMuted}; cursor: pointer;
      transition: background-color 150ms, color 150ms;
    }
    .star-btn svg { width: 14px; height: 14px; display: block; }
    .star-btn:hover, .star-btn:focus-visible {
      background: ${theme.hover}; color: ${theme.fg}; outline: none;
    }
    .star-btn.favorited { color: ${theme.accent}; }
    .ens-history-link {
      all: unset; display: inline-flex; align-items: center;
      height: 22px; padding: 0 10px; border-radius: ${radius};
      color: ${theme.fgMuted}; cursor: pointer; font: inherit; font-size: 11px;
      text-decoration: none; transition: background-color 150ms, color 150ms;
    }
    .ens-history-link:hover {
      background: ${theme.hover}; color: ${theme.fg};
    }
    .menu-wrap { position: relative; flex: none; }
    .menu-btn {
      all: unset; display: inline-flex; align-items: center;
      justify-content: center; width: 26px; height: 26px;
      border-radius: ${radius}; color: ${theme.fgMuted}; cursor: pointer;
      font-size: 18px; line-height: 1;
      transition: background-color 150ms, color 150ms;
    }
    .menu-btn:hover { background: ${theme.hover}; color: ${theme.fg}; }
    .menu {
      position: absolute; top: calc(100% + 6px); right: 0; display: none;
      min-width: 230px; background: ${theme.bg}; color: ${theme.fg};
      border: ${isMidnight ? 1 : 2}px solid ${theme.border}; border-radius: ${isMidnight ? "6px" : "0"};
      padding: 4px; box-shadow: ${theme.shadow}; z-index: 1;
    }
    .menu.open { display: block; }
    .menu button {
      all: unset; display: flex; align-items: center; gap: 10px;
      width: 100%; box-sizing: border-box; padding: 8px 10px;
      border-radius: ${radius}; font: inherit; line-height: 1.3;
      color: ${theme.fg}; cursor: pointer; text-align: left;
      transition: background-color 150ms;
    }
    .menu button:hover { background: ${theme.hover}; }
    .menu button svg {
      width: 14px; height: 14px; flex: none; display: block; color: ${theme.fgMuted};
    }
    .copy-toast {
      display: none; color: ${theme.accent}; font-weight: 700;
      font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em;
    }
    .copy-toast.show { display: inline; }
    @media (max-width: 940px) {
      .label { display: none; }
      .left, .right { flex: 0 0 auto; }
      .identity { flex: 1; }
    }
    @media (max-width: 560px) {
      .bar { gap: 6px; padding: 0 8px; }
      .ens-history-link, .copy-toast.show { display: none; }
      .identity { padding: 0 6px; gap: 4px; }
    }
  `;
  return style;
}
