from base64 import b64decode, b64encode
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfReader

from app.db import connect, init_db
from app.db.seed import seed_demo_data
from app.main import app
from app.registration_photo import MAX_SUBMISSION_BYTES

ORIGIN = {"Origin": "http://127.0.0.1:5173"}
PASSWORD = "registration-test"
SIGNATURES = {
    "applicant": [[[40, 140], [170, 40], [330, 140]]],
    "privacyConsent": [[[50, 45], [150, 150], [370, 45]]],
}
FORM = {
    "applicationType": "FAMILY",
    "regionCode": "DEMO-A-1",
    "beneficiary": {
        "name": "가상 대상자 A",
        "address": "가상 A시 돌봄로 10",
        "mobile": "000-0000-0101",
        "demoId": "DEMO-ID-0101",
        "birthDate": "1945-05-03",
        "sex": "FEMALE",
    },
    "applicant": {
        "name": "가상 신청인 B",
        "address": "가상 A시 신청로 20",
        "mobile": "000-0000-0202",
        "relationship": "CHILD",
    },
    "caregiver": {
        "name": "가상 보호자 C",
        "address": "가상 A시 보호로 30",
        "mobile": "000-0000-0303",
        "relationship": "CHILD",
    },
    "noticeRecipient": "APPLICANT",
    "noticeMethod": "SMS",
    "careNeeds": ["MEAL", "DAILY"],
    "consents": {
        "familyRecord": True, "administrative": True, "personal": True, "sensitive": False, "uniqueId": True,
    },
    "evidence": ["IDENTITY"],
    "confirmed": True,
    "signatures": SIGNATURES,
}


@pytest.fixture
def db_file(tmp_path, monkeypatch):
    path = tmp_path / "registration.sqlite3"
    monkeypatch.setenv("DOLBOMEUM_DB_PATH", str(path))
    monkeypatch.setenv("DOLBOMEUM_APP_ORIGINS", ORIGIN["Origin"])
    init_db(path)
    conn = connect(path)
    try:
        seed_demo_data(conn, PASSWORD)
    finally:
        conn.close()
    return path


def login(client, username, audience):
    return client.post(
        "/api/v1/session", json={"username": username, "password": PASSWORD, "audience": audience}, headers=ORIGIN,
    )


def signature_paths(page):
    pen_width = 0.0
    path = []
    signatures = []
    for operands, operator in page.get_contents().operations:
        if operator == b"w":
            pen_width = float(operands[0])
        if abs(pen_width - 0.9) < 0.001 and operator in (b"m", b"l"):
            x, y = map(float, operands)
            signatures_at_100_dpi = (x / 0.72, (float(page.mediabox.height) - y) / 0.72)
            path.append(signatures_at_100_dpi)
        if operator == b"S" and path:
            signatures.append(path)
            path = []
    return signatures


def assert_signature_in_box(path, box, *, peaks_up):
    left, top, right, bottom = box
    assert len(path) == 3
    assert all(left < x < right and top < y < bottom for x, y in path)
    assert path[0][0] < path[1][0] < path[2][0]
    assert (path[1][1] < path[0][1]) == peaks_up


