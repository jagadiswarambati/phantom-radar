export type DataMode = "api" | "snapshot";

export function getDataMode(): DataMode {
  return process.env.NEXT_PUBLIC_DATA_SOURCE === "snapshot"
    ? "snapshot"
    : "api";
}
