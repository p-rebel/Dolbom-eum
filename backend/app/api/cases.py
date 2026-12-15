"""D-04 신청 접수 POST /cases (작업 4), 목록·상세 GET /cases·/cases/{caseId} (작업 5)."""

from __future__ import annotations

import re
import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import StrictBool, StrictStr, field_validator

from ..auth import Account, CamelModel, require_role
from ..cases import (
    CaseDetail, CaseStatus, CaseSummary, accessible_case, can_access, case_summary, create_case,
    load_case_detail, request_hash, validate_business_date,
)
from ..db import get_connection, write_transaction
from ..errors import ApiError
from .sessions import profile_from_row

router = APIRouter()

_IDEMPOTENCY_KEY = re.compile(r"\S{1,128}")


class ReceiveRequest(CamelModel):
    profile_code: StrictStr
    received_on: StrictStr
    notice_method: Literal["SMS", "MAIL"]
    evidence_checked: StrictBool

    @field_validator("received_on")
    @classmethod
    def _business_date(cls, value: str) -> str:
        return validate_business_date(value)

    @field_validator("evidence_checked")
    @classmethod
    def _evidence_required(cls, value: bool) -> bool:
        if not value:
            raise ValueError("증빙 확인이 필요합니다.")
        return value


@router.post("/cases", status_code=201, response_model=CaseDetail)
def receive_case(
    body: ReceiveRequest,
    request: Request,
    response: Response,
    account: Account = Depends(require_role("TOWN")),
    conn: sqlite3.Connection = Depends(get_connection),
) -> CaseDetail:
    key = request.headers.get("idempotency-key")
    if key is None or not _IDEMPOTENCY_KEY.fullmatch(key):
        raise ApiError(422, "VALIDATION_ERROR", "요청 키를 확인해 주세요.", "Idempotency-Key")
    digest = request_hash(body)

    with write_transaction(conn):
        profile_row = conn.execute(
            "SELECT * FROM demo_profiles WHERE code = ? AND district_code = ? AND town_code = ?",
            (body.profile_code, account.district_code, account.town_code),
        ).fetchone()
        if profile_row is None:
            raise ApiError(422, "VALIDATION_ERROR", "관할 내 가상 프로필을 선택해 주세요.", "profileCode")

        existing = conn.execute(
            "SELECT * FROM cases WHERE created_by = ? AND idempotency_key = ?", (account.id, key)
        ).fetchone()
        if existing is not None:
            if not can_access(account, existing):
                raise ApiError(404, "NOT_FOUND", "신청 건을 찾을 수 없습니다.")
            if existing["request_hash"] != digest:
                raise ApiError(409, "IDEMPOTENCY_CONFLICT", "같은 요청 키로 다른 접수 내용이 이미 저장되었습니다.")
            response.status_code = 200
            return load_case_detail(conn, existing, account)

        return create_case(
            conn, account=account, profile=profile_from_row(profile_row), received_on=body.received_on,
            notice_method=body.notice_method, digest=digest, idempotency_key=key,
        )


class CasePage(CamelModel):
    items: list[CaseSummary]
    page: int
    page_size: int
    total: int


@router.get("/cases", response_model=CasePage)
def list_cases(
    status: CaseStatus | None = None,
    q: str = Query("", max_length=80),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50, alias="pageSize"),
    account: Account = Depends(require_role("TOWN", "DISTRICT")),
    conn: sqlite3.Connection = Depends(get_connection),
) -> CasePage:
    # 읍면동은 소속 읍면동, 시군구는 소속 시군구 건만 (D-05 공통 전환 조건)
    where = "district_code = ?"
    params: list[str | None] = [account.district_code]
    if account.role == "TOWN":
        where += " AND town_code = ?"
        params.append(account.town_code)
    if status is not None:
        where += " AND status = ?"
        params.append(status)
    if term := q.strip():
        where += """ AND (instr(lower(receipt_number), lower(?)) > 0
                         OR instr(lower(json_extract(profile_snapshot, '$.beneficiaryName')), lower(?)) > 0)"""
        params.extend([term, term])
    total = conn.execute(f"SELECT count(*) FROM cases WHERE {where}", params).fetchone()[0]
    offset = (page - 1) * page_size
    # 마지막 페이지 이후는 빈 배열. 큰 page가 SQLite 정수 범위를 넘지 않도록 조회하지 않는다
    rows = [] if offset >= total else conn.execute(
        f"SELECT * FROM cases WHERE {where} ORDER BY received_on DESC, id ASC LIMIT ? OFFSET ?",
        [*params, page_size, offset],
    ).fetchall()
    return CasePage(items=[case_summary(r) for r in rows], page=page, page_size=page_size, total=total)


@router.get("/cases/{case_id}", response_model=CaseDetail)
def read_case(
    case_id: str,
    account: Account = Depends(require_role("TOWN", "DISTRICT")),
    conn: sqlite3.Connection = Depends(get_connection),
) -> CaseDetail:
    # 여러 테이블에서 읽는 상세 응답은 하나의 SQLite 스냅샷을 사용한다.
    with conn:
        conn.execute("BEGIN")
        return load_case_detail(conn, accessible_case(conn, case_id, account), account)
