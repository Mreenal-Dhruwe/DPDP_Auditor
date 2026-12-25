"""PDF report: the HTML report (html_out.py) rendered with WeasyPrint.

WeasyPrint needs the Pango / GObject system libraries. They are one apt-get away on Linux
(the Docker image: libpango-1.0-0 libpangoft2-1.0-0), but usually missing on Windows and
macOS. When they are missing, render_pdf raises PdfUnavailable and callers fall back to the
HTML report (the backend answers 501).
"""

from pathlib import Path

from scanner.models import Report
from scanner.report.html_out import render_html
from scanner.rules_loader import RuleCatalogue


class PdfUnavailable(Exception):
    """WeasyPrint or its system libraries are not installed."""


def render_pdf(report: Report, catalogue: RuleCatalogue | None = None) -> bytes:
    try:
        from weasyprint import HTML  # imported here: loading it fails without Pango
    except (ImportError, OSError):
        return portable_pdf(report)
    return HTML(string=render_html(report, catalogue)).write_pdf()


def portable_pdf(report: Report) -> bytes:
    """Generate a paginated report on hosts without native text layout libraries."""
    from io import BytesIO
    from xml.sax.saxutils import escape
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate

    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, title=report.tool, leftMargin=40,
                            rightMargin=40, topMargin=42, bottomMargin=48)
    styles = getSampleStyleSheet()
    story = []

    def line(value: str, style: str = "BodyText") -> None:
        story.append(Paragraph(escape(value), styles[style]))

    line(report.tool, "Title")
    line(report.target, "Heading2")
    line(f"{report.generated_at.isoformat()} | Rules {report.rules_version}")
    line(f"{report.files_scanned} files scanned | {report.summary.total} findings")
    line(" | ".join(f"{level.title()} {n}" for level, n in report.summary.by_severity.items()))
    line(report.disclaimer)
    if report.coverage:
        line(f"Checked {len(report.coverage.rules_checked)} rules automatically.")
        if report.coverage.rules_not_checked:
            line("Manual review: " + ", ".join(report.coverage.rules_not_checked))
    for finding in report.findings:
        line(f"{finding.rule_id} - {finding.title}", "Heading3")
        line(f"{finding.severity.upper()} | {finding.confidence} confidence | {finding.location}")
        line(finding.severity_reason)
        line("Evidence: " + finding.evidence)
        line("Fix: " + finding.fix)
        line(", ".join(finding.law.act + finding.law.rules) + " - " + finding.law.requirement)
        line("Maximum penalty: " + finding.penalty.cap)

    def footer(canvas, document):
        canvas.drawRightString(A4[0] - 40, 24, f"Page {document.page}")

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


def write_pdf(report: Report, out_dir: Path | str, catalogue: RuleCatalogue | None = None) -> Path:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / "report.pdf"
    path.write_bytes(render_pdf(report, catalogue))
    return path
