import { WALLET_REJECTION } from "./rejection";
import { registerOnboardingPairingCleanup } from "./onboarding";
import { getAuthCeremonyEpoch } from "../authTransition";
import { resolvePasswordType, isWalletUnlocked } from "../sessionCache";
import SignClient from "@walletconnect/sign-client";
import { getStoredNetworksInfo, getVisibleChains } from "@/lib/chains";
import { keccak256, toHex } from "viem";
import { WALLETCHAN_ICON_URL, WALLETCHAN_SITE_URL } from "@/constants/externalUrls";
import { PROJECT_ID, getWalletConnectStorageNamespace } from "../walletConnect/client";
import { ACCOUNTS_LOCK_KEY, getAccountById, getAccounts, saveAccounts } from "../accounts/repository";
import { withStorageLock } from "../storageLock";
import type { WalletConnectAccount } from "../types";
import { approvedAddresses, selectedAddresses } from "./policy";

type Client = Awaited<ReturnType<typeof SignClient.init>>;
type Session = ReturnType<Client["session"]["get"]>;
type OnboardingScope = { owner: string; document: string | number | undefined };
type Attempt = { resumable?: Map<string, string>; scope?: OnboardingScope; pairingTopic?: string; id: string; epoch: string; session?: Session; failed?: boolean; committing?: boolean };
let initializing: Promise<Client> | undefined;
let current: Attempt | undefined;
const binding = (session: Session) => keccak256(toHex(session.topic));

async function initialize() {
  const namespace = await getWalletConnectStorageNamespace();
  return SignClient.init({
    projectId: PROJECT_ID,
    telemetryEnabled: false,
    customStoragePrefix: "walletchan-signer-" + (namespace ?? "initial"),
    metadata: {
      name: "WalletChan", description: "Approve requests from WalletChan",
      url: WALLETCHAN_SITE_URL, icons: [WALLETCHAN_ICON_URL],
    },
  });
}

async function getClient() {
  const pending = initializing ??= initialize();
  try {
    const client = await pending;
    if (initializing !== pending) throw new Error();
    return client;
  } catch {
    if (pending === initializing) initializing = undefined;
    throw new Error("Unable to connect to WalletConnect. Try again.");
  }
}

export function isOwnProposal(uri: string) {
  return !!current?.pairingTopic && uri.startsWith("wc:" + current.pairingTopic + "@");
}

registerOnboardingPairingCleanup(owner => {
  if (current?.scope?.owner !== owner) return;
  const topic = current.session?.topic;
  current = undefined;
  if (topic) void initializing?.then(client => disconnect(client, topic)).catch(() => {});
});

export function resetSigner() {
  current = undefined;
  const old = initializing;
  initializing = undefined;
  void old?.then(client => {
    client.core.heartbeat.stop();
    return client.core.relayer.transportClose();
  }).catch(() => {});
}

function disconnect(client: Client, topic: string) {
  void client.disconnect({ topic, reason: { code: 6000, message: "Disconnected" } }).catch(() => {});
}

export async function disconnectUnused(id: string) {
  if ((await getAccounts()).some(a => a.type === "walletConnect" && a.sessionBinding === id)) return;
  const client = await getClient();
  const session = client.session.getAll().find(s => binding(s) === id);
  if (session) disconnect(client, session.topic);
}

export async function grantedChains(account: WalletConnectAccount, methods: string[], chains: number[]) {
  const client = await getClient();
  const session = client.session.getAll().find(s => binding(s) === account.sessionBinding);
  if (!session || session.expiry <= Date.now() / 1000) return [];
  return chains.filter(chain => methods.every(method =>
    approvedAddresses(session.namespaces, chain, method).includes(account.address.toLowerCase())));
}

const busy = new Set<string>();

export async function signerFor(account: WalletConnectAccount, chainId: number, method: string) {
  const { handleUnlockWallet } = await import("../authHandlers");
  if (!await resolvePasswordType(handleUnlockWallet)) throw new Error("Unlock WalletChan");
  const epoch = getAuthCeremonyEpoch();
  const client = await getClient();
  const session = client.session.getAll().find(s => binding(s) === account.sessionBinding);
  function check() {
    if (!isWalletUnlocked() || epoch !== getAuthCeremonyEpoch()) throw new Error("Unlock WalletChan");
    if (!session || !client.session.keys.includes(session.topic)) throw new Error("Reconnect your wallet to continue");
    const live = client.session.get(session.topic);
    if (live.expiry <= Date.now() / 1000 ||
        !approvedAddresses(live.namespaces, chainId, method).includes(account.address.toLowerCase())) {
      throw new Error("Reconnect with this account, network and signing method enabled");
    }
    return live.topic;
  }
  const topic = check();
  const read = method === "wallet_getCapabilities" || method === "wallet_getCallsStatus";
  if (!read && busy.has(topic)) throw new Error("Finish the current wallet request first");
  return async (params: unknown[], beforeDispatch?: () => Promise<void>) => {
    const verify = async () => {
      const live = await getAccountById(account.id);
      if (live?.type !== "walletConnect" || live.compromised || live.sessionBinding !== account.sessionBinding ||
          live.address.toLowerCase() !== account.address.toLowerCase()) throw new Error("Connected account changed");
      check();
    };
    await verify();
    if (!read && busy.has(topic)) throw new Error("Finish the current wallet request first");
    if (!read) busy.add(topic);
    try {
      await beforeDispatch?.();
      check();
      const result = await client.request<string>({
        topic, chainId: "eip155:" + chainId, request: { method, params },
      }).catch(error => {
        if (error?.code === 4001 || error?.code === 5000) throw new Error(WALLET_REJECTION);
        throw new Error("Wallet response unavailable. Check your wallet before retrying.");
      });
      if (method !== "eth_sendTransaction" && method !== "wallet_sendCalls") await verify();
      return result;
    } finally {
      if (!read) busy.delete(topic);
    }
  };
}