def test_preview_and_submitted_pdfs_place_each_signature_in_its_form_field(db_file):
    with TestClient(app) as client:
        assert login(client, "demo-applicant-a", "applicant").status_code == 200
        preview_url = "/api/v1/applications/preview"
        headers = {**ORIGIN, "Idempotency-Key": "signed"}
        for signatures in (
            None,
            {"applicant": SIGNATURES["applicant"]},
            {**SIGNATURES, "applicant": [[[100, 100], [100, 100]]]},
            {**SIGNATURES, "applicant": [[[100, 100], [481, 140]]]},
        ):
            invalid = {**FORM, "signatures": signatures}
            assert client.post(preview_url, json=invalid, headers=ORIGIN).status_code == 422
            assert client.post("/api/v1/applications", json=invalid, headers=headers).status_code == 422

        preview = client.post(preview_url, json=FORM, headers=ORIGIN)
        assert preview.status_code == 200, preview.text
        assert client.get("/api/v1/applications").json()["total"] == 0
        submitted = client.post("/api/v1/applications", json=FORM, headers=headers)
        assert submitted.status_code == 201, submitted.text
        assert "signatures" not in submitted.json()["form"]
        changed = {**FORM, "signatures": {**SIGNATURES, "applicant": SIGNATURES["privacyConsent"]}}
        assert client.post("/api/v1/applications", json=changed, headers=headers).status_code == 409

        for kind, key, boxes in (
            ("application", "application", [[(525, 879, 609, 900)], [(541, 533, 609, 555), (541, 667, 609, 690)]]),
            ("privacy-consent", "privacyConsent", [[], [(517, 807, 607, 832)]]),
        ):
            file = client.get(f"/api/v1/applications/{submitted.json()['id']}/documents/{kind}")
            assert file.status_code == 200
            preview_pdf = PdfReader(BytesIO(b64decode(preview.json()[key])))
            submitted_pdf = PdfReader(BytesIO(file.content))
            for before, after, page_boxes in zip(preview_pdf.pages, submitted_pdf.pages, boxes, strict=True):
                assert "모의 확인" not in after.extract_text()
                paths = signature_paths(after)
                assert signature_paths(before) == paths
                for path, box in zip(paths, page_boxes, strict=True):
                    assert_signature_in_box(path, box, peaks_up=kind == "application")


def test_self_applicant_can_use_one_signature_for_both_forms(db_file):
    form = {
        **FORM, "applicationType": "SELF", "applicant": None, "caregiver": None, "noticeRecipient": "BENEFICIARY",
        "evidence": [], "consents": {**FORM["consents"], "familyRecord": None},
        "signatures": {"applicant": SIGNATURES["applicant"]},
    }
    with TestClient(app) as client:
        assert login(client, "demo-applicant-a", "applicant").status_code == 200
        preview = client.post("/api/v1/applications/preview", json=form, headers=ORIGIN)
        assert preview.status_code == 200, preview.text
        consent = PdfReader(BytesIO(b64decode(preview.json()["privacyConsent"])))
        path, = signature_paths(consent.pages[1])
        assert_signature_in_box(path, (517, 807, 607, 832), peaks_up=True)
        application = PdfReader(BytesIO(b64decode(preview.json()["application"])))
        path, = signature_paths(application.pages[1])
        assert_signature_in_box(path, (541, 667, 609, 690), peaks_up=True)


def test_submitted_forms_are_visible_only_to_owner_and_jurisdiction(db_file):
    with TestClient(app) as applicant, TestClient(app) as staff, TestClient(app) as other:
        assert login(applicant, "demo-applicant-a", "applicant").status_code == 200
        assert applicant.get("/api/v1/cases").status_code == 403
        assert applicant.get("/api/v1/intake").status_code == 403

        assert applicant.post("/api/v1/applications/preview", json=FORM, headers=ORIGIN).status_code == 200
        assert applicant.get("/api/v1/applications").json()["total"] == 0
        headers = {**ORIGIN, "Idempotency-Key": "registration-form-test"}
        submitted = applicant.post("/api/v1/applications", json=FORM, headers=headers)
        assert submitted.status_code == 201, submitted.text
        detail = submitted.json()
        assert detail["submissionNumber"].startswith("SIM-")
        retry = applicant.post("/api/v1/applications", json=FORM, headers=headers)
        assert retry.status_code == 200
        assert retry.json()["id"] == detail["id"]
        changed = {**FORM, "noticeMethod": "MAIL"}
        assert applicant.post("/api/v1/applications", json=changed, headers=headers).status_code == 409

        assert login(staff, "demo-town-a", "staff").status_code == 200
        assert staff.get("/api/v1/intake").json()["items"][0]["id"] == detail["id"]
        assert staff.get(f"/api/v1/intake/{detail['id']}").json() == {
            **detail, "caseId": None, "acceptedRevision": None,
        }
        assert staff.get("/api/v1/cases").json()["total"] == 0
        for kind in ("application", "privacy-consent"):
            url = f"/api/v1/applications/{detail['id']}/documents/{kind}"
            own_pdf = applicant.get(url)
            staff_pdf = staff.get(url)
            assert own_pdf.status_code == staff_pdf.status_code == 200
            assert own_pdf.content == staff_pdf.content
            pdf = PdfReader(BytesIO(own_pdf.content))
            assert len(pdf.pages) == 2
            assert all("모의 제출용" in page.extract_text() for page in pdf.pages)
            assert "가상 대상자 A" in pdf.pages[0].extract_text()
            assert "가상 A시 돌봄로 10" in pdf.pages[0].extract_text()

            assert login(other, "demo-applicant-b", "applicant").status_code == 200
            assert other.get(url).status_code == 404
            assert login(other, "demo-town-a2", "staff").status_code == 200
            assert other.get(url).status_code == 404


