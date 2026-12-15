"""One unfinished application and one draft per correction for each applicant."""

import sqlite3
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import Field

from ..auth import Account, CamelModel, require_role
from ..db import get_connection, write_transaction
from ..errors import ApiError
from ..registration import DemoAddress, DemoId, DemoMobile, DemoName, Relationship
from .registration import _find

router = APIRouter(prefix="/application-drafts")
Applicant = Annotated[Account, Depends(require_role("APPLICANT"))]
Connection = Annotated[sqlite3.Connection, Depends(get_connection)]
Revision = Annotated[int | None, Query(ge=1, le=2**63 - 1)]


# Empty fields are allowed. The submission endpoint still validates the complete form.
class DraftPerson(CamelModel):
    name: DemoName | Literal[""]
    address: DemoAddress | Literal[""]
    mobile: DemoMobile | Literal[""]


class DraftRelated(DraftPerson):
    relationship: Relationship


class DraftBeneficiary(DraftPerson):
    demo_id: DemoId | Literal[""]
    birth_date: Annotated[str, Field(pattern=r"^[0-9-]{0,10}$")]
    sex: Literal["FEMALE", "MALE"] | None = None
    residence: DemoAddress | None = None


class DraftFields(CamelModel):
    application_type: Literal["SELF", "FAMILY", "GUARDIAN"]
    region_code: Literal["", "DEMO-A-1", "DEMO-B-1"]
    beneficiary: DraftBeneficiary
    applicant: DraftRelated | None
    caregiver: DraftRelated | None
    notice_recipient: Literal["BENEFICIARY", "APPLICANT"]
    notice_method: Literal["SMS", "MAIL"]
    care_needs: list[Literal["HEALTH", "MEAL", "MOBILITY", "DAILY", "HOUSING"]] = Field(max_length=5)


class DraftInput(CamelModel):
    fields: DraftFields
    token: Annotated[str, Field(max_length=36)] | None = None


class Draft(CamelModel):
    fields: DraftFields
    token: str
    saved_at: str


def _check_slot(conn: sqlite3.Connection, account: Account, slot: str, revision: int | None) -> None:
    if slot == "new" and revision is None:
        return
    row = _find(conn, account, slot)
    if not row["reason"] or row["revision"] != revision or row["case_id"]:
        raise ApiError(409, "VERSION_CONFLICT", "보완 요청이 변경되었습니다. 최신 신청 내역을 확인해 주세요.")


def _check_token(conn: sqlite3.Connection, owner: str, slot: str, token: str | None) -> None:
    row = conn.execute("SELECT token FROM application_drafts WHERE owner_id = ? AND slot = ?", (owner, slot)).fetchone()
    if (row["token"] if row else None) != token:
        raise ApiError(409, "VERSION_CONFLICT", "다른 화면에서 임시저장한 내용이 바뀌었습니다. 새로고침해 확인해 주세요.")


@router.get("/{slot}")
def get_draft(slot: str, account: Applicant, conn: Connection, revision: Revision = None) -> Draft | None:
    _check_slot(conn, account, slot, revision)
    row = conn.execute(
        "SELECT fields, token, saved_at FROM application_drafts WHERE owner_id = ? AND slot = ?", (account.id, slot),
    ).fetchone()
    if row is None:
        return None
    return Draft(fields=DraftFields.model_validate_json(row["fields"]), token=row["token"], saved_at=row["saved_at"])


@router.put("/{slot}")
def save_draft(slot: str, body: DraftInput, account: Applicant, conn: Connection, revision: Revision = None) -> Draft:
    with write_transaction(conn):
        _check_slot(conn, account, slot, revision)
        _check_token(conn, account.id, slot, body.token)
        draft = Draft(fields=body.fields, token=str(uuid.uuid4()), saved_at=datetime.now(UTC).isoformat(timespec="seconds"))
        conn.execute(
            """INSERT INTO application_drafts (owner_id, slot, token, saved_at, fields) VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(owner_id, slot) DO UPDATE SET token=excluded.token, saved_at=excluded.saved_at,
                   fields=excluded.fields""",
            (account.id, slot, draft.token, draft.saved_at, draft.fields.model_dump_json(by_alias=True)),
        )
        return draft


@router.delete("/{slot}", status_code=204)
def delete_draft(
    slot: str, token: str, account: Applicant, conn: Connection, revision: Revision = None,
) -> Response:
    with write_transaction(conn):
        _check_slot(conn, account, slot, revision)
        _check_token(conn, account.id, slot, token)
        conn.execute("DELETE FROM application_drafts WHERE owner_id = ? AND slot = ?", (account.id, slot))
    return Response(status_code=204)
