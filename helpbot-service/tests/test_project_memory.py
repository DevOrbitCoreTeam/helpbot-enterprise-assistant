from app.codebase_intelligence.project_memory import build_project_memory

def test_build_project_memory_handles_standard_imports():
    files=[
        {
            "path":"sample.py",
            "content":"import os\nimport sys, json as js\nfrom pathlib  import Path\n",
        }
    ]
    result= build_project_memory("demo-repo","release-candidate",files)

    assert "- import os" in result
    assert "- import sys" in result
    assert "- import json" in result
    assert "- from pathlib import ..." in result