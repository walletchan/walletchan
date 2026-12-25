import { ContextModuleBuilder, ContextModuleChainID } from "@ledgerhq/context-module";
import type { DeviceManagementKit, DeviceSessionId } from "@ledgerhq/device-management-kit";
import { SignerEthBuilder } from "@ledgerhq/device-signer-kit-ethereum";
import { Right } from "purify-ts";

function buildLedgerContext(dmk: DeviceManagementKit) {
  return new ContextModuleBuilder({
    loggerFactory: (tag) => dmk.getLoggerFactory()(["ContextModule", tag]),
  })
    .setChain(ContextModuleChainID.Ethereum)
    // Keep clear-signing loaders, but never report signing activity to Ledger.
    .setBlindSigningReporter({ report: async () => Right(undefined) })
    .build();
}

export function buildLedgerSigner(dmk: DeviceManagementKit, sessionId: DeviceSessionId) {
  return new SignerEthBuilder({ dmk, sessionId })
    .withContextModule(buildLedgerContext(dmk))
    .build();
}
