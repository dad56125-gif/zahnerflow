"""
Users — /api/users 路由
"""
import re
from urllib.parse import unquote
from uuid import uuid4
from time_utils import utc_now_iso
from pydantic import ValidationError
from shared.contracts.settings import UserProfile, UserListResponse, UserSettingsResponse, CreateUserResponse
from user_settings import load_user_settings, save_user_settings as persist_user_settings
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from database import db

async def check_user_segment(request: Request):
    user = request.path_params.get("user")
    if user is None:
        return
    # ASGI decodes %2F before routing. Keep slashes in the name distinct from settings subroutes.
    resource = re.search(rb"/api/users(?:/|%2[Ff])([^/]*)", request.scope["raw_path"])
    if resource is None or unquote(resource[1]) != user:
        raise HTTPException(status_code=404, detail="Unknown user resource")


router = APIRouter(prefix="/api/users", tags=["users"], dependencies=[Depends(check_user_segment)])
ProfileId = Annotated[str | None, Query(alias="profileId")]

@router.post("", status_code=201, response_model=CreateUserResponse)
def create_user(body: dict):
    username = body.get("user")
    if not isinstance(username, str) or not username.strip():
        raise HTTPException(status_code=400, detail="A non-empty user name is required")
    try:
        profile = UserProfile(id=f"user_{uuid4().hex}", user=username, email=body.get("email"), created_at=utc_now_iso())
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_input=False, include_context=False)) from exc
    with db.write_transaction() as conn:
        inserted = conn.execute(
            "INSERT INTO users (id, username, email, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(username) DO NOTHING",
            (profile.id, username, profile.email, profile.created_at),
        )
        if not inserted.rowcount:
            return {"success": False, "message": f"User '{username}' already exists"}
        # Earlier releases accepted settings writes after the corresponding user was deleted.
        conn.execute("DELETE FROM user_settings WHERE user = ?", (username,))
    return {"success": True, "message": f"User {username} created successfully", "user": profile}


@router.get("", response_model=UserListResponse)
def get_users():
    rows = db.conn.execute("SELECT id, username, email, created_at FROM users ORDER BY created_at DESC").fetchall()
    return {"users": [UserProfile(id=row["id"], user=row["username"], email=row["email"], created_at=row["created_at"], avatar=load_user_settings(row["username"])["cloud"]["avatar"]).model_dump(by_alias=True) for row in rows]}


@router.delete("/{user:path}")
def delete_user(user: str, profile_id: ProfileId = None):
    with db.write_transaction() as conn:
        deleted = conn.execute(
            "DELETE FROM users WHERE username = ? AND (? IS NULL OR id = ?)", (user, profile_id, profile_id)
        )
        if not deleted.rowcount:
            if profile_id is not None:
                raise HTTPException(status_code=404, detail="User not found")
            return {"success": False, "message": f"User {user} not found"}
        conn.execute("DELETE FROM user_settings WHERE user = ?", (user,))
    return {"success": True, "message": f"User {user} deleted"}


def _profile_settings(user: str, profile_id: str | None):
    try:
        return load_user_settings(user, require_user=True, profile_id=profile_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="User not found") from exc


@router.get("/{user:path}/settings", response_model=UserSettingsResponse)
def get_user_settings(user: str, profile_id: ProfileId = None):
    return {"success": True, "settings": _profile_settings(user, profile_id)}


@router.put("/{user:path}/settings", response_model=UserSettingsResponse)
def save_user_settings(user: str, settings: dict, profile_id: ProfileId = None):
    try:
        return {"success": True, "settings": persist_user_settings(user, settings, profile_id)}
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="User not found") from exc
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_input=False, include_context=False)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.put("/{user:path}/settings/{section}", response_model=UserSettingsResponse)
def update_settings_section(user: str, section: str, value: Any = Body(...), profile_id: ProfileId = None):
    if section not in {"filePath", "notification", "cloud"}:
        raise HTTPException(status_code=404, detail=f"Unknown settings section: {section}")
    return save_user_settings(user, {section: value}, profile_id)


@router.post("/{user:path}/settings/test-email")
async def test_email(user: str, profile_id: ProfileId = None):
    from email_service import email_service
    result = await email_service.send_test_email(_profile_settings(user, profile_id)["notification"])
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("message"))
    return result
