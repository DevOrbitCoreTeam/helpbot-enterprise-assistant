"""Local, bounded code search and approval-gated file operations for VS Code and remote MCP."""

from __future__ import annotations

import difflib
import hashlib
import importlib.util
import os
import re
import sys
import uuid
from pathlib import Path, PurePosixPath
from typing import Any, Literal


def _load_module_from_path(module_name: str, file_path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(module_name, file_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not load module {module_name} from {file_path}.")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


_fallback_parser = _load_module_from_path(
    "personal_codebase_mcp_parser_fallback",
    Path(__file__).resolve().parent / "code_parser_fallback.py",
)


def _load_code_parser() -> Any:
    """Reuse the monorepo's shared code parser when available, else use built-in fallback."""
    repository_root = Path(__file__).resolve().parents[2]
    parser_path = (
        repository_root
        / "helpbot-service"
        / "backend"
        / "app"
        / "codebase_intelligence"
        / "code_parser.py"
    )
    if parser_path.is_file():
        return _load_module_from_path("helpbot_vscode_code_parser", parser_path)
    return _fallback_parser


_parser = _load_code_parser()
SUPPORTED_EXTENSIONS = _parser.SUPPORTED_EXTENSIONS
chunk_source = _parser.chunk_source
_parser_eligible_file = _parser.eligible_file
_parser_sanitize_source = _parser.sanitize_source
source_tokens = _parser.source_tokens

MAX_FILE_BYTES = 1_000_000
MAX_READ_LINES = 100
MAX_READ_CHARS = 6_000
MAX_SEARCH_RESULTS = 8
MAX_RESULT_CHARS = 1_800
MAX_TOTAL_RESULT_CHARS = 8_000
MAX_CHANGE_BYTES = 1_000_000
EXCLUDED_DIRECTORIES = (
    set(_parser.EXCLUDED_PARTS)
    | set(_fallback_parser.EXCLUDED_PARTS)
    | {".idea", ".vscode", ".pytest_cache"}
)


def eligible_file(
    relative_path: str, size_bytes: int | None, max_bytes: int
) -> bool:
    """Combine monorepo parser eligibility with strict defense-in-depth exclusions."""
    posix_path = PurePosixPath(relative_path.replace("\\", "/"))
    if not _parser_eligible_file(relative_path, size_bytes, max_bytes):
        if posix_path.suffix.lower() != ".vue":
            return False
        if not _fallback_parser.eligible_file(relative_path, size_bytes, max_bytes):
            return False
    # Defense-in-depth: always exclude .env, keys, DBs, and secret files even if external parser is permissive.
    filename = posix_path.name.lower()
    if filename == ".env" or filename.startswith(".env.") or filename.endswith(".env"):
        return False
    if any(
        part.lower() in EXCLUDED_DIRECTORIES for part in posix_path.parts[:-1]
    ):
        return False
    if not _fallback_parser.eligible_file(relative_path, size_bytes, max_bytes):
        if filename in _fallback_parser._EXCLUDED_EXACT_FILENAMES:
            return False
        if any(filename.endswith(s) for s in _fallback_parser._EXCLUDED_SUFFIXES):
            return False
    return True


def sanitize_source(text: str) -> str:
    """Apply both shared parser sanitization and built-in secret redaction."""
    sanitized = _parser_sanitize_source(text)
    if _parser is not _fallback_parser:
        sanitized = _fallback_parser.sanitize_source(sanitized)
    return sanitized


class WorkspaceTools:
    def __init__(self, workspace_root: Path) -> None:
        self.root = workspace_root.expanduser().resolve(strict=True)
        if not self.root.is_dir():
            raise ValueError("Workspace root must be a directory.")
        self._proposals: dict[str, dict[str, Any]] = {}

    def search_snippets(self, query: str, limit: int = 5) -> list[dict[str, Any]]:
        """Run bounded local lexical search and return structured sanitized snippets."""
        terms = source_tokens(query)
        if not terms:
            raise ValueError("Search query must contain at least one word.")
        if not 1 <= limit <= MAX_SEARCH_RESULTS:
            raise ValueError(f"limit must be between 1 and {MAX_SEARCH_RESULTS}.")

        ranked: list[tuple[float, str, Any]] = []
        for path, text in self._source_files():
            for chunk in chunk_source(path, text):
                chunk_terms = source_tokens(chunk.text)
                matched = terms & chunk_terms
                if not matched:
                    continue
                score = len(matched) / len(terms)
                score += sum(term in chunk.text.lower() for term in terms) / (
                    len(terms) * 4
                )
                ranked.append((score, path, chunk))

        ranked.sort(key=lambda result: (-result[0], result[1], result[2].start_line))
        results: list[dict[str, Any]] = []
        total_chars = 0
        for score, path, chunk in ranked[:limit]:
            snippet = sanitize_source(chunk.text).strip()
            snippet = snippet[:MAX_RESULT_CHARS]
            if not snippet:
                continue
            symbol = chunk.function_name or chunk.class_name or "code"
            header = f"{path}:{chunk.start_line}-{chunk.end_line} ({symbol}; score {score:.2f})"
            block_len = len(header) + 1 + len(snippet)
            if total_chars + block_len > MAX_TOTAL_RESULT_CHARS:
                break
            results.append(
                {
                    "path": path,
                    "start_line": chunk.start_line,
                    "end_line": chunk.end_line,
                    "symbol": symbol,
                    "score": score,
                    "snippet": snippet,
                    "header": header,
                }
            )
            total_chars += block_len
        return results

    def search_code(self, query: str, limit: int = 5) -> str:
        snippets = self.search_snippets(query, limit)
        if not snippets:
            return "No matching source snippets found."
        return "\n\n---\n\n".join(
            f"{item['header']}\n{item['snippet']}" for item in snippets
        )

    def read_bounded_excerpt(
        self, path: str, start_line: int = 1, end_line: int | None = None
    ) -> dict[str, Any]:
        """Read a bounded, sanitized excerpt with file SHA-256 metadata."""
        file_path = self._resolve_supported_file(path)
        if start_line < 1:
            raise ValueError("start_line must be at least 1.")
        if end_line is not None and end_line < start_line:
            raise ValueError("end_line must be greater than or equal to start_line.")

        source = self._read_text(file_path)
        lines = source.splitlines()
        if start_line > len(lines):
            raise ValueError("start_line is beyond the end of the file.")
        selected_end = min(end_line or start_line + MAX_READ_LINES - 1, len(lines))
        if selected_end - start_line + 1 > MAX_READ_LINES:
            raise ValueError(f"Read at most {MAX_READ_LINES} lines at a time.")
        excerpt = "\n".join(lines[start_line - 1 : selected_end])
        excerpt = sanitize_source(excerpt)
        if len(excerpt) > MAX_READ_CHARS:
            raise ValueError(
                f"Read a smaller range; excerpts are limited to {MAX_READ_CHARS} characters."
            )
        digest = hashlib.sha256(source.encode("utf-8")).hexdigest()
        relative_path = file_path.relative_to(self.root).as_posix()
        return {
            "path": relative_path,
            "start_line": start_line,
            "end_line": selected_end,
            "sha256": digest,
            "excerpt": excerpt,
        }

    def read_code(
        self, path: str, start_line: int = 1, end_line: int | None = None
    ) -> str:
        data = self.read_bounded_excerpt(path, start_line, end_line)
        return (
            f"{data['path']}:{data['start_line']}-{data['end_line']} "
            f"sha256:{data['sha256']}\n{data['excerpt']}"
        )

    def propose_file_change(
        self,
        path: str,
        action: Literal["create", "update", "delete"],
        new_text: str = "",
        old_text: str = "",
        expected_sha256: str = "",
    ) -> str:
        file_path = self._resolve_supported_file(path, allow_missing=action == "create")
        relative_path = file_path.relative_to(self.root).as_posix()
        if action not in {"create", "update", "delete"}:
            raise ValueError("action must be create, update, or delete.")
        if len(new_text.encode("utf-8")) > MAX_CHANGE_BYTES:
            raise ValueError("Proposed content exceeds the 1 MB limit.")
        if sanitize_source(new_text) != new_text:
            raise ValueError(
                "Proposed content appears to contain credentials; no proposal created."
            )

        if action == "create":
            if file_path.exists():
                raise ValueError("Cannot create the file because it already exists.")
            if not new_text:
                raise ValueError("New file content cannot be empty.")
            before = ""
            after = new_text
            base_sha = ""
        else:
            if not file_path.is_file():
                raise ValueError("The target file does not exist.")
            before = self._read_text(file_path)
            if sanitize_source(before) != before:
                raise ValueError(
                    "This file contains credential-like content and cannot be changed through MCP."
                )
            base_sha = hashlib.sha256(before.encode("utf-8")).hexdigest()
            if action == "update":
                if not old_text:
                    raise ValueError("old_text is required for an update.")
                if before.count(old_text) != 1:
                    raise ValueError(
                        "old_text must match exactly once in the current file."
                    )
                if not new_text:
                    raise ValueError(
                        "new_text cannot be empty; use delete to remove a file."
                    )
                after = before.replace(old_text, new_text, 1)
            else:
                if expected_sha256 != base_sha:
                    raise ValueError(
                        "File hash does not match; read the current file and retry."
                    )
                after = ""

        if len(after.encode("utf-8")) > MAX_CHANGE_BYTES:
            raise ValueError("Proposed content exceeds the 1 MB limit.")
        proposal_id = uuid.uuid4().hex[:12]
        diff = "".join(
            difflib.unified_diff(
                before.splitlines(keepends=True),
                after.splitlines(keepends=True),
                fromfile=f"a/{relative_path}" if before else "/dev/null",
                tofile=f"b/{relative_path}" if after else "/dev/null",
            )
        )
        proposal = {
            "path": file_path,
            "relative_path": relative_path,
            "action": action,
            "base_sha": base_sha,
            "after": after,
        }
        self._proposals[proposal_id] = proposal
        return (
            f"Proposal {proposal_id} ({action} {relative_path}); no files changed.\n"
            f"Review this diff, then explicitly approve with `APPROVE {proposal_id}` to apply it.\n"
            f"{diff or '(No content changes.)'}"
        )

    def apply_file_change(self, proposal_id: str, approval: str) -> str:
        proposal = self._proposals.get(proposal_id)
        if proposal is None:
            raise ValueError("Proposal not found or already used.")
        if approval.strip() != f"APPROVE {proposal_id}":
            raise ValueError(
                f"Explicit approval must exactly match: APPROVE {proposal_id}"
            )

        file_path = self._resolve_supported_file(
            proposal["relative_path"],
            allow_missing=proposal["action"] == "create",
        )
        if file_path != proposal["path"]:
            raise ValueError(
                "Target path changed after the proposal; no changes applied."
            )
        action = proposal["action"]
        if action == "create":
            if file_path.exists():
                raise ValueError(
                    "File was created after the proposal; no changes applied."
                )
            file_path.parent.mkdir(parents=True, exist_ok=True)
            try:
                with file_path.open("x", encoding="utf-8", newline="") as stream:
                    stream.write(proposal["after"])
            except FileExistsError as exc:
                raise ValueError(
                    "File was created after the proposal; no changes applied."
                ) from exc
        else:
            if not file_path.is_file():
                raise ValueError(
                    "File was removed after the proposal; no changes applied."
                )
            current = self._read_text(file_path)
            current_sha = hashlib.sha256(current.encode("utf-8")).hexdigest()
            if current_sha != proposal["base_sha"]:
                raise ValueError("File changed after the proposal; no changes applied.")
            if action == "delete":
                file_path.unlink()
            else:
                temporary_path = file_path.with_name(
                    f".{file_path.name}.{proposal_id}.tmp"
                )
                try:
                    with temporary_path.open(
                        "x", encoding="utf-8", newline=""
                    ) as stream:
                        stream.write(proposal["after"])
                    if (
                        hashlib.sha256(
                            self._read_text(file_path).encode("utf-8")
                        ).hexdigest()
                        != current_sha
                    ):
                        raise ValueError(
                            "File changed after the proposal; no changes applied."
                        )
                    os.replace(temporary_path, file_path)
                finally:
                    temporary_path.unlink(missing_ok=True)

        del self._proposals[proposal_id]
        return f"Applied approved {action} for {proposal['relative_path']} locally. No commit or push was made."

    def _source_files(self) -> list[tuple[str, str]]:
        files: list[tuple[str, str]] = []
        for directory, dirnames, filenames in os.walk(self.root, followlinks=False):
            dirnames[:] = sorted(
                name
                for name in dirnames
                if name.lower() not in EXCLUDED_DIRECTORIES
                and not (Path(directory) / name).is_symlink()
            )
            for filename in sorted(filenames):
                file_path = Path(directory) / filename
                if file_path.is_symlink():
                    continue
                relative_path = file_path.relative_to(self.root).as_posix()
                try:
                    if not eligible_file(
                        relative_path, file_path.stat().st_size, MAX_FILE_BYTES
                    ):
                        continue
                    content = self._read_text(file_path)
                except (OSError, UnicodeDecodeError, ValueError):
                    continue
                sanitized = sanitize_source(content)
                if sanitized.strip():
                    files.append((relative_path, sanitized))
        return files

    def _resolve_supported_file(
        self, path: str, *, allow_missing: bool = False
    ) -> Path:
        relative = Path(path)
        if (
            not path
            or len(path) > 500
            or relative.is_absolute()
            or any(part == ".." for part in relative.parts)
            or re.match(r"^[A-Za-z]:", path)
        ):
            raise ValueError("Use a workspace-relative file path.")
        unresolved = self.root / relative
        current = self.root
        for part in relative.parts:
            current = current / part
            if current.is_symlink():
                raise ValueError("Symbolic links are not supported by code tools.")
        candidate = unresolved.resolve(strict=not allow_missing)
        try:
            relative_path = candidate.relative_to(self.root).as_posix()
        except ValueError as exc:
            raise ValueError("File path must remain inside the workspace.") from exc
        if not eligible_file(relative_path, None, MAX_FILE_BYTES):
            raise ValueError("This file type or path is excluded from code tools.")
        if candidate.exists() and not candidate.is_file():
            raise ValueError("Target must be a regular file.")
        return candidate

    @staticmethod
    def _read_text(path: Path) -> str:
        if path.stat().st_size > MAX_FILE_BYTES:
            raise ValueError("File exceeds the 1 MB limit.")
        content = path.read_text(encoding="utf-8")
        if "\x00" in content:
            raise ValueError("Binary files are not supported.")
        return content