export async function manageConnection(message: Record<string, unknown>, epoch: string, authorize: () => void, scope?: OnboardingScope) {
  authorize();
  const client = await getClient();
  authorize();
  if (message.action === "start") {
    if (current?.committing) throw new Error("Account import in progress");
    if (current?.session) disconnect(client, current.session.topic);
    const attempt: Attempt = { id: crypto.randomUUID(), epoch, scope };
    current = attempt;
    const chains = getVisibleChains(await getStoredNetworksInfo(), "walletConnect");
    authorize();
    if (current !== attempt) throw new Error("Connection replaced");
    const proposal = await client.connect({
      optionalNamespaces: { eip155: {
        chains: chains.map(chain => "eip155:" + chain.chainId),
        methods: ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4", "eth_signTypedData_v3",
          "wallet_getCapabilities", "wallet_sendCalls", "wallet_getCallsStatus"],
        events: ["accountsChanged", "chainChanged"],
      } },
    }).catch(() => { throw new Error("Could not create a QR code"); });
    void proposal.approval().then(session => {
      // Self-pairing is checked by proposal topic in handleWalletConnectPair.
      // Independent WalletChan profiles share the same metadata URL.
      if (current !== attempt || attempt.epoch !== getAuthCeremonyEpoch()) {
        disconnect(client, session.topic);
        attempt.failed = true;
      } else attempt.session = session;
    }).catch(() => { attempt.failed = true; });
    authorize();
    if (!proposal.uri || current !== attempt) throw new Error("Refresh the QR code");
    attempt.pairingTopic = proposal.uri.slice(3).split("@")[0];
    return { id: attempt.id, uri: proposal.uri };
  }
  const attempt = current;
  // Creating the first master credential rotates the epoch. Only the same
  // onboarding document can commit its approved proposal after that rotation.
  const onboardingCommit = scope && message.action === "save" && attempt?.session;
  if (!attempt || attempt.id !== message.id || attempt.scope?.owner !== scope?.owner || attempt.scope?.document !== scope?.document ||
      (!onboardingCommit && attempt.epoch !== epoch) || attempt.failed || attempt.committing) {
    throw new Error("Connection ended. Refresh the QR code.");
  }
  if (message.action === "cancel") {
    current = undefined;
    if (attempt.session) disconnect(client, attempt.session.topic);
    return {};
  }
  if (!attempt.session) return { waiting: true };
  const topic = attempt.session.topic;
  const addresses = () => {
    const live = client.session.get(topic);
    if (live.expiry <= Date.now() / 1000) throw new Error("Session expired");
    return approvedAddresses(live.namespaces);
  };
  if (message.action === "status") {
    const approved = addresses();
    if (scope) return { addresses: approved };
    const { resumableBatches } = await import("./reconnect");
    const { resumable, affected } = await resumableBatches(approved, client.session.get(topic).namespaces);
    attempt.resumable = resumable;
    return { addresses: approved, pendingBatchAddresses: affected };
  }
  if (message.action !== "save") throw new Error("Unknown action");
  attempt.committing = true;
  const previous = new Set<string>();
  const replacements: WalletConnectAccount[] = [];
  try {
    const sessionBinding = binding(attempt.session);
    const account = await withStorageLock(ACCOUNTS_LOCK_KEY, async () => {
      const accounts = await getAccounts();
      if (scope && accounts.length) throw new Error("Wallet already initialized");
      const selected = selectedAddresses(message.addresses, addresses());
      if (message.expectedId !== undefined) {
        const expected = accounts.find(a => a.id === message.expectedId);
        if (expected?.type !== "walletConnect" || selected.length !== 1 ||
            expected.address.toLowerCase() !== selected[0]) throw new Error("Connect the requested account");
      }
      const saved = selected.map(address => {
        const existing = accounts.find(a => a.type === "walletConnect" && a.address.toLowerCase() === address);
        if (existing?.type === "walletConnect") {
          previous.add(existing.sessionBinding);
          replacements.push(existing);
          existing.sessionBinding = sessionBinding;
          return existing;
        }
        const row: WalletConnectAccount = { type: "walletConnect", address, sessionBinding, id: crypto.randomUUID(), createdAt: Date.now() };
        accounts.push(row);
        return row;
      });
      authorize();
      if (attempt !== current) throw new Error("Connection changed");
      await saveAccounts(accounts);
      return saved[0];
    });
    current = undefined;
    for (const id of previous) void disconnectUnused(id).catch(() => {});
    if (replacements.length) {
      const { refreshAfterPairing } = await import("./reconnect");
      for (const replacement of replacements) {
        await refreshAfterPairing(replacement, client.session.get(topic).namespaces,
          message.resumeBatches === true ? attempt.resumable : undefined, authorize);
      }
    }
    return { account };
  } finally {
    attempt.committing = false;
  }
}
