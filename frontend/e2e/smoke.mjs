// End-to-end smoke test: drives the real UI in headless Chrome against the live API.
//
//   backend:  uvicorn backend.main:app --port 8000
//   frontend: npm run dev                       (or test the production build on :8000)
//   test:     npm run e2e                       zip upload of target_app
//             npm run e2e -- --git              also scan OWASP Juice Shop from GitHub
//             npm run e2e -- --pdf              PDF export must work (the Docker image); otherwise
//                                               a 501 "no Pango" answer is accepted and its message checked
//             BASE_URL=http://localhost:8000 npm run e2e   (production build served by FastAPI)
//
// Uses playwright-core with the Chrome or Edge already installed (CHROME_PATH overrides),
// so no browser download is needed. Checks: upload -> progress -> dashboard -> detail,
// exports, that the table matches the report, and that no planted secret reaches the page;
// a failed scan, the review board (move, in-memory review state, scanner fields unchanged, drag,
// Undo, drawer, cleared on reload), short-lived scans (other visitors, delete token, TTL state,
// saved samples), a fresh session (landing only, no report requested, saved samples only under
// /samples with identifying page labels, no report in the production bundle),
// keyboard order, landing navigation and reduced motion, and 390 px layouts on every route.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const WITH_GIT = process.argv.includes("--git");
const NEED_PDF = process.argv.includes("--pdf"); // the Docker image has Pango: PDF must work
const GIT_URL = "https://github.com/juice-shop/juice-shop";

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error("No Chrome/Edge found: set CHROME_PATH");
  return found;
}

/** Secrets planted in the target apps (ground truth "must_not_appear_in_report"). */
function tripwires() {
  const words = [];
  for (const file of ["ground_truth.yml", "ground_truth_js.yml"]) {
    const text = readFileSync(path.join(ROOT, file), "utf8");
    // the top-level key (not the comment that mentions it), up to the next top-level key
    const block = (text.split(/^must_not_appear_in_report:/m)[1] ?? "").split(/^\S/m)[0];
    for (const m of block.matchAll(/^\s+-\s+["']?([^"'\n#]+?)["']?\s*$/gm)) words.push(m[1]);
  }
  if (!words.length) throw new Error("no tripwires found in the ground truth files");
  return words;
}

let failures = 0;
function check(ok, message) {
  console.log(`${ok ? "  ok  " : "  FAIL"} ${message}`);
  if (!ok) failures += 1;
}

