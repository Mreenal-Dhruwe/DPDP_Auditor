// Workspace frame with the current scan's scope and floating navigation.
// Links follow the scan or saved sample in the URL, else the last scan this tab opened.
// With neither there is no report to point at: those items are disabled, never a default report.

import { BookOpen, ChevronRight, Columns3, FileChartColumn, House, LayoutDashboard, Library, ScanLine } from "lucide-react";
import { useLayoutEffect } from "react";
import { Outlet, useLocation, useParams } from "react-router";
import { scanBase } from "../lib/paths";
import { isSample, useLastScope } from "../lib/scope";
import { ToastProvider } from "../lib/toast";
import { WorkspaceDock } from "./WorkspaceDock";

type Page = "overview" | "scan" | "findings" | "report" | "samples" | "rules";

function pageOf(pathname: string): { page: Page; label: string } {
  if (pathname === "/scan" || pathname.endsWith("/progress")) return { page: "scan", label: "New scan" };
  if (pathname.startsWith("/rules")) return { page: "rules", label: "Rule catalogue" };
  if (pathname === "/samples") return { page: "samples", label: "Saved samples" };
  if (/^\/(scans|samples)\/[^/]+\/findings/.test(pathname)) return { page: "findings", label: "Findings" };
  if (/^\/(scans|samples)\/[^/]+\/report/.test(pathname)) return { page: "report", label: "Report" };
  return { page: "overview", label: "Overview" };
}

export function Shell() {
  const location = useLocation();
  const { scanId: routeScan, name: sampleRoute } = useParams();
  const last = useLastScope();
  const scanId = routeScan ?? (sampleRoute ? `sample-${sampleRoute}` : undefined) ?? last?.scanId ?? null;
  const base = scanId ? scanBase(scanId) : null;
  const target = sampleRoute ?? (last && last.scanId === scanId ? last.target : "");
  const { page, label } = pageOf(location.pathname);

  // New page, top of the page - but opening or closing the evidence drawer is not a new page.
  const pageKey = (location.state as { board?: { pathname: string } } | null)?.board?.pathname ?? location.pathname;
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pageKey]);

  const nav = [
    { to: "/", label: "Home", icon: House },
    { to: base, label: "Overview", icon: LayoutDashboard, active: page === "overview" },
    { to: "/scan", label: "New scan", icon: ScanLine, active: page === "scan" },
    { to: base && `${base}/findings`, label: "Findings", icon: Columns3, active: page === "findings" },
    { to: base && `${base}/report`, label: "Report", icon: FileChartColumn, active: page === "report" },
    { to: "/samples", label: "Saved samples", icon: Library, active: page === "samples" },
    { to: "/rules", label: "Rule catalogue", icon: BookOpen, active: page === "rules" },
  ];

  return (
    <ToastProvider>
      <div className="workspace">
        <a className="skip" href="#content">
          Skip to content
        </a>
        <WorkspaceDock items={nav}>
          <div className="crumb">
            <span>DPDP Auditor</span>
            <ChevronRight aria-hidden="true" />
            <span>{label}</span>
            {scanId && (page === "overview" || page === "findings" || page === "report") && (
              <span className={`scope${isSample(scanId) ? " sample" : ""}`}>
                {isSample(scanId) ? "Saved sample" : "Scan"}
                {target && (
                  <>
                    {" · "}
                    <b>{target}</b>
                  </>
                )}
              </span>
            )}
          </div>
        </WorkspaceDock>
        <main id="content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </ToastProvider>
  );
}
