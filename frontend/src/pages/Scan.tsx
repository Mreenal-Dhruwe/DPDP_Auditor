// New scan (/scan) and its progress (/scans/:id/progress), on the real API:
// POST /api/scan (zip upload or Git URL), then GET /api/scan/{id} every second.

import { FileArchive, GitBranch, ScanLine, UploadCloud } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type DragEvent, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { ApiError, getSamples, getScanStatus, startGitScan, startZipScan, type SampleInfo } from "../api";
import { GlowButton } from "../components/GlowButton";
import { SampleReportCard } from "../components/SampleReportCard";
import { Heading, Notice } from "../components/ui";
import { rememberScope } from "../lib/scope";
import { setExpiry } from "../lib/session";
import { useScrambledText } from "../lib/useScrambledText";
import type { ScanStatus } from "../types/contract";
import { ScanPixels } from "./ScanPixels";
import { ScanConsole } from "./ScanConsole";
import "./new-scan.css";

type Mode = "zip" | "git";

/** Same rules as the backend (scanner/ingest.py validate_git_url), checked before sending. */
function gitUrlProblem(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return "Only https URLs are accepted.";
    if (url.username || url.password) return "Remove the credentials from the URL.";
    if (url.search || url.hash || url.pathname.split("/").filter(Boolean).length < 2)
      return "Use the repository URL: https://host/owner/repository";
    return null;
  } catch {
    return "Enter an https repository URL, e.g. https://github.com/owner/repository";
  }
}

function NewScanTitle() {
  const title = "New scan";
  const scrambled = useScrambledText(title);
  return (
    <>
      <span className={scrambled === null ? undefined : "heading-title-hidden"}>{title}</span>
      {scrambled !== null && <span className="heading-scramble" aria-hidden="true">{scrambled}</span>}
    </>
  );
}

function ScanSourceTabs({ mode, disabled, onChange }: {
  mode: Mode;
  disabled: boolean;
  onChange: (mode: Mode) => void;
}) {
  const [hovered, setHovered] = useState<Mode | null>(null);
  const reduced = useReducedMotion();
  const glassX = hovered === "git" ? "100%" : "0%";
  const entryX = hovered === "git" ? "200%" : "-100%";

  return (
    <div
      className="scan-source-tabs"
      role="group"
      aria-label="Source"
      onPointerLeave={() => setHovered(null)}
      onPointerCancel={() => setHovered(null)}
    >
      <AnimatePresence>
        {!disabled && hovered && (
          <motion.span
            className="nav-glass"
            aria-hidden="true"
            initial={reduced ? false : { x: entryX, opacity: 0 }}
            animate={{ x: glassX, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 410, damping: 41, opacity: { duration: 0.16 } }}
          >
            <span className="nav-lens-surface" />
          </motion.span>
        )}
      </AnimatePresence>
      {(["zip", "git"] as const).map((source) => (
        <button
          type="button"
          key={source}
          aria-pressed={mode === source}
          disabled={disabled}
          onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(source); }}
          onClick={() => onChange(source)}
        >
          {source === "zip" ? <FileArchive aria-hidden="true" /> : <GitBranch aria-hidden="true" />}
          {source === "zip" ? "ZIP archive" : "Git URL"}
        </button>
      ))}
    </div>
  );
}

