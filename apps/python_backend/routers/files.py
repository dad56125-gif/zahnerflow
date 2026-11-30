"""
Files — /api/files 路由
"""
import subprocess

from fastapi import APIRouter

from database import db
from run_metadata import validate_run_metadata
from shared.contracts.settings import RunMetadataValidationRequest, RunMetadataValidationResult

router = APIRouter(prefix="/api/files", tags=["files"])


@router.post("/validate-run-metadata", response_model=RunMetadataValidationResult)
def validate_run_metadata_config(request: RunMetadataValidationRequest):
    return validate_run_metadata(request.owner_name, request.path_config.model_dump(by_alias=True))


@router.get("/projects")
def get_projects(user: str):
    rows = db.conn.execute("SELECT DISTINCT project_name FROM files WHERE user = ?", (user,)).fetchall()
    return {"success": True, "projects": [r["project_name"] for r in rows if r["project_name"]]}


@router.delete("/projects/{projectName}")
def delete_project(projectName: str, user: str):
    db.conn.execute("DELETE FROM files WHERE user = ? AND project_name = ?", (user, projectName))
    db.conn.commit()
    return {"success": True, "message": f"Project \"{projectName}\" deleted"}


def _open_system_folder_dialog() -> str:
    """打开系统原生文件夹选择对话框；用户取消时抛出 USER_CANCELLED。"""
    ps_script = (
        '[System.Reflection.Assembly]::LoadWithPartialName("System.Windows.Forms") | Out-Null;'
        '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog;'
        '$dialog.Description = "选择数据存储路径";'
        '$dialog.ShowNewFolderButton = $true;'
        '$result = $dialog.ShowDialog();'
        'if ($result -eq "OK") { $dialog.SelectedPath } else { exit 1 }'
    )
    proc = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_script],
        capture_output=True, text=True, timeout=120
    )
    if proc.returncode != 0:
        raise RuntimeError("USER_CANCELLED")
    path = proc.stdout.strip()
    if not path:
        raise RuntimeError("USER_CANCELLED")
    return path


@router.get("/browse-system-path")
def browse_system_path():
    try:
        path = _open_system_folder_dialog()
        return {"success": True, "path": path, "message": "路径选择成功"}
    except Exception as e:
        if str(e) == "USER_CANCELLED":
            return {"success": False, "message": "USER_CANCELLED"}
        return {"success": False, "message": "无法打开系统对话框，请手动输入路径"}
