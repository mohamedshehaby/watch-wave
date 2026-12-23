"use client";
import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, buttonVariants, Chip, Label, ListBox, ProgressBar, Select } from "@heroui/react";
import { paths } from "@/app/paths";
import { intlLocale } from "@/i18n/format";
import ImportReport from "@/features/import/ImportReport";
import { importRows } from "@/lib/actions/libraryImport";
import {
  IMPORT_BATCH,
  importBatches,
  readImportFile,
  type FileRow,
  type ImportBatch,
  type ImportFile,
  type ImportRefusal,
  type ImportResult,
  type ImportTarget,
} from "@/lib/libraryImport";
import { todayIso } from "@/lib/utils";

export const RETRY_DELAY_MS = 10_000;

type ReadyFile = Extract<ImportFile, { ok: true }> & { target: ImportTarget };
type Phase = "idle" | "running" | "stopping" | "paused" | "signedOut" | "done";
type Pause = "stopped" | "network" | "rateLimited" | "tmdb";
const SOURCE_NAMES = { imdb: "IMDb", letterboxd: "Letterboxd", trakt: "Trakt" } as const;

const rowCount = (batches: ImportBatch[]) => batches.reduce((sum, b) => sum + b.rows.length, 0);

/**
 * Reads the chosen files (IMDb and Letterboxd CSVs, Trakt JSON) in the browser, then sends their rows to importRows one batch of 100 at a time (ratings
 * files first). Stop, a failed call, the throttle or a TMDB outage pause it with Resume, which re-sends the
 * batch that did not land; failed rows are re-sent once at the end. Every write is idempotent, so re-importing
 * the same files is always safe.
 */