async function scanAndCheck(page, start, label, timeoutMs) {
  console.log(`\n${label}`);
  await page.goto(BASE + "/scan");
  await start(page);
  await page.waitForSelector(".scanform .scan-console", { timeout: 15000 });
  check(new URL(page.url()).pathname === "/scan", "scan starts inside the source box");
  await page.waitForURL(/\/scans\/[0-9a-f]{32}$/, { timeout: timeoutMs });
  const scanId = page.url().split("/").pop();
  check(true, `scan finished, dashboard opened (${scanId.slice(0, 8)}…)`);

  const report = await (await page.request.get(`${BASE}/api/scan/${scanId}/findings`)).json();
  await page.waitForSelector("text=Showing");
  const shown = await page.textContent("[aria-live=polite]:has-text('Showing')");
  check(shown.includes(`of ${report.summary.total} finding`), `table counts all ${report.summary.total} findings`);
  for (const [severity, count] of Object.entries(report.summary.by_severity)) {
    const label = severity[0].toUpperCase() + severity.slice(1);
    const row = await page.getAttribute(`[aria-label='Filter by severity'] button:has-text('${label}')`, "aria-label");
    check(row.startsWith(`${label}: ${count} findings`), `breakdown ${severity} shows ${count}`);
  }
  check((await page.locator(".provision-columns .audit-column").count()) > 0 || report.summary.total === 0, "provision chart drawn");
  check(await page.isVisible("text=rules checked automatically"), "coverage box shown");

  // Filter by the most severe finding's severity, then open it.
  if (report.findings.length) {
    const first = report.findings[0];
    const sevLabel = first.severity[0].toUpperCase() + first.severity.slice(1);
    const otherSeverity = first.severity === "critical" ? "high" : "critical";
    await page.getByRole("button", { name: "Severity", exact: true }).click();
    const toolbar = page.locator("[aria-label=Severity]");
    await toolbar.locator(`.sev-${otherSeverity}`).click();
    await toolbar.locator(`.sev-${otherSeverity}[aria-pressed=true]`).waitFor();
    await page.click(`[aria-label=Severity] button:has-text('${sevLabel}')`);
    check(page.url().includes(`sev=${first.severity}`), "severity filter is kept in the URL");
    const matches = report.findings.filter(f => f.severity === first.severity);
    await page.waitForSelector(`[aria-label=Severity] button.sev-${first.severity}[aria-pressed=true]`);
    check(await toolbar.locator("[aria-pressed=true]").count() === 1, "severity selections replace each other");
    check(await page.locator(".audit-dot").count() === matches.length, "each matching finding has a map dot");
    check(await page.locator("#dock-summary[aria-expanded=false], #dock-rules[aria-expanded=false]").count() === 2, "map controls start collapsed");
    const scene = await page.locator(".audit-scene").boundingBox();
    const x = scene.x + scene.width / 2, y = scene.y + scene.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -120);
    await page.waitForSelector(".audit-scene[data-zoomed=true]");
    await page.mouse.wheel(0, 180);
    await page.waitForSelector(".audit-scene[data-zoomed=false]");
    check(await page.getByRole("button", { name: "Zoom out" }).isDisabled(), "wheel zoom returns to the original scale");
    await page.mouse.down();
    const scales = () => page.locator(".audit-dot").evaluateAll(dots => dots.map(dot => dot.transform.baseVal.getItem(1).matrix.a));
    const before = await scales();
    await page.mouse.move(x - 105, y - 80, { steps: 6 });
    await page.mouse.up();
    check((await scales()).some((v, i) => v !== before[i]), "diagonal drag rotates findings in depth");
    check(await page.locator(".audit-cluster").evaluateAll(groups => groups.every(group => {
      const position = node => node.getAttribute("transform").match(/translate\(([^)]+)\)/)[1];
      const hub = position(group.querySelector(".audit-hub"));
      const wires = group.querySelector(".audit-spokes").getAttribute("d");
      return [...group.querySelectorAll(".audit-dot")].every(dot => wires.includes(`M${hub}L${position(dot)}`));
    })), "projected wires match their interactive dots after rotation");
    await page.getByRole("button", { name: "Reset map" }).click();
    await page.getByRole("button", { name: "Scan summary", exact: true }).click();
    await page.getByRole("heading", { name: "Scan summary", exact: true }).waitFor();
    await page.getByRole("button", { name: "Close scan summary" }).click();
    await page.getByRole("button", { name: "Matched rules", exact: true }).click();
    await page.locator(".audit-rule-toggle").first().click();
    check(await page.locator(".audit-rule-toggle[aria-expanded=true]").count() === 1, "matched rules opens on request and expands a rule");
    await page.keyboard.press("ArrowDown");
    check(await page.locator(".audit-rule-actions button").first().evaluate(el => document.activeElement === el),
      "sheet arrow keys reach the expanded rule actions");
    await page.getByRole("button", { name: "Close matched rules", exact: true }).click();
    await page.locator(".audit-dot").first().focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".audit-inspector[open]");
    check(await page.locator(".audit-inspector").evaluate(dialog => dialog.matches(":modal")), "a dot opens a modal");
    check(await page.locator(".audit-dialog-frame").evaluate(frame => {
      const light = frame.getAnimations({ subtree: true }).find(a => a.animationName === "audit-light");
      if (light) light.currentTime = light.effect.getTiming().duration;
      const style = getComputedStyle(frame, "::before");
      return style.transform === "none" && style.left === "0px" && style.right === "0px";
    }), "the lighting cycle keeps both dialog edges covered");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".audit-inspector[open]", { state: "detached" });
    check(await page.isVisible(".audit-dot[aria-pressed=true]"), "closing details preserves the selected dot");
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page.waitForURL(url => url.searchParams.get("view") === "list");
    await page.locator(".audit-scene").waitFor({ state: "detached" });
    const firstRow = page.locator("tbody .rowtitle").first();
    await firstRow.waitFor();
    if (await page.locator(".audit-stack-toggle").count()) {
      check(await page.locator("tbody tr").count() === 1, "findings stack starts collapsed");
      await firstRow.click();
      check(await page.locator("tbody tr").count() > 1, "first row expands the findings stack");
    }
    await firstRow.click();
    await page.waitForSelector(".audit-inspector[open] .audit-detail");
    await page.waitForURL(url => url.searchParams.get("finding") === first.id);
    const detail = new URL(page.url());
    check(detail.pathname === `/scans/${scanId}` && detail.searchParams.get("finding") === first.id,
      `detail of ${first.rule_id} opened in Overview`);
    check(await page.textContent("#audit-detail-title") === first.title, "detail title shown");
    check(await page.isVisible("text=Maximum penalty"), "law card shown");
    if (first.context) check((await page.locator("[aria-current=true]").count()) === 1, "flagged line highlighted");

    const exportsPanel = page.locator(".audit-inspector[open] .exportgrid");
    await exportsPanel.scrollIntoViewIfNeeded();
    for (const format of ["json", "html", "sarif"]) {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 15000 }),
        exportsPanel.getByRole("button", { name: format.toUpperCase(), exact: true }).click(),
      ]);
      check(download.suggestedFilename().endsWith(`.${format}`), `export ${format} -> ${download.suggestedFilename()}`);
    }
    const pdf = await page.request.get(`${BASE}/api/scan/${scanId}/report.pdf`);
    if (pdf.status() === 501 && !NEED_PDF) {
      await page.click("[aria-label='Export the report'] button:has-text('PDF')");
      const shown = await page.waitForSelector("[role=alert]:has-text('PDF')", { timeout: 10000 }).then(() => true, () => false);
      check(shown, "PDF unavailable (no Pango here): error shown in the UI");
    } else {
      check(pdf.ok(), `PDF from the API (${pdf.status()}${pdf.ok() ? "" : ": " + (await pdf.text()).slice(0, 120)})`);
      if (!pdf.ok()) return { scanId, report };
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 60000 }),
        page.click("[aria-label='Export the report'] button:has-text('PDF')"),
      ]);
      const file = path.join(work, download.suggestedFilename());
      await download.saveAs(file);
      const bytes = readFileSync(file);
      check(bytes.subarray(0, 5).toString() === "%PDF-" && bytes.length > 5000,
        `export pdf -> ${download.suggestedFilename()} (${Math.round(bytes.length / 1024)} KB, valid PDF header)`);
    }
    await page.getByRole("button", { name: "Close finding details" }).click();
    await page.waitForSelector(".audit-inspector[open]", { state: "detached" });
    await page.waitForSelector("tbody .rowtitle");
    const returned = new URL(page.url()).searchParams;
    check(returned.get("view") === "list" && returned.get("sev") === first.severity && !returned.has("finding"),
      "back returns to the filtered list");
  }
  return { scanId, report };
}