def test_correction_reuses_number_and_preserves_both_pdf_versions(db_file):
    with TestClient(app) as owner, TestClient(app) as staff, TestClient(app) as other:
        assert login(owner, "demo-applicant-a", "applicant").status_code == 200
        assert login(staff, "demo-town-a", "staff").status_code == 200
        assert login(other, "demo-applicant-b", "applicant").status_code == 200
        assert owner.get("/api/v1/applicant-profile").json()["beneficiary"]["demoId"] == "DEMO-SELF-0101"
        assert other.get("/api/v1/applicant-profile").json()["beneficiary"]["demoId"] == "DEMO-SELF-0201"
        assert staff.get("/api/v1/applicant-profile").status_code == 403

        first = owner.post("/api/v1/applications", json=FORM, headers={**ORIGIN, "Idempotency-Key": "first"}).json()
        path = f"/api/v1/applications/{first['id']}"
        correction = f"/api/v1/intake/{first['id']}/corrections"
        revised = {**FORM, "revision": 1, "beneficiary": {**FORM["beneficiary"], "address": "가상 A시 돌봄로 30"}}
        headers = {**ORIGIN, "Idempotency-Key": "revised"}
        kinds = ("application", "privacy-consent")
        original_pdfs = {kind: owner.get(f"{path}/documents/{kind}").content for kind in kinds}
        assert owner.post(f"{path}/revisions", json=revised, headers=headers).status_code == 409
        assert other.post(f"{path}/revisions", json=revised, headers=headers).status_code == 404

        request = {"revision": 1, "reason": "주소를 확인해 주세요."}
        assert staff.post(correction, json={**request, "reason": " "}, headers=ORIGIN).status_code == 422
        assert staff.post(correction, json=request, headers=ORIGIN).status_code == 200
        pending = owner.get(path).json()
        assert pending["status"] == "CHANGES_REQUESTED" and pending["form"] == first["form"]
        assert owner.post(
            f"{path}/revisions", json={**revised, "regionCode": "DEMO-B-1"}, headers=headers,
        ).status_code == 422

        response = owner.post(f"{path}/revisions", json=revised, headers=headers)
        assert response.status_code == 201, response.text
        second = response.json()
        assert second["submissionNumber"] == first["submissionNumber"] and second["revision"] == 2
        assert [entry["revision"] for entry in second["revisions"]] == [2, 1]
        assert owner.post(f"{path}/revisions", json=revised, headers=headers).status_code == 200
        assert owner.post(
            f"{path}/revisions", json=revised, headers={**ORIGIN, "Idempotency-Key": "different"},
        ).status_code == 409
        assert owner.get("/api/v1/applications").json()["total"] == 1
        assert owner.get(f"{path}?revision=1").json()["form"] == first["form"]
        for kind in kinds:
            assert other.get(f"{path}/documents/{kind}?revision=1").status_code == 404
            assert owner.get(f"{path}/documents/{kind}?revision=1").content == original_pdfs[kind]
            new_pdf = owner.get(f"{path}/documents/{kind}?revision=2").content
            assert "가상 A시 돌봄로 30" in PdfReader(BytesIO(new_pdf)).pages[0].extract_text()


