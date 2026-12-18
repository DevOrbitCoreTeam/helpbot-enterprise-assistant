from __future__ import annotations

import importlib.util
import re
from pathlib import Path


_module_spec = importlib.util.spec_from_file_location(
    "vscode_workspace_tools",
    Path(__file__).resolve().parents[1] / "workspace_tools.py",
)
assert _module_spec and _module_spec.loader
_workspace_module = importlib.util.module_from_spec(_module_spec)
_module_spec.loader.exec_module(_workspace_module)
WorkspaceTools = _workspace_module.WorkspaceTools


def _proposal_id(result: str) -> str:
    match = re.search(r"Proposal ([a-f0-9]{12})", result)
    assert match
    return match.group(1)


def test_vue_file_can_be_read_and_updated_after_approval(tmp_path: Path) -> None:
    source = tmp_path / "App.vue"
    source.write_text("<script setup>\nconst count = 0;\n</script>\n", encoding="utf-8")
    tools = WorkspaceTools(tmp_path)

    assert "const count = 0;" in tools.read_code("App.vue")
    preview = tools.propose_file_change(
        "App.vue",
        "update",
        old_text="const count = 0;",
        new_text="const count = 1;",
    )
    proposal_id = _proposal_id(preview)

    assert "const count = 0;" in source.read_text(encoding="utf-8")
    tools.apply_file_change(proposal_id, f"APPROVE {proposal_id}")
    assert "const count = 1;" in source.read_text(encoding="utf-8")
