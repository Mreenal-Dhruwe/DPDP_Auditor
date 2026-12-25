// Rule catalogue (/rules) from GET /api/rules: the 28 rules of rules/dpdp_rules.yml with
// their legal references, severity and whether a detector checks them automatically.

import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { ApiError, getCatalogue, type Catalogue, type RuleInfo } from "../api";
import { Heading, Notice, PageSkeleton, SeverityBadge } from "../components/ui";
import { StackedTable } from "../components/StackedTable";
import "./rules.css";

function CatalogueReveal({ text, delay = 0 }: { text: string; delay?: number }) {
  return text.split(" ").map((word, index) => (
    <Fragment key={index}>
      {index > 0 && " "}
      <span className="catalogue-mask">
        <span style={{ animationDelay: `${delay + index * 38}ms` }}>{word}</span>
      </span>
    </Fragment>
  ));
}

export function Rules() {
  const { hash } = useLocation();
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const category = params.get("cat") ?? "";
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    let live = true;
    getCatalogue().then(
      (c) => live && setCatalogue(c),
      (e: unknown) => live && setError(e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);

  if (error)
    return (
      <section className="page narrow arrive">
        <Heading eyebrow="Rules" title="Rule catalogue" />
        <Notice kind="error" title="The catalogue is unavailable">
          {error}
        </Notice>
      </section>
    );
  if (!catalogue) return <PageSkeleton label="Loading the rule catalogue…" />;

  const checked = new Set(catalogue.checked);
  const categories = [...new Set(catalogue.rules.map((r) => r.category))];
  const q = query.trim().toLowerCase();
  const rules = catalogue.rules.filter(
    (r) =>
      (!category || r.category === category) &&
      (!q || [r.id, r.title, r.category, ...r.law.act, ...r.law.rules, ...r.detects].some((s) => s.toLowerCase().includes(q))),
  );

  return (
    <section className="page arrive rule-catalogue">
      <Heading
        eyebrow="Rules"
        title={<CatalogueReveal text="Rule catalogue" />}
        sub={<CatalogueReveal delay={105} text={`${catalogue.rules.length} rules from rules/dpdp_rules.yml, the single source of each finding's legal meaning. ${checked.size} have an automated check.`} />}
      />
      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search rules" placeholder="Rule id, title, provision" value={query} onChange={(e) => set("q", e.target.value)} />
        </label>
        <label className="catalogue-category">
          <SlidersHorizontal size={16} aria-hidden="true" />
          <select aria-label="Category" value={category} onChange={(e) => set("cat", e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </label>
        <span className="tablemeta inline tabular" aria-live="polite">
          {rules.length} of {catalogue.rules.length}
        </span>
      </div>
      {rules.length ? (
        <StackedTable key={JSON.stringify([query, category, hash])} rows={rules} pageSize={7}
          heading="Rule" initialIndex={rules.findIndex(rule => rule.id === hash.slice(1))}>
          {(rule, expand, count) => (
            <RuleRow key={rule.id} rule={rule} automated={checked.has(rule.id)} expand={expand}
              count={count} linked={hash === `#${rule.id}`} />
          )}
        </StackedTable>
      ) : <p className="emptyrow">No rule matches.</p>}
    </section>
  );
}

function RuleRow({ rule, automated, expand, count, linked }: {
  rule: RuleInfo;
  automated: boolean;
  expand?: () => void;
  count: number;
  linked: boolean;
}) {
  const [open, setOpen] = useState(linked);
  const revealed = open && !expand;
  const detailsId = `details-${rule.id}`;
  return (
    <tr id={rule.id}>
      <td>
        <button className="catalogue-title" aria-expanded={revealed}
          aria-controls={expand ? "audit-page-rows" : detailsId}
          aria-label={expand ? `Show ${count} rules starting with ${rule.title}` : undefined}
          onClick={expand ?? (() => setOpen(!open))}>
          <span className="mono rule-roll" data-category={rule.category}><span>{rule.id}</span></span>
          <span className="rule-roll"><span>{rule.title}</span></span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        <div className="rule-reveal" id={detailsId} inert={!revealed}>
          <div>
            <div className="catalogue-content">
              <div className="catalogue-meta">
                <span>{rule.category}</span>
                <SeverityBadge severity={rule.severity} />
                <span>{automated ? "Automated check" : "Manual check"}</span>
              </div>
              <ul>{rule.detects.map(text => <li key={text}>{text}</li>)}</ul>
              <div className="chips">
                {[...rule.law.act, ...rule.law.rules].map(ref => <span key={ref} className="chip law">{ref}</span>)}
              </div>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}