export default function ImportFlow() {
  const t = useTranslations("import.client");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [files, setFiles] = React.useState<ImportFile[]>([]);
  const [choices, setChoices] = React.useState<(ImportTarget | undefined)[]>([]);
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [pause, setPause] = React.useState<{ reason: Pause; throws: number }>({ reason: "stopped", throws: 0 });
  const [run, setRun] = React.useState<{ files: ReadyFile[]; covered: Map<string, string> } | null>(null);
  const [results, setResults] = React.useState<Map<string, ImportResult>>(() => new Map());
  const [progress, setProgress] = React.useState({ done: 0, total: 0, note: "" });
  // What the running loop reads and writes between awaits; render reads the state above instead.
  const loop = React.useRef({
    files: [] as ReadyFile[],
    queue: [] as ImportBatch[],
    results: new Map<string, ImportResult>(),
    done: 0,
    total: 0,
    retried: false,
    throws: 0,
    stop: false,
    wake: () => {},
  });
  const summaryRef = React.useRef<HTMLHeadingElement>(null);
  const busy = phase === "running" || phase === "stopping";
  // Resume re-sends the paused run's own queue, so its targets and files cannot change underneath it.
  const locked = busy || phase === "paused";
  const fileInput = React.useRef<HTMLInputElement>(null);

  // Counts are grouped ("1,234") in the page's language, with Latin digits in both.
  const num = (count: number) => count.toLocaleString(intlLocale(locale));
  const counted = (count: number) => ({ count, formatted: num(count) });

  function fileSummary(rows: FileRow[]): string {
    const skipped = (reason: FileRow["skip"]) => rows.filter((r) => r.skip === reason).length;
    const parts = [t("files.titles", counted(rows.filter((r) => r.send).length))];
    if (skipped("episode")) parts.push(t("files.episodesSkipped", counted(skipped("episode"))));
    if (skipped("notTitle")) parts.push(t("files.notTitlesSkipped", counted(skipped("notTitle"))));
    if (skipped("noId")) parts.push(t("files.noIdSkipped", counted(skipped("noId"))));
    if (skipped("unreadable")) parts.push(t("files.unreadableRows", counted(skipped("unreadable"))));
    return parts.join(" · ");
  }

  /** A refusal code from lib/libraryImport (or lib/csv) as a sentence. */
  function refusalText(refusal: ImportRefusal): string {
    if (refusal.code === "damaged") return t("refusals.damaged", { row: String(refusal.values.row) });
    if (refusal.code === "tooManyRows" || refusal.code === "tooManyEntries") {
      return t(`refusals.${refusal.code}`, { rows: num(refusal.values.rows) });
    }
    return t(`refusals.${refusal.code}`);
  }

  const timeLeft = (ms: number) =>
    ms < 60_000 ? t("progress.lessThanMinute") : t("progress.minutesLeft", counted(Math.ceil(ms / 60_000)));

  const ready = React.useMemo(() => {
    const ok = files.flatMap((f, i) => (f.ok ? [{ ...f, target: choices[i] }] : []));
    const sendable = ok.reduce((sum, f) => sum + f.rows.filter((r) => r.send).length, 0);
    if (ok.length === 0 || ok.some((f) => !f.target)) return { plan: null, total: sendable };
    const plan = { files: ok as ReadyFile[], ...importBatches(ok as ReadyFile[]) };
    return { plan, total: rowCount(plan.batches) };
  }, [files, choices]);

  const failedCount = React.useMemo(() => Array.from(results.values()).filter((r) => r.status === "failed").length, [results]);

  React.useEffect(() => {
    if (!busy) return;
    // The batches already written stay; only the report would be lost.
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  React.useEffect(() => {
    if (phase === "done") summaryRef.current?.focus();
  }, [phase]);

  React.useEffect(() => {
    const current = loop.current;
    return () => {
      // Leaving the page stops after the batch in flight.
      current.stop = true;
      current.wake();
    };
  }, []);

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    const today = todayIso();
    const read = await Promise.all(
      chosen.map((file) =>
        readImportFile(file, today).catch((): ImportFile => ({ ok: false, name: file.name, error: { code: "unreadable" } })),
      ),
    );
    setFiles(read);
    setChoices(read.map((f) => (f.ok ? f.target : undefined)));
    setRun(null);
    setPhase("idle");
  }

  function startOver() {
    const l = loop.current;
    l.queue = [];
    l.results = new Map();
    setFiles([]);
    setChoices([]);
    setRun(null);
    setResults(new Map());
    setPhase("idle");
    if (fileInput.current) fileInput.current.value = "";
  }

  function refreshLibrary() {
    router.refresh();
    void queryClient.invalidateQueries();
  }

  function halt(reason: Pause) {
    setPause({ reason, throws: loop.current.throws });
    setPhase("paused");
    refreshLibrary();
  }

  function failedBatches(): ImportBatch[] {
    const l = loop.current;
    const batches: ImportBatch[] = [];
    l.files.forEach((f, file) => {
      const rows = f.rows.flatMap((r) => (r.send && l.results.get(`${file}:${r.row}`)?.status === "failed" ? [r.send] : []));
      for (let i = 0; i < rows.length; i += IMPORT_BATCH) batches.push({ file, target: f.target, rows: rows.slice(i, i + IMPORT_BATCH) });
    });
    return batches;
  }

  async function drive() {
    const l = loop.current;
    l.stop = false;
    setPhase("running");
    const startedAt = Date.now();
    const doneAtStart = l.done;
    let sent = 0;
    const show = (note = "") => setProgress({ done: l.done, total: l.total, note });
    show();
    for (;;) {
      if (l.stop) return halt("stopped");
      const batch = l.queue[0];
      if (!batch) {
        const again = l.retried ? [] : failedBatches();
        if (again.length === 0) {
          setPhase("done");
          return refreshLibrary();
        }
        l.retried = true;
        l.total += rowCount(again);
        show(t("progress.retrying", counted(rowCount(again))));
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, RETRY_DELAY_MS);
          l.wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        l.queue = again;
        continue;
      }

      let answer: Awaited<ReturnType<typeof importRows>>;
      try {
        answer = await importRows({ target: batch.target, rows: batch.rows });
      } catch {
        l.throws += 1;
        return halt("network");
      }
      l.throws = 0;
      if ("error" in answer) {
        if (answer.error === "rateLimited") return halt("rateLimited");
        setPhase("signedOut");
        return void queryClient.invalidateQueries({ queryKey: ["user"] });
      }

      l.queue = l.queue.slice(1);
      for (const result of answer.results) l.results.set(`${batch.file}:${result.row}`, result);
      setResults(new Map(l.results));
      l.done += batch.rows.length;
      sent += 1;
      // The estimate starts from the second batch: the first includes TMDB's cold cache.
      show(sent >= 2 && l.queue.length ? timeLeft(((Date.now() - startedAt) / (l.done - doneAtStart)) * (l.total - l.done)) : "");
      // A whole batch failing means TMDB is down; in the retry pass, rows that fail again just stay listed.
      if (!l.retried && answer.results.every((r) => r.status === "failed")) return halt("tmdb");
    }
  }

  function start() {
    const plan = ready.plan;
    if (!plan || busy) return;
    Object.assign(loop.current, {
      files: plan.files,
      queue: plan.batches,
      results: new Map(),
      done: 0,
      total: ready.total,
      retried: false,
      throws: 0,
    });
    setRun({ files: plan.files, covered: plan.covered });
    setResults(new Map());
    void drive();
  }

  function retryFailed() {
    const l = loop.current;
    l.queue = failedBatches();
    l.total += rowCount(l.queue);
    void drive();
  }

  function stop() {
    loop.current.stop = true;
    loop.current.wake();
    setPhase("stopping");
  }

  const pauseCopy: Record<Pause, { title: string; description: string }> = {
    stopped: {
      title: t("pause.stoppedTitle"),
      description: t("pause.stoppedDescription", { total: progress.total, done: num(progress.done), formatted: num(progress.total) }),
    },
    network: {
      title: t("pause.networkTitle"),
      description: pause.throws > 1 ? t("pause.networkRepeated") : t("pause.networkDescription"),
    },
    rateLimited: { title: t("pause.rateLimitedTitle"), description: t("pause.rateLimitedDescription") },
    tmdb: { title: t("pause.tmdbTitle"), description: t("pause.tmdbDescription") },
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label className="font-medium" htmlFor="import-files">
          {t("files.label")}
        </label>
        <input
          accept=".csv,text/csv,.json,application/json"
          aria-describedby="import-files-help"
          className="text-sm text-muted file:me-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-default file:px-4 file:py-2 file:text-sm file:font-medium file:text-default-foreground hover:file:opacity-90 disabled:opacity-50"
          disabled={locked}
          id="import-files"
          ref={fileInput}
          multiple
          onChange={(event) => void choose(event)}
          type="file"
        />
        <p className="text-sm text-muted" id="import-files-help">
          {t("files.help")}
        </p>
      </div>

      {files.length > 0 && (
        <ul className="flex flex-col gap-3">
          {files.map((file, i) => (
            <li className="flex flex-col gap-2 rounded-[14px] bg-surface p-4" key={`${i}-${file.name}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-all font-medium" dir="ltr">
                  {file.name}
                </span>
                {file.ok && (
                  <Chip size="sm" variant="secondary">
                    {t("files.kind", { source: SOURCE_NAMES[file.source], target: choices[i] ?? "list" })}
                  </Chip>
                )}
              </div>
              {file.ok ? (
                <>
                  <p className="text-sm text-muted">{fileSummary(file.rows)}</p>
                  {file.warning && <p className="text-sm text-warning">{t(`warnings.${file.warning.code}`)}</p>}
                  {!file.fixed && (
                    <ImportAs
                      isDisabled={locked}
                      onChange={(target) => setChoices((prev) => prev.map((c, j) => (j === i ? target : c)))}
                      value={choices[i]}
                    />
                  )}
                </>
              ) : (
                <p className="text-sm text-danger">{refusalText(file.error)}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {files.length > 0 && (phase === "idle" || phase === "done") && (
        <Button className="self-start" isDisabled={!ready.plan || ready.total === 0} onPress={start}>
          {t("files.import", counted(ready.total))}
        </Button>
      )}

      {busy && (
        <div className="flex max-w-md flex-col gap-3">
          <ProgressBar maxValue={Math.max(progress.total, 1)} value={progress.done}>
            <Label>{t("progress.label")}</Label>
            <ProgressBar.Output />
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
          <p className="text-sm text-muted" role="status">
            {t("progress.count", { total: progress.total, done: num(progress.done), formatted: num(progress.total) })}
            {progress.note && ` · ${progress.note}`}
          </p>
          <Button className="self-start" isPending={phase === "stopping"} onPress={stop} variant="secondary">
            {phase === "stopping" ? t("progress.stopping") : t("progress.stop")}
          </Button>
        </div>
      )}

      {phase === "paused" && (
        <Alert role="alert" status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{pauseCopy[pause.reason].title}</Alert.Title>
            <Alert.Description>{pauseCopy[pause.reason].description}</Alert.Description>
            <div className="mt-2 flex gap-2">
              <Button onPress={() => void drive()} size="sm" variant="secondary">
                {t("pause.resume")}
              </Button>
              <Button onPress={startOver} size="sm" variant="ghost">
                {t("pause.startOver")}
              </Button>
            </div>
          </Alert.Content>
        </Alert>
      )}

      {phase === "signedOut" && (
        <Alert role="alert" status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("signedOut.title")}</Alert.Title>
            <Alert.Description>{t("signedOut.description")}</Alert.Description>
            <Link className={buttonVariants({ className: "mt-2 self-start", size: "sm", variant: "secondary" })} href={paths.auth()}>
              {t("signedOut.signIn")}
            </Link>
          </Alert.Content>
        </Alert>
      )}

      {phase === "done" && (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("done.title")}</Alert.Title>
            {failedCount > 0 && (
              <>
                <Alert.Description>{t("done.failed", counted(failedCount))}</Alert.Description>
                <Button className="mt-2 self-start" onPress={retryFailed} size="sm" variant="secondary">
                  {t("done.retry")}
                </Button>
              </>
            )}
          </Alert.Content>
        </Alert>
      )}

      {run && (phase === "paused" || phase === "signedOut" || phase === "done") && (
        <ImportReport covered={run.covered} files={run.files} headingRef={summaryRef} results={results} />
      )}
    </div>
  );
}

function ImportAs({
  value,
  onChange,
  isDisabled,
}: {
  value?: ImportTarget;
  onChange: (target: ImportTarget | undefined) => void;
  isDisabled: boolean;
}) {
  const t = useTranslations("import.client.files");
  return (
    <Select
      className="w-[180px]"
      isDisabled={isDisabled}
      onChange={(key) => onChange(key === "watchlist" || key === "watched" ? key : undefined)}
      placeholder={t("choose")}
      value={value ?? null}
    >
      <Label>{t("importAs")}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          <ListBox.Item id="watchlist" textValue={t("watchlist")}>
            {t("watchlist")}
            <ListBox.ItemIndicator />
          </ListBox.Item>
          <ListBox.Item id="watched" textValue={t("watched")}>
            {t("watched")}
            <ListBox.ItemIndicator />
          </ListBox.Item>
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
