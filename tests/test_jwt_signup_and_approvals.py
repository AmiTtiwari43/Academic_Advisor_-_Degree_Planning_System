import datetime
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from academic_records.models import AcademicTerm, StudentRecord, TermSeason
from accounts.models import (
    InstitutionMembership,
    Role,
    SignUpRequest,
    SignUpRequestStatus,
    UserProfile,
)
from accounts.services import set_user_active_status
from curriculum.models import CurriculumStatus, CurriculumVersion, Programme
from institutions.models import Institution

User = get_user_model()


@pytest.fixture
def signup_auth_setup(db):
    inst_a = Institution.objects.create(name="Summit Univ A", code="SUA", domain="sua.edu")
    inst_b = Institution.objects.create(name="Summit Univ B", code="SUB", domain="sub.edu")

    term_a = AcademicTerm.objects.create(
        institution=inst_a,
        code="2026-FALL",
        name="Fall 2026",
        season=TermSeason.FALL,
        year=2026,
        start_date=datetime.date(2026, 9, 1),
        end_date=datetime.date(2026, 12, 15),
    )
    prog_a = Programme.objects.create(institution=inst_a, code="CS-BS", name="B.S. Computer Science")
    CurriculumVersion.objects.create(
        institution=inst_a,
        programme=prog_a,
        version_number=1,
        academic_year="2026-2027",
        status=CurriculumStatus.PUBLISHED,
        total_credits_required=Decimal("120.00"),
    )

    admin_a = User.objects.create_user(username="sua_admin", email="admin@sua.edu", password="StrongPassword123!")
    InstitutionMembership.objects.create(user=admin_a, institution=inst_a, role=Role.ADMIN, is_active=True)

    mod_a = User.objects.create_user(username="sua_mod", email="mod@sua.edu", password="StrongPassword123!")
    InstitutionMembership.objects.create(user=mod_a, institution=inst_a, role=Role.MODERATOR, is_active=True)

    admin_b = User.objects.create_user(username="sub_admin", email="admin@sub.edu", password="StrongPassword123!")
    InstitutionMembership.objects.create(user=admin_b, institution=inst_b, role=Role.ADMIN, is_active=True)

    return {
        "inst_a": inst_a,
        "inst_b": inst_b,
        "term_a": term_a,
        "prog_a": prog_a,
        "admin_a": admin_a,
        "mod_a": mod_a,
        "admin_b": admin_b,
    }


@pytest.mark.django_db
def test_student_signup_persists_db_issues_jwt_and_allows_registration_id_login(signup_auth_setup):
    client = APIClient()
    inst_a = signup_auth_setup["inst_a"]

    # Validation checks: mismatched password & weak password
    bad_resp = client.post(
        "/api/auth/register/",
        {
            "username": "new_stu_1",
            "email": "new_stu_1@sua.edu",
            "password": "short",
            "confirm_password": "mismatch",
            "first_name": "Maya",
            "last_name": "Lin",
            "institution_id": str(inst_a.id),
            "role": Role.STUDENT,
            "registration_number": "UNIV-2026-8801",
        },
        format="json",
    )
    assert bad_resp.status_code == status.HTTP_400_BAD_REQUEST

    # Valid Student signup with university Registration ID
    reg_resp = client.post(
        "/api/auth/register/",
        {
            "username": "maya_student",
            "email": "maya@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Maya",
            "last_name": "Lin",
            "institution_id": str(inst_a.id),
            "role": Role.STUDENT,
            "registration_number": "UNIV-2026-8801",
            "phone_number": "+1-555-0199",
        },
        format="json",
    )
    assert reg_resp.status_code == status.HTTP_201_CREATED
    reg_data = reg_resp.json()
    assert reg_data["requires_approval"] is False
    assert reg_data["request_status"] == SignUpRequestStatus.APPROVED
    assert reg_data["access"]
    assert reg_data["refresh"]
    assert reg_data["registration_number"] == "UNIV-2026-8801"

    # Persisted in database
    user = User.objects.get(username="maya_student")
    assert user.is_active is True
    assert UserProfile.objects.get(user=user).registration_number == "UNIV-2026-8801"
    assert InstitutionMembership.objects.filter(user=user, institution=inst_a, role=Role.STUDENT, is_active=True).exists()
    assert StudentRecord.objects.filter(student=user, institution=inst_a).exists()

    # Duplicate registration ID rejected
    dup_resp = client.post(
        "/api/auth/register/",
        {
            "username": "maya_student_2",
            "email": "maya2@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Maya",
            "last_name": "Two",
            "institution_id": str(inst_a.id),
            "role": Role.STUDENT,
            "registration_number": "univ-2026-8801",
        },
        format="json",
    )
    assert dup_resp.status_code == status.HTTP_400_BAD_REQUEST

    # Student can sign in using University Registration ID via /api/auth/login/ and /api/auth/token/
    anon = APIClient()
    login_res = anon.post(
        "/api/auth/login/",
        {"username": "univ-2026-8801", "password": "StrongPassword123!"},
        format="json",
    )
    assert login_res.status_code == status.HTTP_200_OK
    access_token = login_res.json()["access"]
    refresh_token = login_res.json()["refresh"]

    token_res = anon.post(
        "/api/auth/token/",
        {"registration_number": "UNIV-2026-8801", "password": "StrongPassword123!"},
        format="json",
    )
    assert token_res.status_code == status.HTTP_200_OK
    assert token_res.json()["access"]

    # JWT Bearer authentication works on protected endpoints
    jwt_client = APIClient()
    jwt_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
    me_res = jwt_client.get("/api/auth/me/")
    assert me_res.status_code == status.HTTP_200_OK
    assert me_res.json()["username"] == "maya_student"

    # Refresh token endpoint issues fresh tokens
    refresh_res = anon.post("/api/auth/token/refresh/", {"refresh": refresh_token}, format="json")
    assert refresh_res.status_code == status.HTTP_200_OK
    new_access = refresh_res.json()["access"]

    # Deactivating user immediately revokes existing JWT tokens
    set_user_active_status(user, is_active=False)
    jwt_client.credentials(HTTP_AUTHORIZATION=f"Bearer {new_access}")
    assert jwt_client.get("/api/auth/me/").status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