def test_accepts_latest_submission_once_and_shares_progress_with_owner(db_file):
    with TestClient(app) as owner, TestClient(app) as town, TestClient(app) as second_town, TestClient(app) as other:
        for client, username, audience in (
            (owner, "demo-applicant-a", "applicant"),
            (town, "demo-town-a", "staff"),
            (second_town, "demo-town-a", "staff"),
            (other, "demo-town-a2", "staff"),
        ):
            assert login(client, username, audience).status_code == 200

        first = owner.post("/api/v1/applications", json=FORM, headers={**ORIGIN, "Idempotency-Key": "online"}).json()
        application_id = first["id"]
        owner_path = f"/api/v1/applications/{application_id}"
        inbox_path = f"/api/v1/intake/{application_id}"
        accept_path = inbox_path + "/accept"
        receipt_number = first["submissionNumber"]
        confirmation = {"revision": 1, "evidenceChecked": True}
        assert first["progress"] == "SUBMITTED"
        assert owner.post(accept_path, json=confirmation, headers=ORIGIN).status_code == 403
        assert other.post(accept_path, json=confirmation, headers=ORIGIN).status_code == 404
        assert town.post(accept_path, json={**confirmation, "evidenceChecked": False}, headers=ORIGIN).status_code == 422

        correction = {"revision": 1, "reason": "가상 주소를 확인해 주세요."}
        assert town.post(inbox_path + "/corrections", json=correction, headers=ORIGIN).status_code == 200
        assert owner.get(owner_path).json()["progress"] == "CHANGES_REQUESTED"
        assert town.post(accept_path, json=confirmation, headers=ORIGIN).status_code == 409
        assert town.get("/api/v1/cases").json()["total"] == 0

        revised = {**FORM, "revision": 1, "noticeMethod": "MAIL", "noticeRecipient": "BENEFICIARY"}
        resubmit_headers = {**ORIGIN, "Idempotency-Key": "online-revised"}
        second = owner.post(owner_path + "/revisions", json=revised, headers=resubmit_headers)
        assert second.status_code == 201, second.text
        assert second.json()["progress"] == "SUBMITTED"
        assert town.post(accept_path, json=confirmation, headers=ORIGIN).status_code == 409

        barrier = Barrier(2)

        def accept(client):
            barrier.wait(timeout=10)
            return client.post(accept_path, json={**confirmation, "revision": 2}, headers=ORIGIN)

        with ThreadPoolExecutor(max_workers=2) as executor:
            one, two = executor.map(accept, (town, second_town))
        assert sorted((one.status_code, two.status_code)) == [200, 201], (one.text, two.text)
        assert one.json() == two.json()
        accepted = one.json()
        assert accepted["receiptNumber"] == receipt_number

        case_path = f"/api/v1/cases/{accepted['caseId']}"
        case = town.get(case_path).json()
        assert case["sourceApplication"] == {"id": application_id, "revision": 2, "submissionNumber": receipt_number}
        assert case["profile"]["noticeRecipientName"] == FORM["beneficiary"]["name"]
        assert case["noticeMethod"] == "MAIL"
        assert case["status"] == "RECEIVED" and case["version"] == 1
        assert len(case["events"]) == 1 and case["events"][0]["action"] == "RECEIVE"
        assert town.get("/api/v1/cases").json()["total"] == 1
        assert town.get(inbox_path).json()["caseId"] == accepted["caseId"]
        assert owner.get(case_path).status_code == 403
        assert town.post(
            inbox_path + "/corrections", json={**correction, "revision": 2}, headers=ORIGIN,
        ).status_code == 409
        assert owner.post(owner_path + "/revisions", json=revised, headers=resubmit_headers).status_code == 200

        summary = owner.get("/api/v1/applications").json()["items"][0]
        assert summary["progress"] == "RECEIVED" and summary["receivedOn"] == case["receivedOn"]
        record = town.put(case_path + "/screening", headers=ORIGIN, json={
            "version": 1, "screenedOn": case["receivedOn"], "method": "PHONE", "outcome": "LOCAL_ASSESSMENT_REQUIRED",
        })
        assert record.status_code == 200, record.text
        detail = owner.get(owner_path + "?revision=1").json()
        assert detail["progress"] == "ASSESSMENT" and detail["submissionNumber"] == receipt_number
        assert detail["revision"] == 1 and detail["form"] == first["form"]
        assert "caseId" not in detail and "events" not in detail


