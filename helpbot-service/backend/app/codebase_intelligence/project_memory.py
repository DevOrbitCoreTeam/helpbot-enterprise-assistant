"""Build durable, source-derived architecture notes for codebase questions."""

from __future__ import annotations

import ast
import re
from collections import defaultdict

from app.codebase_intelligence.code_parser import SUPPORTED_EXTENSIONS


def build_project_memory(repository: str, branch: str, files: list[dict[str, object]]) -> str:
    by_directory: dict[str, list[str]] = defaultdict(list)
    module_notes: list[str] = []
    dependencies: set[str] = set()
    for item in files:
        path = str(item["path"])
        content = str(item["content"])
        directory = path.rpartition("/")[0] or "."
        by_directory[directory].append(path.rpartition("/")[2])
        language = SUPPORTED_EXTENSIONS.get("." + path.rsplit(".", 1)[-1].lower(), "")
        if language == "python":
            try:
                tree = ast.parse(content)
                imports : list[str] = []
                for node in ast.walk(tree):
                    if isinstance(node, ast.Import):
                        imports.extend(f"import {alias.name}" for alias in node.names)
                    elif isinstance(node, ast.ImportFrom):
                        imports.append(f"from {node.module or '.'} import ...")
                
                dependencies.update(imports)
                symbols = [
                    f"{'class' if isinstance(node, ast.ClassDef) else 'function'} {node.name}"
                    for node in tree.body
                    if isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef))
                ]
                if symbols:
                    module_notes.append(f"{path}: " + ", ".join(symbols[:30]))
            except SyntaxError:
                pass
        elif language in {"javascript", "typescript"}:
            imports = re.findall(r"""(?m)^\s*import\s+.*?\s+from\s+['"]([^'"]+)['"]""", content)
            dependencies.update(f"{path} imports {name}" for name in imports[:30])

    lines = [
        f"Repository: {repository}",
        f"Indexed branch: {branch}",
        f"Indexed files: {len(files)}",
        "",
        "Folder and file structure:",
    ]
    for directory, names in sorted(by_directory.items()):
        lines.append(f"- {directory}/: {', '.join(sorted(names)[:60])}")
    if module_notes:
        lines.extend(["", "Python module symbols:", *[f"- {note}" for note in module_notes]])
    if dependencies:
        lines.extend(["", "Observed imports and module dependencies:"])
        lines.extend(f"- {item}" for item in sorted(dependencies)[:300])
    return "\n".join(lines)