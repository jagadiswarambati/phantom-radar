import { ApiDataSource, DataSource } from "./apiSource";
import { getDataMode, type DataMode } from "./mode";
import { SnapshotDataSource } from "./snapshotSource";

export type { DataMode };
export { getDataMode };

export function createDataSource(mode: DataMode = getDataMode()): DataSource {
  if (mode === "snapshot") {
    return new SnapshotDataSource();
  }
  return new ApiDataSource();
}

export * from "./apiSource";
export * from "./f2Client";
export * from "./f2Schemas";
export * from "./schemas";
export * from "./snapshotSource";