def test_second_demo_region_can_reach_district_assessment(db_file):
    with TestClient(app) as owner, TestClient(app) as town, TestClient(app) as district:
        assert login(owner, "demo-applicant-b", "applicant").status_code == 200
        assert login(town, "demo-town-b", "staff").status_code == 200
        assert login(district, "demo-district-b", "staff").status_code == 200
        response = owner.post(
            "/api/v1/applications", json={**FORM, "regionCode": "DEMO-B-1"},
            headers={**ORIGIN, "Idempotency-Key": "online-region-b"},
        )
        assert response.status_code == 201, response.text
        application_path = f"/api/v1/applications/{response.json()['id']}"
        accept_path = f"/api/v1/intake/{response.json()['id']}/accept"
        request = {"revision": 1, "evidenceChecked": True}
        assert district.post(accept_path, json=request, headers=ORIGIN).status_code == 403
        accepted = town.post(accept_path, json=request, headers=ORIGIN)
        assert accepted.status_code == 201, accepted.text
        case_path = f"/api/v1/cases/{accepted.json()['caseId']}"
        case = district.get(case_path).json()
        date = case["receivedOn"]
        assert case["region"]["sigungu"] == "진천군"
        assert town.put(case_path + "/screening", headers=ORIGIN, json={
            "version": 1, "screenedOn": date, "method": "PHONE", "outcome": "LOCAL_ASSESSMENT_REQUIRED",
        }).status_code == 200
        reason = "가상 내부 판정 메모"
        assert district.put(case_path + "/assessment", headers=ORIGIN, json={
            "version": 2, "assessedOn": date, "resultReceivedOn": date,
            "outcome": "NOT_ELIGIBLE", "route": "LOCAL", "reason": reason,
        }).status_code == 200
        detail = owner.get(application_path)
        assert detail.json()["progress"] == "ASSESSMENT_COMPLETE"
        assert reason not in detail.text


def test_login_audience_and_evidence_are_checked_before_submission(db_file):
    with TestClient(app) as client:
        assert login(client, "demo-applicant-a", "staff").status_code == 403
        assert client.get("/api/v1/session").status_code == 401
        assert login(client, "demo-town-a", "applicant").status_code == 403
        assert login(client, "demo-applicant-a", "applicant").status_code == 200
        invalid_form = {**FORM, "evidence": []}
        headers = {**ORIGIN, "Idempotency-Key": "registration-evidence-test"}
        assert client.post("/api/v1/applications", json=invalid_form, headers=headers).status_code == 422
        assert client.get("/api/v1/applications").json()["total"] == 0