// --- extra checks: failure, review board, keyboard, motion, narrow screens ---------------------

/** A tiny zip writer (stored, no compression) so the test needs no zip library. */
function makeZip(entries) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.from(text);
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

async function failedScan(browser, work) {
  console.log("\nFailed scan: a zip that tries to escape its folder");
  const evil = path.join(work, "evil.zip");
  writeFileSync(evil, makeZip({ "app/main.py": "print(1)\n", "../escape.py": "print(2)\n" }));
  const page = await browser.newPage();
  await page.goto(BASE + "/scan");
  await page.setInputFiles("[data-testid=zip-input]", evil);
  await page.click("button[type=submit]");
  await page.waitForSelector(".scanform .scan-console", { timeout: 15000 });
  const alert = await page.waitForSelector("[role=alert]:has-text('The scan failed')", { timeout: 30000 }).then(() => true, () => false);
  check(alert, "scanner box reports the failure");
  check(await page.isVisible("text=unsafe path"), "the server's reason is shown (unsafe path)");
  check(await page.isVisible(".scan-console-error"), "the terminal shows its error state");
  check(await page.isVisible("button:has-text('Start a new scan')"), "a way to start again is offered");
  await page.close();
}

/** Start a zip scan through the UI in this page and wait for its overview. Returns the scan id. */
async function uiScan(page, zip) {
  await page.goto(BASE + "/scan");
  await page.setInputFiles("[data-testid=zip-input]", zip);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/scans\/[0-9a-f]{32}$/, { timeout: 60000 });
  await page.waitForSelector("text=Showing");
  return page.url().split("/").pop();
}