export function NewScan() {
  const { scanId: linkedScanId } = useParams();
  const navigate = useNavigate();
  const [startedId, setStartedId] = useState<string>();
  const scanId = linkedScanId ?? startedId;
  const [mode, setMode] = useState<Mode>("zip");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [openStep, setOpenStep] = useState<number | null>(null);
  const [samples, setSamples] = useState<SampleInfo[]>([]);
  useEffect(() => {
    let live = true;
    getSamples().then((list) => {
      const featured = ["juice-shop", "nodegoat", "target_app", "target_app_js"];
      if (live) setSamples(list.filter((sample) => featured.includes(sample.name)));
    }, () => {});
    return () => {
      live = false;
    };
  }, []);

  const choose = (chosen: File | undefined) => {
    setError(null);
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith(".zip") || chosen.size === 0) {
      setFile(null);
      setError(`"${chosen.name}" is not a non-empty .zip file. Zip the project folder first.`);
      return;
    }
    setFile(chosen);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (mode === "zip" && !file) return setError("Choose a .zip of the project to scan.");
    if (mode === "git") {
      const problem = gitUrlProblem(url);
      if (problem) return setError(problem);
    }
    if (busy || scanId) return;
    setBusy(true);
    setError(null);
    try {
      const { scan_id } = mode === "zip" ? await startZipScan(file!) : await startGitScan(url.trim());
      setStartedId(scan_id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
      setBusy(false);
    }
  };

  const scanning = busy || Boolean(scanId);
  function resetScan() {
    setStartedId(undefined);
    setBusy(false);
    if (linkedScanId) navigate("/scan", { replace: true });
  }

  return (
    <section className="page arrive new-scan">
      <Heading
        eyebrow="Read, never run"
        title={<NewScanTitle />}
        sub="Upload the source code or point to a public Git repository. Every finding is mapped to the DPDP Act, 2023 and the DPDP Rules, 2025."
      />
      <form className="panel scanform" onSubmit={submit} noValidate>
        {!scanning && <ScanPixels />}
        <div className="scan-inputs" inert={scanning}>
          <div className="scan-source-header">
            <h2 className="type-pixel">Repository source</h2>
            <ScanSourceTabs
              mode={mode}
              disabled={busy}
              onChange={(source) => {
                setMode(source);
                setError(null);
              }}
            />
          </div>

          {mode === "zip" ? (
            <label
              className={`dropzone${over ? " over" : ""}${file ? " chosen" : ""}`}
              onDragOver={(e: DragEvent) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e: DragEvent) => {
                e.preventDefault();
                setOver(false);
                if (!busy) choose(e.dataTransfer.files[0]);
              }}
            >
              <input
                type="file"
                accept=".zip,application/zip"
                aria-label="Choose a .zip of the project"
                data-testid="zip-input"
                disabled={busy}
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <span className="scan-upload-icon"><UploadCloud size={30} aria-hidden="true" /></span>
              <span className="scan-upload-copy">
                <strong className={file ? undefined : "type-pixel"}>{file ? file.name : "Drop a .zip of the project here"}</strong>
                <span>{file ? `${formatBytes(file.size)} · choose a different file` : import.meta.env.VITE_STATELESS ? "or browse files · up to 4 MB" : "or browse files"}</span>
              </span>
            </label>
          ) : (
            <label className="field">
              <span>Repository URL</span>
              <input
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={url}
                disabled={busy}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError(null);
                }}
              />
              <small>Public https repositories on GitHub, GitLab or Bitbucket. The clone is shallow and never executed.</small>
            </label>
          )}

          {error && (
            <div className="formerror">
              <Notice kind="error" title="Could not start the scan">
                {error}
              </Notice>
            </div>
          )}

          <div className="formactions">
            <GlowButton type="submit" tone="silver" disabled={busy}>
              <ScanLine aria-hidden="true" />
              Start scan
            </GlowButton>
          </div>
        </div>
        {scanning && <InlineScan scanId={scanId} target={mode === "zip" ? file?.name : url} onReset={resetScan} />}
      </form>

      <div className="scan-support">
        <section className="scaninfo">
          <h2 className="type-pixel">How the scan runs</h2>
          {[
            ["Ingest", "Unpack the zip or clone the repository into a temporary folder, deleted after the scan."],
            ["Find personal data", "Field names, synonyms and value patterns: Aadhaar, PAN, phone, email and more."],
            ["Check 28 rules", "Patterns, code structure, missing safeguards and configuration."],
            ["Map to the law", "Each finding cites the Act section, the Rule and the penalty cap."],
          ].map(([title, text], i) => (
            <div className="scan-disclosure" key={title}
              onPointerEnter={e => { if (e.pointerType === "mouse") setOpenStep(i); }}
              onPointerLeave={e => { if (e.pointerType === "mouse") setOpenStep(current => current === i ? null : current); }}>
              <button type="button" aria-expanded={openStep === i} aria-controls={`scan-step-${i}`}
                onClick={() => setOpenStep(current => current === i ? null : i)}>
                <span>{String(i + 1).padStart(2, "0")}</span>{title}
              </button>
              <div id={`scan-step-${i}`} className="scan-step-detail" aria-hidden={openStep !== i}>
                <div><p>{text}</p></div>
              </div>
            </div>
          ))}
          <small>
            Evidence in reports is masked. Scans are private to this tab and expire after 30 minutes or when you reload or leave.
          </small>
        </section>
        <section className="samplelist" id="samples" hidden={samples.length === 0}>
          <h2 className="type-pixel">Saved samples</h2>
          <p>
            Reports saved earlier from the command line. They are <b>not live scans</b> and are never deleted.
          </p>
          <ul className="samplecards samplecards-compact">
            {samples.map((sample) => <SampleReportCard key={sample.id} sample={sample} />)}
          </ul>
        </section>
      </div>
    </section>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const stages: Record<string, string> = {
  queued: "Queued", unpacking: "Unpacking the ZIP", cloning: "Cloning the repository",
  scanning: "Analyzing source", "writing reports": "Writing reports", done: "Report ready",
};

function InlineScan({ scanId, target, onReset }: { scanId?: string; target?: string; onReset: () => void }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    if (!scanId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await getScanStatus(scanId);
        if (!live) return;
        setStatus(next);
        setError(null);
        if (next.status === "done") {
          rememberScope({ scanId, target: next.target });
          setExpiry(scanId, next.expires_at);
          timer = setTimeout(() => navigate(`/scans/${scanId}`, { replace: true }), 450);
          return;
        }
        if (next.status === "failed") return;
      } catch (e) {
        if (!live) return;
        const err = e instanceof ApiError ? e : new ApiError(0, String(e));
        setError(err);
        if (err.status === 404 || err.status === 410) return; // unknown, expired or not this tab's: polling again will not help
      }
      timer = setTimeout(poll, 1000);
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [scanId, navigate]);


  const expired = error?.status === 404 || error?.status === 410;
  const failed = status?.status === "failed";
  const stage = status ? stages[status.step] ?? status.step : "Starting scan";

  return (
    <section className="scan-console" aria-label="Scan activity">
      <header>
        <h2 className="type-pixel" role="status">{failed ? "Scan failed" : expired ? "Scan unavailable" : stage}</h2>
        <span>{status?.target || target}</span>
      </header>
      {failed || expired ? (
        <div className="scan-console-error">
          <Notice kind="error" title={expired ? "This scan has expired or was not found" : `The scan failed while ${stage.toLowerCase()}`}>
            {status?.error ?? error?.message}
          </Notice>
          <button className="btn mint" type="button" onClick={onReset}>Start a new scan</button>
        </div>
      ) : (
        <>
          <ScanConsole done={status?.status === "done"} />
          <footer>{error ? <span role="status">{error.message} Retrying…</span> : "Simulated terminal"}</footer>
        </>
      )}
    </section>
  );
}