def test_staff_compare_and_review_attached_evidence_in_jurisdiction(db_file):
    with TestClient(app) as applicant, TestClient(app) as staff, TestClient(app) as other:
        assert login(applicant, "demo-applicant-a", "applicant").status_code == 200
        form = {**FORM, "evidenceSample": "ADDRESS_DIFFERENT"}
        headers = {**ORIGIN, "Idempotency-Key": "registration-attached-evidence"}
        submitted = applicant.post("/api/v1/applications", json=form, headers=headers)
        assert submitted.status_code == 201, submitted.text
        application_id = submitted.json()["id"]
        evidence_url = f"/api/v1/applications/{application_id}/evidence"
        verification_url = f"/api/v1/intake/{application_id}/verification"

        applicant_scan = applicant.get(evidence_url)
        assert applicant_scan.headers["content-type"] == "image/png"
        assert applicant_scan.content.startswith(b"\x89PNG")
        assert login(staff, "demo-town-a", "staff").status_code == 200
        assert staff.get(evidence_url).content == applicant_scan.content
        assert staff.get(verification_url).json() is None
        assert login(other, "demo-town-a2", "staff").status_code == 200
        assert other.get(evidence_url).status_code == 404
        assert other.get(verification_url).status_code == 404

        readings = {
            "name": {"value": "가상대상자 A", "confidence": 96},
            "birthDate": {"value": "1945–05–03", "confidence": 91},
            "demoId": {"value": "DEMO-ID-0101", "confidence": 55},
            "address": {"value": "가상 A시 돌봄로 30", "confidence": 92},
        }
        assert applicant.post(verification_url, json=readings, headers=ORIGIN).status_code == 403
        assert other.post(verification_url, json=readings, headers=ORIGIN).status_code == 404
        created = staff.post(verification_url, json=readings, headers=ORIGIN)
        assert created.status_code == 201, created.text
        attempt = created.json()
        rows = {row["field"]: row for row in attempt["rows"]}
        assert [row["evidenceResult"] for row in rows.values()] == ["MATCH", "MATCH", "NEEDS_REVIEW", "DIFFERENT"]
        assert {row["referenceResult"] for row in rows.values()} == {"MATCH"}

        review_url = f"{verification_url}/{attempt['id']}/review"
        review = {"field": "demoId", "value": "DEMO-ID-0101", "note": "원본 식별자 확인"}
        assert other.put(review_url, json=review, headers=ORIGIN).status_code == 404
        assert applicant.put(review_url, json=review, headers=ORIGIN).status_code == 403
        saved = staff.put(review_url, json=review, headers=ORIGIN)
        assert saved.status_code == 200, saved.text
        assert saved.json()["reviews"]["demoId"]["result"] == "MATCH"
        assert saved.json()["rows"] == attempt["rows"]
        assert staff.get(verification_url).json() == saved.json()
        assert staff.get(evidence_url).content == applicant_scan.content

        rerun = staff.post(verification_url, json=readings, headers=ORIGIN).json()
        assert rerun["id"] != attempt["id"]
        assert rerun["reviews"] == saved.json()["reviews"]
        assert staff.put(review_url, json=review, headers=ORIGIN).status_code == 409


def test_uploaded_photo_is_saved_with_submission_and_compared_with_applicant_values(db_file):
    photo = BytesIO()
    Image.new("RGB", (72, 48), "white").save(photo, format="JPEG")
    image = photo.getvalue()
    encoded = b64encode(image).decode("ascii")
    with TestClient(app) as applicant, TestClient(app) as staff, TestClient(app) as other:
        assert login(applicant, "demo-applicant-a", "applicant").status_code == 200
        headers = {**ORIGIN, "Idempotency-Key": "registration-upload"}
        form = {**FORM, "evidencePhoto": encoded}
        submission = applicant.post("/api/v1/applications", json=form, headers=headers)
        assert submission.status_code == 201, submission.text
        detail = submission.json()
        assert detail["evidenceSource"] == "UPLOAD"
        assert "evidencePhoto" not in detail["form"]
        assert applicant.post("/api/v1/applications", json=form, headers=headers).status_code == 200
        assert applicant.post("/api/v1/applications", json=FORM, headers=headers).status_code == 409
        assert applicant.get("/api/v1/applications").json()["total"] == 1
        application_id = detail["id"]
        evidence_url = f"/api/v1/applications/{application_id}/evidence"
        verification_url = f"/api/v1/intake/{application_id}/verification"
        assert login(staff, "demo-town-a", "staff").status_code == 200
        assert login(other, "demo-town-a2", "staff").status_code == 200
        assert other.get(evidence_url).status_code == 404
        assert login(other, "demo-applicant-b", "applicant").status_code == 200
        assert other.get(evidence_url).status_code == 404
        for viewer in (applicant, staff):
            original = viewer.get(evidence_url)
            assert original.status_code == 200
            assert original.content == image
            assert original.headers["content-type"] == "image/jpeg"
            assert original.headers["cache-control"] == "private, no-store"

        readings = {
            "name": {"value": "가상 대상자 A", "confidence": 95},
            "birthDate": {"value": "1945년 5월 3일", "confidence": 91},
            "demoId": {"value": None, "confidence": 0},
            "address": {"value": "가상 A시 돌봄로 30", "confidence": 92},
        }
        checked = staff.post(verification_url, json=readings, headers=ORIGIN)
        assert checked.status_code == 201, checked.text
        rows = checked.json()["rows"]
        assert [row["evidenceResult"] for row in rows] == ["MATCH", "MATCH", "NEEDS_REVIEW", "DIFFERENT"]
        assert all(row["reference"] is None and row["referenceResult"] is None for row in rows)


