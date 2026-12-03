"""D-04 CaseDetail 응답 구성과 allowedActions 계산.

접수(4번)·목록·상세(5번)와 이후 업무 기록 API가 같은 함수로 응답을 만든다.
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Any, Literal
from uuid import uuid4

from .api.sessions import CaseProfile, Region
from .auth import Account, CamelModel
from .errors import ApiError

_BUSINESS_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")

CaseStatus = Literal[
    "RECEIVED", "SCREENED", "ASSESSED", "PLAN_DRAFTED",
    "PLAN_CONFIRMED", "SERVICE_TRACKING", "FIRST_MONITORING_RECORDED", "NOT_ELIGIBLE",
]
AssessmentRoute = Literal["NHIS", "LOCAL"]
ReviewDecision = Literal["KEEP_PLAN", "FOLLOW_UP_NEEDED", "PLAN_CHANGE_RECOMMENDED"]


class Screening(CamelModel):
    screened_on: str
    method: str
    outcome: str


class Assessment(CamelModel):
    assessed_on: str
    result_received_on: str
    outcome: str
    route: AssessmentRoute
    reason: str | None


class Confirmation(CamelModel):
    meeting_on: str
    outcome: str


class Notice(CamelModel):
    announced_on: str


class Linkage(CamelModel):
    linked_on: str
    method: str
    destination_label: str | None


class Delivery(CamelModel):
    observed_on: str
    status: str
    reason: str | None


class PlanItem(CamelModel):
    id: str
    catalog: dict[str, Any]
    linkage: Linkage | None
    delivery: Delivery | None


class Plan(CamelModel):
    prepared_on: str
    goal: str
    items: list[PlanItem]
    confirmation: Confirmation | None
    notice: Notice | None


class Observation(CamelModel):
    item_id: str
    status: str
    reason: str | None


class MonitoringReview(CamelModel):
    reviewed_on: str
    decision: ReviewDecision
    reason: str
    reviewer: str


class Monitoring(CamelModel):
    sequence: int
    monitored_on: str
    method: str
    condition: str
    review_needed: bool
    review_reason: str | None
    observations: list[Observation]
    review: MonitoringReview | None


class CaseEvent(CamelModel):
    id: str
    action: str
    from_status: str | None
    to_status: str
    actor_display_name: str
    actor_role: str
    recorded_at: str
    version: int
    item_id: str | None
    summary: str


class AllowedAction(CamelModel):
    action: str
    item_id: str | None = None


class CaseSummary(CamelModel):
    id: str
    receipt_number: str
    beneficiary_name: str
    received_on: str
    status: CaseStatus
    version: int
    region: Region


class CaseSourceApplication(CamelModel):
    id: str
    revision: int
    submission_number: str


class CaseDetail(CaseSummary):
    profile: CaseProfile
    source_application: CaseSourceApplication | None = None
    notice_method: str
    evidence_checked: bool
    screening: Screening | None
    assessment: Assessment | None
    plan: Plan | None
    monitoring: Monitoring | None
    monitorings: list[Monitoring]
    events: list[CaseEvent]
    allowed_actions: list[AllowedAction]


def can_access(account: Account, case_row: sqlite3.Row) -> bool:
    """읍면동은 소속 읍면동 건, 시군구는 소속 시군구 건 (D-05 공통 전환 조건)."""
    if account.role == "TOWN":
        return case_row["district_code"] == account.district_code and case_row["town_code"] == account.town_code
    return account.role == "DISTRICT" and case_row["district_code"] == account.district_code


def accessible_case(conn: sqlite3.Connection, case_id: str, account: Account) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if row is None or not can_access(account, row):
        raise ApiError(404, "NOT_FOUND", "신청 건을 찾을 수 없습니다.")
    return row


def validate_business_date(value: str) -> str:
    if not _BUSINESS_DATE.fullmatch(value):
        raise ValueError("YYYY-MM-DD 형식이어야 합니다.")
    date.fromisoformat(value)
    return value


def case_timestamp() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def request_hash(body: CamelModel) -> str:
    canonical = json.dumps(
        body.model_dump(by_alias=True), sort_keys=True, separators=(",", ":"), ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def create_case(
    conn: sqlite3.Connection, *, account: Account, profile: CaseProfile, received_on: str,
    notice_method: str, digest: str, idempotency_key: str | None = None,
    source_application: CaseSourceApplication | None = None,
) -> CaseDetail:
    """Create the case and its first event inside the caller's write transaction."""
    seq = conn.execute("SELECT coalesce(max(receipt_seq), 0) + 1 FROM cases").fetchone()[0]
    case_id = str(uuid4())
    now = case_timestamp()
    receipt_number = source_application.submission_number if source_application else f"DEMO-{seq:04d}"
    conn.execute(
        """INSERT INTO cases (
               id, receipt_seq, receipt_number, profile_code, source_application_id, source_application_revision,
               profile_snapshot, district_code, town_code, created_by, idempotency_key, request_hash,
               received_on, notice_method, evidence_checked, status, version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'RECEIVED', 1, ?, ?)""",
        (
            case_id, seq, receipt_number, profile.code,
            source_application.id if source_application else None,
            source_application.revision if source_application else None,
            profile.model_dump_json(by_alias=True), profile.region.district_code, profile.region.town_code,
            account.id, idempotency_key, digest, received_on, notice_method, now, now,
        ),
    )
    conn.execute(
        """INSERT INTO case_events (
               id, case_id, action, from_status, to_status, actor_account_id, actor_display_name,
               actor_role, recorded_at, version, summary
           ) VALUES (?, ?, 'RECEIVE', NULL, 'RECEIVED', ?, ?, ?, ?, 1, ?)""",
        (
            str(uuid4()), case_id, account.id, account.display_name, account.role, now,
            "온라인 신청 접수" if source_application else "신청 접수",
        ),
    )
    return load_case_detail(conn, accessible_case(conn, case_id, account), account)


