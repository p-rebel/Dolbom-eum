"""Browser regression check for the built UI and an isolated local SQLite database."""

import argparse
import os
import secrets
import socket
import sys
import tempfile
import threading
from contextlib import closing
from pathlib import Path

import uvicorn
from playwright.sync_api import Browser, Page, expect, sync_playwright

from run_local_demo import BACKEND, create_app

sys.path.insert(0, str(BACKEND))

from app.db import connect, init_db
from app.db.seed import seed_demo_data


def button(page: Page, name: str):
    return page.get_by_role("button", name=name, exact=True)


def login(browser: Browser, origin: str, password: str, staff: bool = False) -> Page:
    page = browser.new_page(viewport={"width": 390, "height": 844}, locale="ko-KR")
    page.goto(origin + ("/login/staff" if staff else "/login/applicant"))
    page.fill("#login-username", "demo-town-a" if staff else "demo-applicant-a")
    page.fill("#login-password", password)
    page.click(".login-form button[type=submit]")
    page.wait_for_url(origin + ("/cases" if staff else "/apply/new"))
    return page


def choose(page: Page, *ids: str):
    for field in ids:
        page.locator(f'label[for="{field}"]').click()


def verify(browser: Browser, origin: str, password: str):
    owner = login(browser, origin, password)
    button(owner, "내정보로 채워넣기").click()
    choose(owner, "care-HEALTH")
    button(owner, "임시저장").click()
    expect(owner.get_by_text("신청 정보를 임시저장했습니다.", exact=False)).to_be_visible()
    owner.reload()
    button(owner, "이어서 작성").click()
    expect(owner.locator("#대상자-name")).to_have_value("가상 신청자 A")
    expect(owner.locator("#care-HEALTH")).to_be_checked()
    button(owner, "동의와 증빙으로").click()
    expect(owner.locator("#personal-yes")).not_to_be_checked()
    choose(owner, "administrative-yes", "personal-yes", "sensitive-yes", "uniqueId-yes")
    owner.set_input_files("#evidence-photo", {
        "name": "large.jpg", "mimeType": "image/jpeg", "buffer": bytes(8 * 1024 * 1024 + 1),
    })
    button(owner, "사진 없이 계속").click()
    choose(owner, "confirm-demo-submission")
    button(owner, "이름 입력").click()
    owner.fill("#applicant-signature", "가상 다른이")
    button(owner, "서류 미리보기").click()
    expect(owner.locator("#applicant-signature-error")).to_be_visible()
    owner.fill("#applicant-signature", "가상 신청자 A")
    button(owner, "서류 미리보기").click()
    button(owner, "이전").click()
    choose(owner, "personal-no")
    expect(owner.locator("#confirm-demo-submission")).not_to_be_checked()
    expect(owner.locator("#applicant-signature")).to_have_value("")
    choose(owner, "confirm-demo-submission")
    owner.fill("#applicant-signature", "가상 신청자 A")
    button(owner, "서류 미리보기").click()
    with owner.expect_response(lambda r: r.url.endswith("/applications") and r.request.method == "POST") as response:
        button(owner, "가상 신청 제출").click()
    assert response.value.status == 201
    submission = response.value.json()
    assert submission["form"]["consents"]["personal"] is False and submission["evidenceSource"] is None
    owner.goto(origin + "/apply/new")
    expect(button(owner, "내정보로 채워넣기")).to_be_visible()

    staff = login(browser, origin, password, staff=True)
    staff.goto(origin + "/intake")
    staff.fill("#intake-query", submission["submissionNumber"].lower())
    staff.select_option("#intake-status", "CHANGES_REQUESTED")
    button(staff, "조회").click()
    expect(staff.get_by_text("조건에 맞는 신청이 없습니다.")).to_be_visible()
    staff.select_option("#intake-status", "SUBMITTED")
    button(staff, "조회").click()
    staff.locator(".registration-submission-list a").click()
    choose(staff, "accept-evidence")
    button(staff, "시연 접수 처리").click()
    staff.wait_for_url("**/cases/*")
    staff.goto(origin + "/cases")
    staff.fill("#case-query", "신청자 a")
    staff.select_option("#case-status", "RECEIVED")
    button(staff, "조회").click()
    expect(staff.get_by_text(submission["submissionNumber"], exact=True)).to_be_visible()
    owner.goto(origin + "/my/applications/" + submission["id"])
    expect(owner.locator("#submission-progress").locator("..")).to_contain_text("사전조사")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Optional installed Chromium executable")
    args = parser.parse_args()
    password = secrets.token_urlsafe(16)
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        db = init_db(Path(tmp) / "browser.sqlite3")
        with closing(connect(db)) as conn:
            seed_demo_data(conn, password)
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        os.environ.update(DOLBOMEUM_DB_PATH=str(db), DOLBOMEUM_APP_ORIGINS=origin, DOLBOMEUM_COOKIE_SECURE="false")
        server = uvicorn.Server(uvicorn.Config(create_app(), log_level="warning", proxy_headers=False))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=args.chromium)
                try:
                    verify(browser, origin, password)
                finally:
                    browser.close()
        finally:
            server.should_exit = True
            thread.join(timeout=10)
    print("모바일 신청, 임시저장, 서명, 제출, 검색, 접수와 진행 안내 확인 완료")


if __name__ == "__main__":
    main()
