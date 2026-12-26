import { usePortfolioPreference } from "./usePortfolioPreference";
import {
  FOLLOW_DAPP_NETWORK_STORAGE_KEY,
  resolveFollowDappNetwork,
} from "./portfolioPreferences";

export function useFollowDappNetwork() {
  const [followDappNetwork, setFollowDappNetwork] = usePortfolioPreference(
    FOLLOW_DAPP_NETWORK_STORAGE_KEY,
    resolveFollowDappNetwork,
  );
  return { followDappNetwork, setFollowDappNetwork };
}