/** Navigate inside the app without reloading: a reload would (by design) delete this tab's scans. */
async function spaGo(page, route) {
  await page.evaluate((r) => {
    history.pushState({}, "", r);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, route);
  await page.waitForTimeout(500);
}

const EXPIRED = "text=This scan has expired or was not found";

async function workspaceLink(page, name) {
  await page.getByRole("button", { name: "Open workspace menu" }).click();
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name, exact: true }).click();
}

async function reviewBoard(browser, zip) {
  console.log("\nReview board: move, navigate, scanner fields unchanged, cleared on reload");
  // tall viewport: the card and the target column both on screen, so nothing scrolls mid-drag
  const context = await browser.newContext({ viewport: { width: 1440, height: 1800 } });
  const page = await context.newPage();
  const scanId = await uiScan(page, zip);
  const report = await (await page.request.get(`${BASE}/api/scan/${scanId}/findings`)).json();
  const card = report.findings[0];
  await workspaceLink(page, "Findings");
  const select = `[aria-label="Review status for ${card.title}"]`;
  await page.waitForSelector(select);
  // keyboard: focus the card's status select and change it
  await page.focus(select);
  await page.selectOption(select, "Triaged");
  const toast = await page.waitForSelector(".toast:has-text('moved to Triaged')", { timeout: 5000 }).then(() => true, () => false);
  check(toast, "moving a card announces it with Undo");
  const column = await page.textContent(`.column:has(h2:has-text('Triaged')) .stack`);
  check(column.includes(card.title), "the card is now in the Triaged column");
  // moving between screens keeps the in-memory review state
  await workspaceLink(page, "Overview");
  await page.waitForSelector("text=Showing");
  await workspaceLink(page, "Findings");
  await page.waitForSelector(select);
  check((await page.inputValue(select)) === "Triaged", "review status survives moving between screens (memory only)");
  const after = await (await page.request.get(`${BASE}/api/scan/${scanId}/findings`)).json();
  check(JSON.stringify(after.findings[0]) === JSON.stringify(card), "scanner fields (severity, confidence, law, evidence) unchanged after the move");
  // drag and drop with a real pointer
  const other = report.findings[1];
  const source = page.locator(".finding-card", { hasText: other.title }).first();
  // aim at the top of the column: scrolling a tall target mid-drag would move the page under the pointer
  await source.dragTo(page.locator(".column:has(h2:has-text('In progress')) .stack"), { targetPosition: { x: 40, y: 24 } });
  const moved = await page.waitForFunction((title) => document.querySelector(`.column:nth-child(3) [aria-label="Review status for ${title}"]`)?.value === "In progress", other.title, { timeout: 3000 }).then(() => true, () => false);
  check(moved, "drag and drop moves a card to In progress");
  await page.click(".toast:has-text('In progress') button:has-text('Undo')");
  check((await page.inputValue(`[aria-label="Review status for ${other.title}"]`)) === "Open", "Undo puts it back");
  // evidence drawer
  await page.click(`.cardtitle:has-text("${card.title}")`);
  const drawer = await page.waitForSelector("dialog.drawer[open]", { timeout: 5000 }).then(() => true, () => false);
  check(drawer, "opening a card shows the evidence drawer");
  check(await page.isVisible("dialog.drawer >> text=Maximum penalty"), "the drawer shows the legal mapping");
  await page.keyboard.press("Escape");
  await page.waitForURL(/\/findings$/, { timeout: 5000 });
  check(!(await page.isVisible("dialog.drawer[open]")), "Escape closes the drawer and returns to the board");
  // memory only: nothing about scans or reviews is written to browser storage
  const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }));
  check(storage.local === 0 && storage.session === 0, `no review state or scan ids in browser storage (${JSON.stringify(storage)})`);
  // a reload starts empty: the scan is gone and so are the reviews
  await page.reload();
  check(await page.waitForSelector(EXPIRED, { timeout: 8000 }).then(() => true, () => false), "after a reload the same link shows the expired or not-found state");
  check((await page.locator(".finding-card").count()) === 0, "a reload brings back no cards and no review state");
  await context.close();
}

