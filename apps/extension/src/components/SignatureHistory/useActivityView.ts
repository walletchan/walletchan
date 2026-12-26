import type { ActivityDates } from "../Activity/ActivityDates";
import { activityDateRange } from "../Activity/activitySearch";
import { useEffect, useMemo, useState } from "react";

export type ActivityView = "transactions" | "signatures";

/** Signature browsing belongs to one visit to the Activity tab. */
export function useActivityView(isActive: boolean, initialView: ActivityView = "transactions") {
  const [view, setView] = useState<ActivityView>(initialView);
  const [query, setQuery] = useState<string | null>(null);
  const [dates, setDates] = useState<ActivityDates | null>(null);
  const dateRange = useMemo(() => dates && activityDateRange(dates.from, dates.through), [dates]);
  useEffect(() => {
    if (!isActive) {
      setView("transactions");
      setQuery(null);
      setDates(null);
    }
  }, [isActive]);
  return { view: isActive ? view : "transactions", setView, query, setQuery, dates, setDates, dateRange } as const;
}