def case_summary(row: sqlite3.Row) -> CaseSummary:
    profile = CaseProfile.model_validate_json(row["profile_snapshot"])
    return CaseSummary(
        id=row["id"],
        receipt_number=row["receipt_number"],
        beneficiary_name=profile.beneficiary_name,
        received_on=row["received_on"],
        status=row["status"],
        version=row["version"],
        region=profile.region,
    )


def _load_plan(conn: sqlite3.Connection, case_id: str) -> Plan | None:
    plan = conn.execute("SELECT * FROM plans WHERE case_id = ?", (case_id,)).fetchone()
    if plan is None:
        return None
    rows = conn.execute(
        """SELECT i.id, i.catalog_snapshot,
                  l.linked_on, l.method, l.destination_label,
                  d.observed_on, d.status, d.reason
           FROM plan_items i
           LEFT JOIN service_linkages l ON l.plan_item_id = i.id
           LEFT JOIN service_deliveries d ON d.plan_item_id = i.id
           WHERE i.case_id = ? ORDER BY i.position""",
        (case_id,),
    ).fetchall()
    items = []
    for r in rows:
        catalog = json.loads(r["catalog_snapshot"])
        linkage = None
        if r["linked_on"] is not None:
            # 제공기관 의뢰는 선택 시점 기관명, 대상자 안내는 null (D-04 필드 값)
            label = catalog.get("providerName") if r["method"] == "PROVIDER_REFERRAL" else r["destination_label"]
            linkage = Linkage(linked_on=r["linked_on"], method=r["method"], destination_label=label)
        delivery = None
        if r["observed_on"] is not None:
            delivery = Delivery(observed_on=r["observed_on"], status=r["status"], reason=r["reason"])
        items.append(PlanItem(id=r["id"], catalog=catalog, linkage=linkage, delivery=delivery))
    confirmation = (
        Confirmation(meeting_on=plan["meeting_on"], outcome=plan["meeting_outcome"])
        if plan["meeting_on"] is not None else None
    )
    notice = Notice(announced_on=plan["announced_on"]) if plan["announced_on"] is not None else None
    return Plan(prepared_on=plan["prepared_on"], goal=plan["goal"], items=items,
                confirmation=confirmation, notice=notice)


