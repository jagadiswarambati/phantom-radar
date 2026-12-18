"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Spinner,
  Stamp,
  useToast,
} from "@/components/ui";
import {
  cancelDatasetRun,
  fetchDatasetDetail,
  fetchDatasets,
  fetchRunStatus,
  getDataMode,
  startDatasetRun,
  uploadDatasetWithProgress,
  type DatasetDetailResponse,
  type DatasetRunSummary,
  type DatasetSummary,
} from "@/lib/data";

export function DatasetsPanel() {
  const isSnapshot = getDataMode() === "snapshot";
  const { push } = useToast();

  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDetail, setSelectedDetail] =
    useState<DatasetDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Upload state
  const [datasetName, setDatasetName] = useState("");
  const [obsFile, setObsFile] = useState<File | null>(null);
  const [labelsFile, setLabelsFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Run trigger & polling
  const [configName, setConfigName] = useState("default");
  const [activeRun, setActiveRun] = useState<DatasetRunSummary | null>(null);
  const [compareRunA, setCompareRunA] = useState<string>("");
  const [compareRunB, setCompareRunB] = useState<string>("");

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDatasets();
      setDatasets(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load datasets.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      void loadList();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [loadList]);

  // Poll active queued/running run with gentle backoff (Activity-safe cleanup).
  useEffect(() => {
    if (
      !activeRun ||
      !["queued", "running"].includes(activeRun.status.toLowerCase())
    ) {
      return;
    }
    let cancelled = false;
    let delayMs = 1500;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const next = await fetchRunStatus(activeRun.run_id);
        if (cancelled) return;
        setActiveRun(next);
        if (["queued", "running"].includes(next.status.toLowerCase())) {
          delayMs = Math.min(8000, Math.round(delayMs * 1.4));
          timer = window.setTimeout(() => void poll(), delayMs);
        } else {
          push(`Run ${next.run_id} finished (${next.status}).`, "success");
          if (selectedDetail) {
            const det = await fetchDatasetDetail(
              selectedDetail.dataset.dataset_id,
            );
            if (!cancelled) setSelectedDetail(det);
          }
        }
      } catch {
        if (!cancelled) {
          delayMs = Math.min(10000, delayMs * 1.5);
          timer = window.setTimeout(() => void poll(), delayMs);
        }
      }
    };

    timer = window.setTimeout(() => void poll(), delayMs);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [activeRun, push, selectedDetail]);

  async function handleUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSnapshot || !obsFile || uploading) return;
    setUploading(true);
    setUploadPct(0);
    setUploadError(null);
    const fd = new FormData();
    fd.append("observations", obsFile);
    if (labelsFile) fd.append("labels", labelsFile);
    if (datasetName.trim()) fd.append("name", datasetName.trim());

    try {
      const created = await uploadDatasetWithProgress(fd, setUploadPct);
      push(`Uploaded dataset ${created.name} (sha256 verified).`, "success");
      setObsFile(null);
      setLabelsFile(null);
      setDatasetName("");
      await loadList();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Upload rejected by server.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function openDetail(datasetId: string) {
    try {
      const det = await fetchDatasetDetail(datasetId);
      setSelectedDetail(det);
      if (det.runs[0]) setCompareRunA(det.runs[0].run_id);
      if (det.runs[1]) setCompareRunB(det.runs[1].run_id);
    } catch (err) {
      push(
        err instanceof Error ? err.message : "Failed to inspect dataset.",
        "error",
      );
    }
  }

  async function handleStartRun(datasetId: string) {
    try {
      const run = await startDatasetRun(datasetId, {
        config_name: configName,
        background: true,
      });
      setActiveRun(run);
      push(`Started run ${run.run_id} (${run.status}).`, "info");
      await openDetail(datasetId);
    } catch (err) {
      push(
        err instanceof Error ? err.message : "Unable to start dataset run.",
        "error",
      );
    }
  }

  async function handleCancelRun(runId: string) {
    try {
      const res = await cancelDatasetRun(runId);
      setActiveRun(res);
      push(`Run ${runId} cancelled.`, "info");
    } catch (err) {
      push(
        err instanceof Error ? err.message : "Unable to cancel run.",
        "error",
      );
    }
  }

  const runA = selectedDetail?.runs.find((r) => r.run_id === compareRunA);
  const runB = selectedDetail?.runs.find((r) => r.run_id === compareRunB);

  return (
    <div className="space-y-4">
      {isSnapshot ? (
        <Banner tone="warning">
          Dataset uploads and engine re-runs require live API mode. Demo
          snapshot mode is read-only here.
        </Banner>
      ) : null}

      <Card className="space-y-4">
        <h2 className="font-display text-lg font-bold">
          Upload dataset version (CSV or Parquet)
        </h2>
        <form onSubmit={(e) => void handleUpload(e)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-[var(--ink)]">
              Version name
              <input
                type="text"
                disabled={isSnapshot || uploading}
                value={datasetName}
                onChange={(e) => setDatasetName(e.target.value)}
                placeholder="e.g. Oct-2026 refresh"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--ink)]">
              Observations file (required)
              <input
                type="file"
                data-testid="dataset-obs-input"
                accept=".csv,.parquet"
                disabled={isSnapshot || uploading}
                onChange={(e) => setObsFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs text-[var(--ink)]"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--ink)]">
              Truth labels CSV (optional)
              <input
                type="file"
                accept=".csv"
                disabled={isSnapshot || uploading}
                onChange={(e) => setLabelsFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs text-[var(--ink)]"
              />
            </label>
          </div>

          {uploading ? (
            <div className="space-y-1">
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-sand)] bg-[var(--bg-paper)]">
                <div
                  style={{ width: `${uploadPct}%` }}
                  className="h-full bg-[var(--tomato)]"
                />
              </div>
              <p className="font-mono text-xs text-[var(--ink-muted)]">
                Uploading… {uploadPct}%
              </p>
            </div>
          ) : null}

          {uploadError ? (
            <ErrorState title="Upload rejected" message={uploadError} />
          ) : null}

          <Button type="submit" disabled={isSnapshot || uploading || !obsFile}>
            <Icon name="upload" size={16} className="mr-1.5" />
            {uploading ? "Uploading…" : "Upload & validate"}
          </Button>
        </form>
      </Card>

      {activeRun ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-[var(--sky)] bg-[var(--sky-soft)] p-4">
          <div className="space-y-1">
            <p className="font-mono text-xs font-bold text-[var(--ink)]">
              Run {activeRun.run_id} · {activeRun.status} (
              {Math.round(activeRun.progress * 100)}%)
            </p>
            <p className="font-mono text-xs text-[var(--ink-muted)]">
              accuracy: {activeRun.accuracy_status}
              {activeRun.precision_at_20 !== null &&
              activeRun.precision_at_20 !== undefined
                ? ` · p@20=${activeRun.precision_at_20.toFixed(4)}`
                : ""}
            </p>
          </div>
          {["queued", "running"].includes(activeRun.status.toLowerCase()) ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleCancelRun(activeRun.run_id)}
            >
              Cancel run
            </Button>
          ) : null}
        </Card>
      ) : null}

      {loading ? <Spinner label="Loading uploaded datasets…" /> : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && datasets.length === 0 ? (
        <EmptyState
          title="No uploaded datasets yet"
          description="Upload a validated CSV or Parquet observations file above to start reproducible product runs."
        />
      ) : null}

      {!loading && !error && datasets.length > 0 ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-bold uppercase text-[var(--ink)]">
                <th className="px-4 py-3">Dataset</th>
                <th className="px-4 py-3">SHA-256</th>
                <th className="px-4 py-3">Rows</th>
                <th className="px-4 py-3">Labels</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {datasets.map((d) => (
                <tr
                  key={d.dataset_id}
                  className="border-b border-[var(--border-subtle)]"
                >
                  <td className="px-4 py-3">
                    <span className="font-bold text-[var(--ink)]">
                      {d.name}
                    </span>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {d.dataset_id} · {d.status}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {d.sha256.slice(0, 12)}…
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {d.row_count.toLocaleString("en-IN")}
                  </td>
                  <td className="px-4 py-3">
                    <Stamp tone={d.has_labels ? "teal" : "delisted"}>
                      {d.has_labels ? "labels included" : "accuracy unmeasured"}
                    </Stamp>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Run preset"
                        value={configName}
                        onChange={(e) => setConfigName(e.target.value)}
                        className="rounded border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]"
                      >
                        <option value="default">default</option>
                        <option value="sensitive">sensitive</option>
                        <option value="strict">strict</option>
                      </select>
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-[34px] px-2.5 text-[11px]"
                        onClick={() => void handleStartRun(d.dataset_id)}
                      >
                        Run
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-[34px] px-2 text-[11px]"
                        onClick={() => void openDetail(d.dataset_id)}
                      >
                        Details
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      {selectedDetail ? (
        <Card className="space-y-3">
          <h3 className="font-display text-base font-bold">
            Runs for {selectedDetail.dataset.name}
          </h3>
          {selectedDetail.runs.length >= 2 ? (
            <div className="grid gap-3 md:grid-cols-2">
              {[
                {
                  label: "Version A",
                  val: compareRunA,
                  set: setCompareRunA,
                  run: runA,
                },
                {
                  label: "Version B",
                  val: compareRunB,
                  set: setCompareRunB,
                  run: runB,
                },
              ].map((side) => (
                <div
                  key={side.label}
                  className="space-y-1.5 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3 font-mono text-xs"
                >
                  <select
                    value={side.val}
                    onChange={(e) => side.set(e.target.value)}
                    aria-label={`Select ${side.label}`}
                    className="w-full rounded border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2 py-1"
                  >
                    {selectedDetail.runs.map((r) => (
                      <option key={r.run_id} value={r.run_id}>
                        {r.run_id} ({r.config_name})
                      </option>
                    ))}
                  </select>
                  {side.run ? (
                    <ul className="space-y-0.5 text-[11px]">
                      <li>status: {side.run.status}</li>
                      <li>
                        result_hash: {side.run.result_hash?.slice(0, 12) ?? "—"}
                      </li>
                      <li>accuracy: {side.run.accuracy_status}</li>
                      <li>
                        p@20:{" "}
                        {side.run.precision_at_20 !== null &&
                        side.run.precision_at_20 !== undefined
                          ? side.run.precision_at_20.toFixed(4)
                          : "unmeasured"}
                      </li>
                    </ul>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              Run this dataset with a second preset to compare versions side by
              side.
            </p>
          )}
        </Card>
      ) : null}
    </div>
  );
}
