import { installDappRpcDiscovery } from "../../dapp/rpcForwarding";
import { installProviderAnnouncementListener } from "./announcement";
import { adoptSameOriginTopProvider } from "./sameOriginFrame";
import { installContentResultRouter } from "./resultRouter";

export function startInpageProvider(): void {
  installProviderAnnouncementListener();
  if (adoptSameOriginTopProvider()) return;
  installDappRpcDiscovery();
  installContentResultRouter();
}
