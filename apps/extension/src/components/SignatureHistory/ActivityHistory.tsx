import type { ActivityDateRange } from "../Activity/activitySearch";
import { ActivityDateContext, ActivitySearchContext } from "../Activity/activitySearchContext";
import type { ActivityView } from "./useActivityView";
import { Box } from "@chakra-ui/react";
import type { ComponentProps, ReactNode } from "react";
import ActivityList from "@/components/Activity/ActivityList";
import { SignatureHistoryList } from "./SignatureHistoryList";

/** Public Activity keeps its transaction owner mounted when browsing signatures. */
export default function ActivityHistory({
  searchQuery = "",
  dateRange,
  supplement,
  view,
  ...props
}: ComponentProps<typeof ActivityList> & {
  dateRange?: ActivityDateRange | null;
  searchQuery?: string;
  supplement?: ReactNode;
  view: ActivityView;
}) {
  return (
    <ActivitySearchContext.Provider value={searchQuery}>
      <Box
        display={view === "transactions" ? "block" : "none"}
        aria-hidden={view !== "transactions"}
      >
        <ActivityDateContext.Provider value={dateRange ?? null}>
          {supplement}
          <ActivityList
            {...props}
            isActive={props.isActive !== false && view === "transactions"}
          />
        </ActivityDateContext.Provider>
      </Box>
      {view === "signatures" && (
        <SignatureHistoryList
          key={props.address}
          address={props.address}
          chainId={props.filterChainId}
        />
      )}
    </ActivitySearchContext.Provider>
  );
}
