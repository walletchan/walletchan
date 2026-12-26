import { usePortfolioPreference } from "./usePortfolioPreference";
import {
  UNIFY_PORTFOLIO_BALANCES_STORAGE_KEY,
  resolveUnifyPortfolioBalances,
} from "./portfolioPreferences";

export function useUnifyPortfolioBalances() {
  const [unifyBalances, setUnifyBalances] = usePortfolioPreference(
    UNIFY_PORTFOLIO_BALANCES_STORAGE_KEY,
    resolveUnifyPortfolioBalances,
  );
  return { unifyBalances, setUnifyBalances };
}