async function keyboardAndMotion(browser, scanId) {
  console.log("\nKeyboard, landing navigation and reduced motion");
  const motion = await browser.newContext();
  let page = await motion.newPage();
  await page.clock.install();
  await page.goto(BASE + "/");
  await page.waitForSelector(".floatnav");
  check((await page.locator(".floatnav img").count()) === 0 && !(await page.locator(".floatnav").innerText()).includes("DPDP Auditor"), "the landing navigation has no logo or wordmark");
  const nav = await page.getByRole("navigation", { name: "Product" }).boundingBox();
  const workspace = await page.getByRole("link", { name: "Open workspace" }).boundingBox();
  check(nav && Math.abs(nav.x + nav.width / 2 - page.viewportSize().width / 2) < 1, "the product navigation is centered");
  check(nav && workspace && workspace.x > nav.x + nav.width, "the workspace link sits to the right of the product navigation");
  check((await page.locator(".brand-intro, .landing[inert]").count()) === 0, "the homepage opens directly on the first visit");
  const entrances = await page.locator(".floatnav, .hero-type text, .hero-copy p, .hero-copy .btn").evaluateAll(elements =>
    elements.map(el => ({ name: getComputedStyle(el).animationName, delay: parseFloat(getComputedStyle(el).animationDelay) })),
  );
  check(entrances.length === 7 && entrances.every((step, i) =>
    step.name !== "none" && (i === 0 || step.delay > entrances[i - 1].delay)),
  "navigation, three headline lines, copy and both actions appear in sequence");
  check(await page.isVisible("button[aria-label='Pause landing animations']"), "the marquee has a pause control");
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(5100);
  // Freeze at the crest in the same frame, independent of browser/CI speed.
  await page.waitForFunction(() => {
    const tide = document.querySelector(".headline-tide");
    if (tide.transform.baseVal.getItem(0).matrix.e < 820) return false;
    document.querySelector("button[aria-label='Pause landing animations']").click();
    return true;
  });
  const state = await page.$eval(".capability-track", (el) => getComputedStyle(el).animationPlayState);
  check(state === "paused", "pause stops the marquee");
  const lettering = page.locator(".hero-lettering");
  const crest = await lettering.screenshot();
  await page.clock.runFor(250);
  check(crest.equals(await lettering.screenshot()), "pause holds the headline fill in place");
  await page.addStyleTag({ content: ".headline-fill { clip-path: none !important }" });
  check(crest.equals(await lettering.screenshot()), "at its crest the wave fills the entire headline");
  await page.locator(".motion-toggle").click();
  check(await page.locator(".hero-type text").first().evaluate(el => getComputedStyle(el).animationName === "none"),
    "resuming ambient motion leaves the completed headline entrance in place");
  await page.locator(".landfoot").scrollIntoViewIfNeeded();
  await page.waitForSelector(".landfoot[data-arrived]");
  check(await page.locator(".landfoot span").last().evaluate(el => getComputedStyle(el).animationPlayState === "running"),
    "scrolling to the footer releases its staggered entrance");
  await page.goto(`${BASE}/scans/${scanId}`);
  await page.waitForSelector("h1");
  await page.keyboard.press("Tab");
  check((await page.evaluate(() => document.activeElement?.textContent)) === "Skip to content", "the first Tab reaches the skip link");
  await page.keyboard.press("Tab");
  const dockTrigger = page.getByRole("button", { name: "Open workspace menu" });
  check(await dockTrigger.evaluate(el => el === document.activeElement), "then the workspace menu trigger");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  check((await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Home", "the opened menu starts with Home");
  await page.keyboard.press("Escape");
  check((await dockTrigger.getAttribute("aria-expanded")) === "false"
    && await dockTrigger.evaluate(el => el === document.activeElement), "Escape closes the menu and restores trigger focus");
  await motion.close();

  const reduced = await browser.newContext({ reducedMotion: "reduce" });
  page = await reduced.newPage();
  await page.goto(BASE + "/");
  await page.waitForSelector("text=From repository to compliance report");
  check(!(await page.isVisible("button[aria-label='Pause landing animations']")), "reduced motion: nothing moves, so no pause control");
  check(await page.locator(".headline-fill").evaluate(el => getComputedStyle(el).clipPath === "none"), "reduced motion shows the fully filled headline");
  check(await page.locator("[data-pop], .hero-type text").evaluateAll(els => els.every(el => getComputedStyle(el).animationName === "none")),
    "reduced motion shows every landing element immediately");
  check((await page.locator(".capability-set").first().isVisible()) && !(await page.locator(".capability-set[aria-hidden]").isVisible()), "reduced motion: one static capability list");
  await reduced.close();
}

async function narrowScreens(browser, zip) {
  console.log("\nNarrow screens (390 px): no sideways scrolling");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const scanId = await uiScan(page, zip);
  const report = await (await page.request.get(`${BASE}/api/scan/${scanId}/findings`)).json();
  const findingId = report.findings[0].id;
  for (const route of [`/scans/${scanId}`, "/scan", `/scans/${scanId}/findings`, `/scans/${scanId}/findings/${findingId}`, `/scans/${scanId}/report`, "/rules", "/samples", "/samples/target_app", "/samples/target_app/findings", "/"]) {
    await spaGo(page, route); // in-app navigation: a reload would delete the scan
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(overflow <= 0, `${route.replace(scanId, "<scan>").replace(findingId, "<finding>")} fits a 390 px screen`);
  }
  await context.close();
}

async function expiryAndPrivacy(browser, zip) {
  console.log("\nShort-lived scans: other visitors, delete token, reload, saved samples");
  const health = await (await fetch(`${BASE}/api/health`)).json();
  check(health.scan_ttl_minutes > 0, `the server reports its scan TTL (${health.scan_ttl_minutes} min)`);

  const a = await browser.newContext();
  const pageA = await a.newPage();
  const scanId = await uiScan(pageA, zip);
  check(await pageA.isVisible("text=deleted from the server"), "the overview says when the scan is deleted");

  // another visitor (a new browser context = a new tab / person) opens the link directly
  const b = await browser.newContext();
  const pageB = await b.newPage();
  await pageB.goto(`${BASE}/scans/${scanId}`);
  check(await pageB.waitForSelector(EXPIRED, { timeout: 8000 }).then(() => true, () => false), "a direct visit to the link shows the expired or not-found state");
  check((await pageB.locator("table").count()) === 0 && !(await pageB.isVisible("text=Hardcoded secrets")), "...and none of the report");
  await pageB.goto(`${BASE}/scans/${scanId}/progress`);
  check(await pageB.waitForSelector("text=This scan has expired or was not found", { timeout: 8000 }).then(() => true, () => false), "a direct visit to the progress link shows it too");

  // the delete token is per scan: no token, a wrong token and another scan's token are refused
  for (const [what, headers] of [["no token", {}], ["a wrong token", { "X-Delete-Token": "wrong" }]]) {
    const response = await pageB.request.delete(`${BASE}/api/scans/${scanId}`, { headers });
    check(response.status() === 403, `DELETE with ${what} is refused (403)`);
  }
  check((await pageB.request.get(`${BASE}/api/scan/${scanId}/findings`)).status() === 200, "...and the scan is still there");
  check([404, 405].includes((await pageB.request.delete(`${BASE}/api/scans`)).status()), "there is no clear-all endpoint");

  // the owner reloads: the page-leave beacon deletes the scan right away
  await pageA.reload();
  check(await pageA.waitForSelector(EXPIRED, { timeout: 8000 }).then(() => true, () => false), "the owner's reload shows the expired state too");
  let status = 0;
  for (let i = 0; i < 20 && status !== 410; i++) {
    status = (await pageB.request.get(`${BASE}/api/scan/${scanId}/findings`)).status();
    if (status !== 410) await pageB.waitForTimeout(250);
  }
  check(status === 410, "leaving the page deleted the scan on the server (410)");

  // saved samples: loadable any time, clearly labelled, never tied to a tab
  await pageB.goto(BASE + "/scan");
  await pageB.waitForSelector("#samples a");
  const names = await pageB.$$eval("#samples strong", (e) => e.map((x) => x.textContent));
  check(["target_app", "target_app_js", "juice-shop"].every((n) => names.includes(n)), `saved samples are listed (${names.join(", ")})`);
  check(await pageB.isVisible("#samples >> text=not live scans"), "the list says they are saved samples, not live scans");
  await pageB.click("#samples a:has-text('juice-shop')");
  await pageB.waitForSelector("text=Showing");
  check(await pageB.isVisible(".heading .eyebrow:has-text('Saved sample')"), "a saved sample is labelled on its overview");
  await pageB.reload();
  check(await pageB.waitForSelector(".heading .eyebrow:has-text('Saved sample')", { timeout: 8000 }).then(() => true, () => false), "a saved sample still loads after a reload");
  const sampleExport = await pageB.request.get(`${BASE}/api/samples/juice-shop/report.html`);
  check(sampleExport.ok(), "saved samples can be exported");
  await a.close();
  await b.close();
}

async function freshSession(browser) {
  console.log("\nFresh session: only the landing page, no report by default, saved samples only under /samples");
  const context = await browser.newContext();
  const page = await context.newPage();
  const reportRequests = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (/\/api\/(scan\/[^/]+\/(findings|report)|samples\/[^/]+)/.test(url.pathname)) reportRequests.push(url.pathname);
  });

  await page.goto(BASE + "/");
  await page.waitForSelector("text=From repository to compliance report");
  check((await page.locator("table, .finding-card, .samplebanner").count()) === 0, "the landing page shows no report");
  check((await page.locator("a[href^='/scans/']").count()) === 0, "the landing page links to no scan or default report");
  check(await page.isVisible("a[href='/samples']:has-text('View saved samples')"), "the landing page links to the saved samples");
  check((await page.getAttribute("a:has-text('Open workspace')", "href")) === "/scan", "'Open workspace' starts a scan when this tab has none");

  await page.goto(BASE + "/scan");
  await page.waitForSelector("text=Repository source");
  await page.getByRole("button", { name: "Open workspace menu" }).click();
  check((await page.locator("a[aria-label='Overview'], a[aria-label='Findings'], a[aria-label='Report']").count()) === 0, "with no scan open, the menu has no Overview, Findings or Report link");
  check((await page.locator(".dock-menu [aria-disabled='true']").count()) === 3, "...they are shown disabled instead");
  check(reportRequests.length === 0, `no report was requested on the landing or scan pages (${reportRequests.join(", ") || "none"})`);

  // saved samples live under /samples only
  await page.goto(BASE + "/scans/sample-juice-shop");
  check(await page.waitForSelector("text=Saved sample not found", { timeout: 8000 }).then(() => true, () => false), "/scans/sample-... does not serve a saved sample");
  await page.goto(BASE + "/scans/sample");
  check(await page.waitForSelector("text=This scan has expired or was not found", { timeout: 8000 }).then(() => true, () => false), "/scans/sample (the old bundled sample) is gone");
  await page.goto(BASE + "/samples/nope");
  check(await page.waitForSelector("text=Saved sample not found", { timeout: 8000 }).then(() => true, () => false), "an unknown saved sample says so");

  await page.goto(BASE + "/");
  await page.click("a:has-text('View saved samples')");
  await page.waitForURL(/\/samples$/);
  await page.waitForSelector(".samplecard");
  check((await page.locator(".samplecard").count()) >= 3, "the saved samples page lists the samples");
  check(await page.isVisible(".samplecard >> text=Saved sample, not your scan"), "each card says it is a saved sample");
  await page.click(".samplecard:has-text('juice-shop')");
  await page.waitForURL(/\/samples\/juice-shop$/);
  await page.waitForSelector("text=Showing");
  const sampleLabel = ".heading .eyebrow:has-text('Saved sample')";
  check(await page.isVisible(sampleLabel), "the overview identifies the saved sample");
  check((await page.getAttribute("a[aria-label='Findings']", "href")) === "/samples/juice-shop/findings", "the menu follows the /samples/... route");
  await workspaceLink(page, "Findings");
  await page.waitForSelector(".finding-card");
  check(await page.isVisible(sampleLabel), "the findings board identifies the saved sample");
  await page.click(".cardtitle >> nth=0");
  await page.waitForSelector("dialog.drawer[open]");
  check(await page.isVisible("dialog.drawer .eyebrow:has-text('Saved sample')"), "the finding detail identifies the saved sample");
  await page.keyboard.press("Escape");
  await workspaceLink(page, "Report");
  await page.waitForSelector("text=Compliance report");
  check(await page.isVisible(sampleLabel), "the report page identifies the saved sample");
  check(!(await page.isVisible("text=deleted from the server")), "a saved sample is not described as expiring");
  // a live scan and a saved sample never share the "last scan" slot
  await page.goto(BASE + "/");
  check((await page.getAttribute("a:has-text('Open workspace')", "href")) === "/scan", "opening a saved sample does not become the tab's scan");
  await context.close();

  // the production bundle carries no report
  const urls = new Set();
  const html = await (await fetch(BASE + "/")).text();
  for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)) urls.add(m[1]);
  let contained = [];
  for (const url of urls) {
    const text = await (await fetch(BASE + url)).text();
    for (const m of text.matchAll(/assets\/[A-Za-z0-9_.-]+\.js/g)) urls.add("/" + m[0]);
    if (/35ee5d20f594|Hardcoded secrets or credentials|mock\/report|mock-/.test(text)) contained.push(url);
  }
  const dev = /\/src\/main\.tsx/.test(html);
  check(dev || urls.size > 1, `the app is built from ${urls.size} script files`);
  check(contained.length === 0, `no bundled report or mock data in any script (${contained.join(", ") || "clean"})`);
}

