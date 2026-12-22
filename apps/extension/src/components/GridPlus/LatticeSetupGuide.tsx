import { useId, type ReactNode } from "react";
import { GRIDPLUS_HARDWARE_WALLET_BRAND } from "./gridPlusBrand";
import "./LatticeSetupGuide.css";

const menu = [
  ["Lattice1 Wallet", <path d="M1 10 4 3h10l3 7v5H1zM1 10h16m-4 2.5h1" />],
  ["Manage Wallets", <path d="M15 5V3H4a2 2 0 0 0 0 4h12v9H4a2 2 0 0 1-2-2V5m11 6h1" />],
  ["Permissions", <path d="m6 8 4-4a3.5 3.5 0 1 1 5 5l-3 3m0-4-5 5a3.5 3.5 0 0 1-5-5l3-3" />],
  ["System Preferences", <><circle cx="9" cy="9" r="5.5" /><circle cx="9" cy="9" r="2" /><path d="M9 1v2m0 12v2M1 9h2m12 0h2M3 3l2 2m8 8 2 2M3 15l2-2m8-8 2-2" /></>],
  ["Device ID", <><circle cx="9" cy="9" r="7" /><path d="M9 9v4m0-8v.5" /></>],
] as const;

function DeviceMenu() {
  return <>
    {menu.map(([label, icon], index) => {
      const target = label === "Device ID";
      return <g key={label} transform={`translate(0 ${index * 40})`}>
        <rect x="5" y="4" width="170" height="34" rx="5"
          fill={target ? "#49351b" : "#283548"} stroke={target ? "#ffba45" : "#36465c"} />
        <g transform="translate(13 12)" fill="none" stroke={target ? "#ffbf53" : "#9ebce0"}
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icon}</g>
        <text x="38" y="25" fontSize={target ? 14 : 12.5} fill={target ? "#ffce79" : "#e0e9f5"}>{label}</text>
      </g>;
    })}
    <g transform="translate(140 182)">
      <circle r="12" fill="#ffb432" opacity=".18" />
      <circle className="lattice-tap" r="12" stroke="#ffba45" strokeWidth="1.6" fill="none" />
      <g className="lattice-hand">
        <path d="M10 36 -3 24Q-6 18 0 19L6 22 0 4C-1-1 5-2 7 2L12 14Q15 10 19 13Q22 10 26 13Q32 10 34 17L36 26Q36 30 34 34L33 40 14 44Z"
          fill="#fff9ec" stroke="#16181e" strokeWidth="2" strokeLinejoin="round" />
      </g>
    </g>
  </>;
}

function PairingPrompt() {
  return <>
    <rect width="180" height="35" fill="#426fa9" />
    <text x="10" y="23" fill="white" fontSize="15">Pairing Code</text>
    <g textAnchor="middle">
      <text x="90" y="65" fill="#d7e4fa" fontSize="12">Enter this code</text>
      <text x="90" y="82" fill="#d7e4fa" fontSize="12">in your wallet</text>
      <rect className="lattice-code" x="14" y="99" width="152" height="42" rx="6" stroke="#ffba45" fill="#49351b" />
      {Array.from({ length: 8 }, (_, i) => <circle key={i} cx={34 + i * 16} cy="120" r="3.6" fill="#ffd183" />)}
      <rect x="52" y="161" width="76" height="25" rx="4" fill="#37485d" />
      <text x="90" y="178" fontSize="12" fill="#d7e4fa">Cancel</text>
    </g>
  </>;
}

/** Decorative device example. Never echo user input or pairing material. */
export function LatticeSetupGuide({ pairing }: { pairing: boolean }) {
  return <LatticeIllustration>{pairing ? <PairingPrompt /> : <DeviceMenu />}</LatticeIllustration>;
}

function LatticeIllustration({ children }: { children: ReactNode }) {
  const id = useId();
  return <svg className="lattice-guide" viewBox="0 0 352 298" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + "shell"} x2="1" y2="1">
        <stop stopColor="#67696c" /><stop offset=".55" stopColor="#424448" /><stop offset="1" stopColor="#28292d" />
      </linearGradient>
      <linearGradient id={id + "glass"} x2=".55" y2="1">
        <stop stopColor="#303339" /><stop offset=".35" stopColor="#101216" /><stop offset="1" stopColor="#17181c" />
      </linearGradient>
    </defs>
    <rect x="19" y="11" width="314" height="277" rx="21" fill="#17181b" stroke="#494b4e" />
    <rect x="19" y="7" width="314" height="275" rx="21" fill={`url(#${id}shell)`} stroke="#808389" />
    <path d="M41 9H242V280H41Q21 280 21 260V29Q21 9 41 9" fill={`url(#${id}glass)`} />
    <path d="M242 9V280" stroke="#777" strokeOpacity=".45" />
    <path d="M333 76q-6 0-6 6v124q0 6 6 6" fill="#151619" />
    <path d="m320 145 6-5v10Z" fill="#83868b" />
    <image href={GRIDPLUS_HARDWARE_WALLET_BRAND.logoAssets.wordmark} x="255" y="237" width="61" height="27" opacity=".62" />
    <rect x="39" y="30" width="184" height="226" rx="5" fill="#060709" stroke="#46484c" />
    <rect x="41" y="32" width="180" height="222" rx="3" fill="#1a2534" />
    <path d="M41 32h180v20H41z" fill="#2e4d75" />
    <path d="M49 38l5-2 5 2q0 7-5 10-5-3-5-10" fill="#c1d9f5" />
    <path d="M198 40q7-6 14 0m-11 3q4-4 8 0m-5 3q1-1 2 0" fill="none" stroke="#d8e9ff" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="215" cy="268" r="4" fill="#36383d" />
    <g transform="translate(41 52)" fontFamily="system-ui, sans-serif" fontWeight="600">
      {children}
    </g>
  </svg>;
}