def test_invalid_or_oversized_photo_leaves_no_submission(db_file):
    with TestClient(app) as applicant:
        assert login(applicant, "demo-applicant-a", "applicant").status_code == 200
        headers = {**ORIGIN, "Idempotency-Key": "registration-upload-invalid"}
        encoded = b64encode(b"<svg>not a photo</svg>").decode("ascii")
        invalid = applicant.post("/api/v1/applications", json={**FORM, "evidencePhoto": encoded}, headers=headers)
        assert invalid.status_code == 422
        assert invalid.json()["error"]["field"] == "evidencePhoto"
        too_large = applicant.post(
            "/api/v1/applications",
            content=b" " * (MAX_SUBMISSION_BYTES + 1),
            headers={**headers, "Content-Type": "application/json"},
        )
        assert too_large.status_code == 413, too_large.text
        assert applicant.get("/api/v1/applications").json()["total"] == 0


def test_typed_signatures_match_each_signer_and_render_in_both_documents(db_file):
    signatures = {
        "applicant": {"typedName": FORM["applicant"]["name"]},
        "privacyConsent": {"typedName": FORM["caregiver"]["name"]},
    }
    form = {**FORM, "signatures": signatures}
    with TestClient(app, headers=ORIGIN) as owner:
        login(owner, "demo-applicant-a", "applicant")
        for field in signatures:
            wrong = {**form, "signatures": {**signatures, field: {"typedName": "가상 오입력"}}}
            error = owner.post("/api/v1/applications/preview", json=wrong)
            assert error.status_code == 422 and error.json()["error"]["field"] == f"signatures.{field}"
        preview = owner.post("/api/v1/applications/preview", json=form)
        assert preview.status_code == 200
        response = owner.post("/api/v1/applications", json=form, headers={"Idempotency-Key": "names"})
        assert response.status_code == 201
        for kind, key, signer in (
            ("application", "application", "applicant"), ("privacy-consent", "privacyConsent", "privacyConsent"),
        ):
            saved = owner.get(f"/api/v1/applications/{response.json()['id']}/documents/{kind}")
            for data in (saved.content, b64decode(preview.json()[key])):
                back = PdfReader(BytesIO(data)).pages[1].extract_text()
                assert back.count(signatures[signer]["typedName"]) >= 2


def test_draft_is_private_versioned_and_removed_on_success_only(db_file):
    path = "/api/v1/application-drafts/new"
    fields = {**FORM, "beneficiary": {**FORM["beneficiary"], "mobile": ""}, "careNeeds": []}
    with TestClient(app, headers=ORIGIN) as owner, TestClient(app, headers=ORIGIN) as other:
        assert owner.get(path).status_code == 401
        login(owner, "demo-applicant-a", "applicant")
        login(other, "demo-applicant-b", "applicant")
        draft = owner.put(path, json={"fields": fields}).json()
        assert draft["fields"]["beneficiary"]["mobile"] == ""
        assert not {"confirmed", "consents", "signatures", "evidence"} & draft["fields"].keys()
        assert owner.get(path).json() == draft
        assert other.get(path).json() is None
        assert owner.put(path, json={"fields": fields}).status_code == 409
        assert owner.delete(path, params={"token": "old"}).status_code == 409
        assert owner.delete(path, params={"token": draft["token"]}).status_code == 204
        assert owner.get(path).json() is None
        saved = owner.put(path, json={"fields": fields}).json()
        current = owner.put(path, json=saved).json()
        headers = {"Idempotency-Key": "submit"}
        sub = {**FORM, "draftToken": current["token"]}
        assert owner.post("/api/v1/applications", json={**sub, "signatures": None}, headers=headers).status_code == 422
        assert owner.get(path).json() == current
        assert owner.post("/api/v1/applications", json=sub, headers=headers).status_code == 201
        assert owner.get(path).json() is None
        later = owner.put(path, json={"fields": fields}).json()
        assert owner.post("/api/v1/applications", json=sub, headers=headers).status_code == 200
        assert owner.get(path).json() == later
        login(other, "demo-town-a", "staff")
        assert other.get(path).status_code == 403