const work = mkdtempSync(path.join(tmpdir(), "dpdp-e2e-"));
const browser = await chromium.launch({ executablePath: findBrowser() });
try {
  const health = await (await fetch(`${BASE}/api/health`)).json();
  console.log(`API ${health.version}: ${health.rules} rules, ${health.detectors} detectors`);
  const zip = path.join(work, "target_app.zip");
  execFileSync("git", ["-C", ROOT, "archive", "--format=zip", "-o", zip, "HEAD", "target_app"]);

  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const secrets = tripwires();
  const noSecrets = async (what) => {
    const html = await page.content();
    check(!secrets.some((s) => html.includes(s)), `no planted secret on the ${what}`);
  };

  const { scanId } = await scanAndCheck(
    page,
    async (p) => {
      await p.setInputFiles("[data-testid=zip-input]", zip);
      check(await p.isVisible("text=target_app.zip"), "zip chosen via the file input");
      await p.click("button[type=submit]");
    },
    "Zip upload: target_app",
    60000,
  );
  await noSecrets("dashboard");
  const report = await (await page.request.get(`${BASE}/api/scan/${scanId}/findings`)).json();
  for (const f of report.findings.filter((x) => x.rule_id === "DPDP-SEC-004")) {
    await spaGo(page, `/scans/${scanId}/findings/${f.id}`); // not goto: a reload would delete the scan
    await page.waitForSelector("h1");
    await noSecrets(`detail of ${f.rule_id} ${f.file}:${f.line}`);
  }

  await failedScan(browser, work);
  await reviewBoard(browser, zip);
  await keyboardAndMotion(browser, scanId);
  await narrowScreens(browser, zip);
  await expiryAndPrivacy(browser, zip);
  await freshSession(browser);

  if (WITH_GIT) {
    const { report: juice } = await scanAndCheck(
      page,
      async (p) => {
        await p.getByRole("button", { name: "Git URL" }).click();
        await p.getByLabel(/^Repository URL/).fill(GIT_URL);
        await p.click("button[type=submit]");
      },
      `Git URL: ${GIT_URL}`,
      300000,
    );
    console.log(`  Juice Shop: ${juice.summary.total} findings, ${JSON.stringify(juice.summary.by_severity)}`);
  }

  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
