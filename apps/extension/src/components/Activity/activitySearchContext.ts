import type { ActivityDateRange } from "./activitySearch";
import { createContext } from "react";

/** Shared by the transaction list, Safe supplement and signatures in the active portfolio. */
export const ActivitySearchContext = createContext("");

export const ActivityDateContext = createContext<ActivityDateRange | null>(null);
