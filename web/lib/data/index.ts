import { ApiDataSource, DataSource } from "./apiSource";
import { SnapshotDataSource } from "./snapshotSource";

export type DataMode = "api" | "snapshot";

export function getDataMode(): DataMode {
  return process.env.NEXT_PUBLIC_DATA_SOURCE === "snapshot"
    ? "snapshot"
    : "api";
}

export function createDataSource(mode: DataMode = getDataMode()): DataSource {
  if (mode === "snapshot") {
    return new SnapshotDataSource();
  }
  return new ApiDataSource();
}

export * from "./apiSource";
export * from "./schemas";
export * from "./snapshotSource";