def allowed_actions(
    account: Account, status: str, plan: Plan | None, monitorings: Sequence[Monitoring] = (),
) -> list[AllowedAction]:
    """D-05 전환 조건으로 현재 계정이 실행할 수 있는 동작. 관할 확인은 호출 전에 끝낸다."""
    town = account.role == "TOWN"
    if status == "RECEIVED":
        return [AllowedAction(action="RECORD_SCREENING")] if town else []
    if status == "SCREENED":
        return [] if town else [AllowedAction(action="RECORD_ASSESSMENT")]
    if status == "ASSESSED":
        return [AllowedAction(action="SAVE_DRAFT")] if town else []
    if town and status in ("SERVICE_TRACKING", "FIRST_MONITORING_RECORDED"):
        ready = plan is not None and plan.notice is not None and bool(plan.items) and all(
            item.linkage is not None and item.delivery is not None for item in plan.items
        )
        return [AllowedAction(action="RECORD_MONITORING")] if ready else []
    if status == "FIRST_MONITORING_RECORDED":
        if any(record.review_needed and record.review is None for record in monitorings):
            return [AllowedAction(action="RECORD_MONITORING_REVIEW")]
        return []
    if status == "PLAN_DRAFTED" and plan is not None and plan.confirmation is None:
        if town:
            return [AllowedAction(action="SAVE_DRAFT")]
        return [AllowedAction(action="CONFIRM_PLAN")] if plan.items else []
    if status in ("PLAN_CONFIRMED", "SERVICE_TRACKING") and plan is not None:
        if town:
            return []
        if plan.notice is None:
            return [AllowedAction(action="RECORD_NOTICE")] if status == "PLAN_CONFIRMED" else []
        # 항목별로 연계 전이면 연계, 연계 후면 제공 현황(최초 모니터링 전까지 갱신 가능)
        return [
            AllowedAction(action="RECORD_DELIVERY" if i.linkage else "RECORD_LINKAGE", item_id=i.id)
            for i in plan.items
        ]
    return []


def load_case_detail(conn: sqlite3.Connection, case_row: sqlite3.Row, account: Account) -> CaseDetail:
    case_id = case_row["id"]
    screening = conn.execute(
        "SELECT screened_on, method, outcome FROM screenings WHERE case_id = ?", (case_id,)
    ).fetchone()
    assessment = conn.execute(
        "SELECT assessed_on, result_received_on, outcome, assessment_route AS route, reason FROM assessments WHERE case_id = ?",
        (case_id,),
    ).fetchone()
    monitoring_rows = conn.execute(
        """SELECT m.*, r.reviewed_on, r.decision, r.reason AS decision_reason, a.display_name AS reviewer
           FROM monitorings m
           LEFT JOIN monitoring_reviews r ON r.case_id = m.case_id AND r.sequence = m.sequence
           LEFT JOIN demo_accounts a ON a.id = r.reviewed_by
           WHERE m.case_id = ? ORDER BY m.sequence DESC""", (case_id,),
    ).fetchall()
    monitorings = [
        Monitoring(
            sequence=m["sequence"], monitored_on=m["monitored_on"], method=m["method"], condition=m["condition"],
            review_needed=bool(m["review_needed"]), review_reason=m["review_reason"],
            observations=json.loads(m["observations"]),
            review=MonitoringReview(
                reviewed_on=m["reviewed_on"], decision=m["decision"], reason=m["decision_reason"], reviewer=m["reviewer"],
            ) if m["reviewed_on"] else None,
        )
        for m in monitoring_rows
    ]
    events = conn.execute(
        "SELECT * FROM case_events WHERE case_id = ? ORDER BY version DESC", (case_id,)
    ).fetchall()
    plan = _load_plan(conn, case_id)
    summary = case_summary(case_row)
    return CaseDetail(
        **summary.model_dump(),
        profile=CaseProfile.model_validate_json(case_row["profile_snapshot"]),
        source_application=CaseSourceApplication(
            id=case_row["source_application_id"], revision=case_row["source_application_revision"],
            submission_number=case_row["receipt_number"],
        ) if case_row["source_application_id"] is not None else None,
        notice_method=case_row["notice_method"],
        evidence_checked=bool(case_row["evidence_checked"]),
        screening=Screening(**dict(screening)) if screening else None,
        assessment=Assessment(**dict(assessment)) if assessment else None,
        plan=plan,
        monitoring=monitorings[0] if monitorings else None,
        monitorings=monitorings,
        events=[
            CaseEvent(
                id=e["id"], action=e["action"], from_status=e["from_status"], to_status=e["to_status"],
                actor_display_name=e["actor_display_name"], actor_role=e["actor_role"],
                recorded_at=e["recorded_at"], version=e["version"], item_id=e["plan_item_id"],
                summary=e["summary"],
            )
            for e in events
        ],
        allowed_actions=allowed_actions(account, case_row["status"], plan, monitorings),
    )
