"""Complete a scan in one function invocation. Only the originating tab retains its result."""

import asyncio
import base64
import re
import tempfile
from datetime import timedelta
from pathlib import Path
from urllib.parse import quote, urlsplit

import httpx
from fastapi import HTTPException, Request
from starlette.datastructures import UploadFile

from backend.jobs import Job, now, safe_target
from scanner.config import Settings
from scanner.engine import scan_folder
from scanner.ingest import IngestError, repo_name, safe_unzip, validate_git_url
from scanner.report.html_out import render_html
from scanner.report.pdf_out import portable_pdf
from scanner.report.sarif_out import to_sarif
from scanner.rules_loader import RuleCatalogue


def archive_url(url: str) -> str:
    parts = urlsplit(url)
    project = parts.path.strip("/").removesuffix(".git")
    if not re.fullmatch(r"[\w.-]+(?:/[\w.-]+)+", project) or set(project.split("/")) & {".", ".."}:
        raise IngestError("Use the public project URL without a branch or file path.")
    if parts.hostname == "gitlab.com":
        return f"https://gitlab.com/api/v4/projects/{quote(project, safe='')}/repository/archive.zip"
    if project.count("/") != 1:
        raise IngestError("Expected an owner and repository name.")
    if parts.hostname == "github.com":
        return f"https://codeload.github.com/{project}/zip/HEAD"
    if parts.hostname == "bitbucket.org":
        return f"https://bitbucket.org/{project}/get/HEAD.zip"
    raise IngestError("Unsupported Git provider.")


async def fetch_archive(url: str, path: Path, limit: int) -> None:
    async with httpx.AsyncClient(timeout=60, follow_redirects=False) as client:
        async with client.stream("GET", archive_url(url)) as response:
            response.raise_for_status()
            with path.open("wb") as output:
                async for chunk in response.aiter_bytes():
                    if output.tell() + len(chunk) > limit:
                        raise IngestError("Repository archive exceeds the size limit.")
                    output.write(chunk)


def process(path: Path, job: Job, settings: Settings, catalogue: RuleCatalogue) -> dict:
    tree = safe_unzip(path, path.parent / "src", settings.max_upload_mb << 20, settings.max_files)
    if job.source == "git":
        roots = list(tree.iterdir())
        if len(roots) == 1 and roots[0].is_dir():
            tree = roots[0]
    report = scan_folder(tree, catalogue, max_files=settings.max_files, target=job.target)
    job.status = job.step = "done"
    job.finished_at = now()
    job.report = report
    return {
        "scan_id": job.id,
        "delete_token": "",
        "inline": {
            "status": job.public(timedelta(minutes=settings.scan_ttl_minutes)),
            "report": report.model_dump(mode="json"),
            "html": render_html(report, catalogue),
            "sarif": to_sarif(report, catalogue),
            "pdf": base64.b64encode(portable_pdf(report)).decode("ascii"),
        },
    }


async def scan_once(request: Request, settings: Settings, catalogue: RuleCatalogue) -> dict:
    import uuid

    with tempfile.TemporaryDirectory(prefix="dpdp-") as directory:
        path = Path(directory) / "project.zip"
        try:
            if request.headers.get("content-type", "").startswith("application/json"):
                body = await request.json()
                url = validate_git_url(str(body.get("git_url", "")), settings.allowed_git_hosts)
                job = Job(uuid.uuid4().hex, safe_target(repo_name(url)), "git")
                await asyncio.wait_for(fetch_archive(url, path, settings.max_upload_mb << 20),
                                       timeout=settings.git_clone_timeout)
            else:
                async with request.form(max_files=1) as form:
                    upload = form.get("file")
                    if not isinstance(upload, UploadFile) or not (upload.filename or "").lower().endswith(".zip"):
                        raise HTTPException(400, "Choose a ZIP file.")
                    if upload.size and upload.size > 4 * 1024 * 1024:
                        raise HTTPException(413, "ZIP files must be 4 MB or smaller.")
                    path.write_bytes(await upload.read())
                    job = Job(uuid.uuid4().hex, safe_target(upload.filename), "zip")
            return await asyncio.to_thread(process, path, job, settings, catalogue)
        except IngestError as exc:
            raise HTTPException(400, str(exc)) from None
        except (httpx.HTTPError, TimeoutError):
            raise HTTPException(400, "Could not download the public repository. Try uploading a ZIP.") from None
        except (AttributeError, ValueError):
            raise HTTPException(400, "Invalid scan input.") from None
