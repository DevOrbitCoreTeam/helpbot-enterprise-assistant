from __future__ import annotations

import importlib.util
import re
from pathlib import Path

import pytest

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


def test_search_returns_small_local_snippets_and_skips_secret_files(
    tmp_path: Path,
) -> None:
    (tmp_path / "auth.py").write_text(
        "def authenticate_user(token):\n    return token == 'example'\n",
        encoding="utf-8",
    )
    (tmp_path / ".env").write_text("API_KEY=should-never-be-read\n", encoding="utf-8")
    (tmp_path / "irrelevant.py").write_text(
        "def add(x, y):\n    return x + y\n", encoding="utf-8"
    )

    results = WorkspaceTools(tmp_path).search_code("authenticate user token")

    assert "auth.py:1-2 (authenticate_user" in results
    assert "should-never-be-read" not in results
    assert "irrelevant.py" not in results


def test_update_requires_explicit_approval_and_rechecks_file_hash(
    tmp_path: Path,
) -> None:
    source = tmp_path / "button.py"
    source.write_text("def visible():\n    return True\n", encoding="utf-8")
    tools = WorkspaceTools(tmp_path)

    preview = tools.propose_file_change(
        "button.py",
        "update",
        old_text="return True",
        new_text="return False",
    )
    proposal_id = _proposal_id(preview)

    assert "+    return False" in preview
    assert source.read_text(encoding="utf-8") == "def visible():\n    return True\n"
    with pytest.raises(ValueError, match="Explicit approval"):
        tools.apply_file_change(proposal_id, "yes")

    source.write_text("def visible():\n    return None\n", encoding="utf-8")
    with pytest.raises(ValueError, match="changed after the proposal"):
        tools.apply_file_change(proposal_id, f"APPROVE {proposal_id}")
    assert source.read_text(encoding="utf-8") == "def visible():\n    return None\n"


def test_create_and_delete_are_previewed_then_approved(tmp_path: Path) -> None:
    tools = WorkspaceTools(tmp_path)
    create_preview = tools.propose_file_change(
        "src/new.py", "create", new_text="print('ok')\n"
    )
    create_id = _proposal_id(create_preview)
    assert not (tmp_path / "src/new.py").exists()
    tools.apply_file_change(create_id, f"APPROVE {create_id}")
    target = tmp_path / "src/new.py"
    assert target.read_text(encoding="utf-8") == "print('ok')\n"

    file_sha = re.search(r"sha256:([a-f0-9]{64})", tools.read_code("src/new.py")).group(
        1
    )
    delete_preview = tools.propose_file_change(
        "src/new.py",
        "delete",
        expected_sha256=file_sha,
    )
    delete_id = _proposal_id(delete_preview)
    assert target.exists()
    tools.apply_file_change(delete_id, f"APPROVE {delete_id}")
    assert not target.exists()


def test_paths_and_credential_content_are_rejected(tmp_path: Path) -> None:
    tools = WorkspaceTools(tmp_path)
    with pytest.raises(ValueError, match="inside the workspace|workspace-relative"):
        tools.read_code("../outside.py")
    with pytest.raises(ValueError, match="excluded"):
        tools.propose_file_change(".env", "create", new_text="TOKEN=secret\n")
    with pytest.raises(ValueError, match="credentials"):
        tools.propose_file_change(
            "settings.py",
            "create",
            new_text="api_key = 'private-value-123456'\n",
        )