@pytest.mark.parametrize("requested_role", [Role.MODERATOR, Role.HOD])
def test_moderator_and_hod_signup_requires_admin_approval_and_persists(signup_auth_setup, requested_role):
    client = APIClient()
    inst_a = signup_auth_setup["inst_a"]

    # Self-registration as ADMIN is strictly rejected
    admin_reg = client.post(
        "/api/auth/register/",
        {
            "username": "illegal_admin",
            "email": "illegal_admin@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Bad",
            "last_name": "Actor",
            "institution_id": str(inst_a.id),
            "role": Role.ADMIN,
        },
        format="json",
    )
    assert admin_reg.status_code == status.HTTP_400_BAD_REQUEST

    # Moderator or HOD sign-up enters PENDING state
    resp = client.post(
        "/api/auth/register/",
        {
            "username": f"pending_{requested_role.lower()}",
            "email": f"pending_{requested_role.lower()}@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Dr.",
            "last_name": requested_role.title(),
            "institution_id": str(inst_a.id),
            "role": requested_role,
            "notes": "Department onboarding",
        },
        format="json",
    )
    assert resp.status_code == status.HTTP_201_CREATED
    body = resp.json()
    assert body["requires_approval"] is True
    assert body["request_status"] == SignUpRequestStatus.PENDING
    assert "access" not in body
    req_id = body["signup_request"]["id"]

    # Cannot sign in while PENDING
    blocked_login = client.post(
        "/api/auth/login/",
        {"username": f"pending_{requested_role.lower()}", "password": "StrongPassword123!"},
        format="json",
    )
    assert blocked_login.status_code == status.HTTP_400_BAD_REQUEST
    assert "pending administrator approval" in blocked_login.json()["detail"].lower()

    # Non-admin (even an active Moderator) CANNOT list or approve sign-up requests
    mod_client = APIClient()
    mod_client.force_authenticate(user=signup_auth_setup["mod_a"])
    assert mod_client.get("/api/auth/signup-requests/").status_code == status.HTTP_403_FORBIDDEN
    assert mod_client.post(f"/api/auth/signup-requests/{req_id}/approve/", {}, format="json").status_code == status.HTTP_403_FORBIDDEN

    # Cross-tenant Admin gets 404 (no tenant leakage)
    foreign_admin_client = APIClient()
    foreign_admin_client.force_authenticate(user=signup_auth_setup["admin_b"])
    assert foreign_admin_client.post(f"/api/auth/signup-requests/{req_id}/approve/", {}, format="json").status_code == status.HTTP_404_NOT_FOUND

    # Same-institution Admin lists and approves the request
    admin_client = APIClient()
    admin_client.force_authenticate(user=signup_auth_setup["admin_a"])
    list_res = admin_client.get("/api/auth/signup-requests/?status=PENDING")
    assert list_res.status_code == status.HTTP_200_OK
    assert any(r["id"] == req_id for r in list_res.json())

    approve_res = admin_client.post(
        f"/api/auth/signup-requests/{req_id}/approve/",
        {"review_notes": "Verified faculty credentials"},
        format="json",
    )
    assert approve_res.status_code == status.HTTP_200_OK
    assert approve_res.json()["status"] == SignUpRequestStatus.APPROVED

    # Verify DB persistence & now user can log in and receive JWT
    req_obj = SignUpRequest.objects.get(id=req_id)
    assert req_obj.status == SignUpRequestStatus.APPROVED
    assert req_obj.reviewed_by == signup_auth_setup["admin_a"]
    assert req_obj.user.is_active is True
    assert InstitutionMembership.objects.filter(
        user=req_obj.user, institution=inst_a, role=requested_role, is_active=True
    ).exists()

    login_after = client.post(
        "/api/auth/login/",
        {"username": f"pending_{requested_role.lower()}", "password": "StrongPassword123!"},
        format="json",
    )
    assert login_after.status_code == status.HTTP_200_OK
    assert login_after.json()["access"]


@pytest.mark.django_db
def test_admin_can_reject_moderator_signup_request(signup_auth_setup):
    client = APIClient()
    inst_a = signup_auth_setup["inst_a"]

    resp = client.post(
        "/api/auth/register/",
        {
            "username": "rejected_mod",
            "email": "rejected_mod@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Unverified",
            "last_name": "User",
            "institution_id": str(inst_a.id),
            "role": Role.MODERATOR,
        },
        format="json",
    )
    assert resp.status_code == status.HTTP_201_CREATED
    req_id = resp.json()["signup_request"]["id"]

    admin_client = APIClient()
    admin_client.force_authenticate(user=signup_auth_setup["admin_a"])
    rej_res = admin_client.post(
        f"/api/auth/signup-requests/{req_id}/reject/",
        {"review_notes": "Not on department roster"},
        format="json",
    )
    assert rej_res.status_code == status.HTTP_200_OK
    assert rej_res.json()["status"] == SignUpRequestStatus.REJECTED

    login_res = client.post(
        "/api/auth/login/",
        {"username": "rejected_mod", "password": "StrongPassword123!"},
        format="json",
    )
    assert login_res.status_code == status.HTTP_400_BAD_REQUEST
    assert "declined" in login_res.json()["detail"].lower()