def test_intake_and_case_search_use_current_version_and_jurisdiction(db_file):
    with TestClient(app, headers=ORIGIN) as owner, TestClient(app, headers=ORIGIN) as town, TestClient(app) as other:
        login(owner, "demo-applicant-a", "applicant")
        login(town, "demo-town-a", "staff")
        login(other, "demo-town-b", "staff")
        first = owner.post("/api/v1/applications", json=FORM, headers={"Idempotency-Key": "first"}).json()
        owner.post("/api/v1/applications", json=FORM, headers={"Idempotency-Key": "second"})
        inbox = "/api/v1/intake"
        number = first["submissionNumber"].lower()
        path = f"{inbox}/{first['id']}"
        draft = f"/api/v1/application-drafts/{first['id']}?revision=1"
        assert owner.put(draft, json={"fields": FORM}).status_code == 409
        assert town.post(path + "/corrections", json={"revision": 1, "reason": "이름 확인"}).status_code == 200
        assert owner.put(draft, json={"fields": FORM}).status_code == 200
        assert owner.get(draft).json()["fields"]["applicationType"] == "FAMILY"
        hits = town.get(inbox, params={"status": "CHANGES_REQUESTED", "q": number, "pageSize": 1}).json()
        assert hits["total"] == 1 and hits["items"][0]["id"] == first["id"]
        assert town.get(inbox, params={"q": "%"}).json()["total"] == 0
        assert town.get(inbox, params={"status": "SUBMITTED"}).json()["total"] == 1
        changed = {**FORM, "revision": 1, "beneficiary": {**FORM["beneficiary"], "name": "가상 변경Z"}}
        response = owner.post(f"/api/v1/applications/{first['id']}/revisions", json=changed,
                              headers={"Idempotency-Key": "correct"})
        assert response.status_code == 201
        assert owner.get(draft).status_code == 409
        assert town.get(inbox, params={"status": "CHANGES_REQUESTED"}).json()["total"] == 0
        assert town.post(path + "/accept", json={"revision": 2, "evidenceChecked": True}).status_code == 201
        for url, status in ((inbox, "ACCEPTED"), ("/api/v1/cases", "RECEIVED")):
            for term in (" 변경z ", number):
                query = {"status": status, "q": term}
                assert town.get(url, params=query).json()["total"] == 1
                assert other.get(url, params=query).json()["total"] == 0
                assert not town.get(url, params={**query, "page": 2}).json()["items"]
        with connect(db_file) as conn:
            assert conn.execute("SELECT count(*) FROM application_drafts").fetchone()[0] == 0


def test_upgrade_from_v6_preserves_accepted_application_and_history(db_file):
    with TestClient(app, headers=ORIGIN) as owner, TestClient(app, headers=ORIGIN) as town:
        login(owner, "demo-applicant-a", "applicant")
        login(town, "demo-town-a", "staff")
        submitted = owner.post("/api/v1/applications", json=FORM, headers={"Idempotency-Key": "upgrade"}).json()
        receipt = town.post(f"/api/v1/intake/{submitted['id']}/accept", json={"revision": 1, "evidenceChecked": True})
        assert receipt.status_code == 201
        path = f"/api/v1/cases/{receipt.json()['caseId']}"
        before = town.get(path).json()
        with connect(db_file) as conn:
            conn.execute("DROP TABLE application_drafts")
            conn.execute("PRAGMA user_version = 6")
        init_db(db_file)
        assert town.get(path).json() == before
        assert owner.get("/api/v1/application-drafts/new").json() is None
        with connect(db_file) as conn:
            assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
