import { publicSnapshotRepository } from "../../storage/publicSnapshotRepository";
import type { CacheRecord, Dataset } from "./snapshot";

export function reputationRepository() {
  return publicSnapshotRepository<Dataset, CacheRecord>("walletchan-reputation-v1");
}
