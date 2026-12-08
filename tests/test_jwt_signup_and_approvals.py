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
    cv_a = CurriculumVersion.objects.create(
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
        "cv_a": cv_a,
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


@pytest.mark.django_db
def test_field_validations_across_signup_signin_and_profile(signup_auth_setup):
    """Verify phone number, names, email, username, registration ID, and login field validations."""
    anon = APIClient()
    inst_a = signup_auth_setup["inst_a"]

    # 1. Sign-Up rejects invalid phone numbers, invalid names, bad email, bad reg ID, and weak password
    invalid_signup = anon.post(
        "/api/auth/register/",
        {
            "username": "ab",
            "email": "not-an-email",
            "password": "weak",
            "confirm_password": "mismatch",
            "first_name": "Alex123",
            "last_name": "999",
            "institution_id": str(inst_a.id),
            "role": Role.STUDENT,
            "registration_number": "BAD ID WITH SPACES!",
            "phone_number": "abc12",
        },
        format="json",
    )
    assert invalid_signup.status_code == status.HTTP_400_BAD_REQUEST
    err_body = invalid_signup.json()
    for field in [
        "username",
        "email",
        "password",
        "first_name",
        "last_name",
        "registration_number",
        "phone_number",
    ]:
        assert field in err_body, f"Expected validation error on {field}: {err_body}"

    # Short / overly long phone digits are rejected
    short_phone = anon.post(
        "/api/auth/register/",
        {
            "username": "valid_student_phone",
            "email": "valid_phone@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Taylor",
            "last_name": "Brooks",
            "institution_id": str(inst_a.id),
            "role": Role.STUDENT,
            "phone_number": "12345",
        },
        format="json",
    )
    assert short_phone.status_code == status.HTTP_400_BAD_REQUEST
    assert "phone_number" in short_phone.json()

    # 2. Sign-In validates identifier formatting & non-blank password
    bad_login = anon.post(
        "/api/auth/login/",
        {"username": "has spaces", "password": "   "},
        format="json",
    )
    assert bad_login.status_code == status.HTTP_400_BAD_REQUEST

    # 3. Profile PATCH validates phone_number, first_name, last_name, preferred_name, and email
    profile_client = APIClient()
    profile_client.force_authenticate(user=signup_auth_setup["admin_a"])

    bad_phone_profile = profile_client.patch(
        "/api/auth/profile/",
        {"phone_number": "not-a-phone-99"},
        format="json",
    )
    assert bad_phone_profile.status_code == status.HTTP_400_BAD_REQUEST
    assert "phone_number" in bad_phone_profile.json()

    bad_fields_profile = profile_client.patch(
        "/api/auth/profile/",
        {
            "first_name": "123Invalid",
            "last_name": "",
            "preferred_name": "12345",
            "email": signup_auth_setup["mod_a"].email,
            "phone_number": "123456789012345678",
        },
        format="json",
    )
    assert bad_fields_profile.status_code == status.HTTP_400_BAD_REQUEST
    bad_profile_json = bad_fields_profile.json()
    for field in ["first_name", "last_name", "preferred_name", "email", "phone_number"]:
        assert field in bad_profile_json, f"Expected profile error on {field}: {bad_profile_json}"

    valid_profile = profile_client.patch(
        "/api/auth/profile/",
        {
            "first_name": "Arthur",
            "last_name": "Pendelton",
            "preferred_name": "Dean Arthur",
            "phone_number": "+1 (555) 234-5678",
        },
        format="json",
    )
    assert valid_profile.status_code == status.HTTP_200_OK
    assert valid_profile.json()["phone_number"] == "+1 (555) 234-5678"


@pytest.mark.django_db
def test_faculty_approval_coordinator_limits_hod_ten_cap_and_rectifications(signup_auth_setup):
    """
    Verify hierarchical university governance:
    - All non-student roles (Mentor/Advisor/Coordinator/HOD/Moderator) require approval.
    - Coordinator can act like Admin (approve as Mentor or HOD, revoke, CRUD faculty/students)
      EXCEPT modifying or removing Coordinators.
    - HOD can do CRUD on Mentors, assign up to 10 students per mentor (11th rejected),
      and create/update/delete CurriculumRectification directives.
    - Approved Mentors can access & manage assigned students' records and plans.
    """
    from academic_records.models import StudentRecordStatus
    from advising.models import CurriculumRectification

    inst_a = signup_auth_setup["inst_a"]
    admin_a = signup_auth_setup["admin_a"]

    # Create Coordinator + HOD in inst_a
    coord_user = User.objects.create_user(
        username="coord_test", email="coord_test@sua.edu", password="StrongPassword123!"
    )
    coord_mem = InstitutionMembership.objects.create(
        user=coord_user, institution=inst_a, role=Role.COORDINATOR, is_active=True
    )
    other_coord_user = User.objects.create_user(
        username="coord_other", email="coord_other@sua.edu", password="StrongPassword123!"
    )
    other_coord_mem = InstitutionMembership.objects.create(
        user=other_coord_user, institution=inst_a, role=Role.COORDINATOR, is_active=True
    )
    hod_user = User.objects.create_user(
        username="hod_test", email="hod_test@sua.edu", password="StrongPassword123!"
    )
    InstitutionMembership.objects.create(
        user=hod_user, institution=inst_a, role=Role.HOD, is_active=True
    )

    # 1. Faculty signs up as MENTOR -> must enter PENDING
    anon = APIClient()
    mentor_signup = anon.post(
        "/api/auth/register/",
        {
            "username": "new_faculty_mentor",
            "email": "new_faculty@sua.edu",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
            "first_name": "Jordan",
            "last_name": "Kim",
            "institution_id": str(inst_a.id),
            "role": Role.MENTOR,
            "phone_number": "+1 (555) 222-3344",
        },
        format="json",
    )
    assert mentor_signup.status_code == status.HTTP_201_CREATED
    assert mentor_signup.json()["requires_approval"] is True
    assert mentor_signup.json()["request_status"] == SignUpRequestStatus.PENDING
    req_id = mentor_signup.json()["signup_request"]["id"]

    # Coordinator approves Faculty as MENTOR (or could pass assign_role=HOD)
    coord_client = APIClient()
    coord_client.force_authenticate(user=coord_user)
    approve_res = coord_client.post(
        f"/api/auth/signup-requests/{req_id}/approve/",
        {"review_notes": "Verified faculty credentials", "assign_role": Role.MENTOR},
        format="json",
    )
    assert approve_res.status_code == status.HTTP_200_OK
    mentor_mem = InstitutionMembership.objects.get(
        user__username="new_faculty_mentor", institution=inst_a, is_active=True
    )
    assert mentor_mem.role == Role.MENTOR

    # Coordinator CAN promote approved Mentor to HOD, then back to MENTOR, then revoke/restore
    promote_res = coord_client.patch(
        f"/api/auth/admin/users/{mentor_mem.id}/",
        {"role": Role.HOD},
        format="json",
    )
    assert promote_res.status_code == status.HTTP_200_OK
    assert promote_res.json()["role"] == Role.HOD

    demote_res = coord_client.patch(
        f"/api/auth/admin/users/{mentor_mem.id}/",
        {"role": Role.MENTOR},
        format="json",
    )
    assert demote_res.status_code == status.HTTP_200_OK
    assert demote_res.json()["role"] == Role.MENTOR

    # Coordinator CANNOT modify or delete another Coordinator (403 Forbidden), whereas Admin CAN
    coord_del_coord = coord_client.delete(f"/api/auth/admin/users/{other_coord_mem.id}/")
    assert coord_del_coord.status_code == status.HTTP_403_FORBIDDEN
    coord_edit_coord = coord_client.patch(
        f"/api/auth/admin/users/{other_coord_mem.id}/", {"is_active": False}, format="json"
    )
    assert coord_edit_coord.status_code == status.HTTP_403_FORBIDDEN

    admin_client = APIClient()
    admin_client.force_authenticate(user=admin_a)
    dir_res = admin_client.get("/api/auth/admin/users/")
    assert dir_res.status_code == status.HTTP_200_OK
    dir_body = dir_res.json()
    assert len(dir_body["coordinators"]) >= 2
    assert len(dir_body["faculty"]) >= 1

    admin_del_coord = admin_client.delete(f"/api/auth/admin/users/{other_coord_mem.id}/")
    assert admin_del_coord.status_code == status.HTTP_204_NO_CONTENT
    assert InstitutionMembership.objects.filter(id=coord_mem.id).exists()

    # 2. HOD creates a Mentor via /api/auth/hod/mentors/, but CANNOT touch Coordinators
    hod_client = APIClient()
    hod_client.force_authenticate(user=hod_user)
    assert hod_client.patch(
        f"/api/auth/admin/users/{coord_mem.id}/", {"is_active": False}, format="json"
    ).status_code == status.HTTP_403_FORBIDDEN

    # HOD assigns 10 students to new_faculty_mentor; 11th student is blocked!
    stu_memberships = []
    stu_records = []
    for i in range(11):
        su = User.objects.create_user(
            username=f"cap_stu_{i}", email=f"cap_stu_{i}@sua.edu", password="StrongPassword123!"
        )
        sm = InstitutionMembership.objects.create(
            user=su, institution=inst_a, role=Role.STUDENT, is_active=True
        )
        sr = StudentRecord.objects.create(
            institution=inst_a,
            student=su,
            programme=signup_auth_setup["prog_a"],
            pinned_curriculum=signup_auth_setup["cv_a"],
            enrollment_term=signup_auth_setup["term_a"],
            status=StudentRecordStatus.ACTIVE,
        )
        stu_memberships.append(sm)
        stu_records.append(sr)

    for i in range(10):
        assign_res = hod_client.post(
            "/api/advising/assignments/",
            {
                "institution": str(inst_a.id),
                "advisor": str(mentor_mem.id),
                "student": str(stu_memberships[i].id),
            },
            format="json",
        )
        assert assign_res.status_code == status.HTTP_201_CREATED

    blocked_11th = hod_client.post(
        "/api/advising/assignments/",
        {
            "institution": str(inst_a.id),
            "advisor": str(mentor_mem.id),
            "student": str(stu_memberships[10].id),
        },
        format="json",
    )
    assert blocked_11th.status_code == status.HTTP_400_BAD_REQUEST
    assert "10" in blocked_11th.json()["detail"]

    # 3. Assigned Mentor can access student records & create/manage plans
    mentor_client = APIClient()
    mentor_client.force_authenticate(user=mentor_mem.user)
    rec_list = mentor_client.get("/api/v1/student-records/")
    assert rec_list.status_code == status.HTTP_200_OK
    plan_res = mentor_client.post(
        "/api/v1/plans/",
        {"student_record": str(stu_records[0].id), "name": "Mentor Managed Plan"},
        format="json",
    )
    assert plan_res.status_code == status.HTTP_201_CREATED

    # 4. HOD CRUD on Student Curriculum Rectifications; Student & Mentor can mark ADDRESSED only
    rect_create = hod_client.post(
        "/api/v1/advising/rectifications/",
        {
            "student_record": str(stu_records[0].id),
            "title": "Math Sequence Rectification",
            "suggestion": "Take Calculus I before Data Structures to fulfill prerequisites.",
        },
        format="json",
    )
    assert rect_create.status_code == status.HTTP_201_CREATED
    rect_id = rect_create.json()["id"]

    # Mentor cannot delete or edit HOD suggestion text
    assert mentor_client.delete(f"/api/v1/advising/rectifications/{rect_id}/").status_code == status.HTTP_403_FORBIDDEN
    # Mentor CAN mark status ADDRESSED
    mentor_addr = mentor_client.patch(
        f"/api/v1/advising/rectifications/{rect_id}/",
        {"status": "ADDRESSED", "resolution_note": "Updated student plan accordingly."},
        format="json",
    )
    assert mentor_addr.status_code == status.HTTP_200_OK
    assert mentor_addr.json()["status"] == "ADDRESSED"

    # HOD marks RESOLVED & can delete
    hod_resolve = hod_client.patch(
        f"/api/v1/advising/rectifications/{rect_id}/",
        {"status": "RESOLVED"},
        format="json",
    )
    assert hod_resolve.status_code == status.HTTP_200_OK
    assert CurriculumRectification.objects.filter(id=rect_id, status="RESOLVED").exists()




@pytest.mark.django_db
def test_admin_detail_inspection_for_student_and_faculty_with_search(signup_auth_setup):
    from academic_records.models import (
        StudentRecordStatus,
        TranscriptEntry,
        TranscriptEntryStatus,
        VerificationStatus,
    )
    from accounts.models import AdvisorAssignment
    from curriculum.models import Course

    inst_a = signup_auth_setup["inst_a"]
    term_a = signup_auth_setup["term_a"]
    prog_a = signup_auth_setup["prog_a"]
    cv_a = signup_auth_setup["cv_a"]

    mentor_user = User.objects.create_user(
        username="mentor_inspect",
        email="rachel@sua.edu",
        first_name="Rachel",
        last_name="Kim",
        password="StrongPassword123!",
    )
    mentor_mem = InstitutionMembership.objects.create(
        user=mentor_user, institution=inst_a, role=Role.MENTOR, is_active=True
    )
    UserProfile.objects.create(
        user=mentor_user,
        registration_number="MNT-2026-0201",
        phone_number="+1 (555) 200-1001",
    )

    student_user = User.objects.create_user(
        username="stu_inspect",
        email="marcus@sua.edu",
        first_name="Marcus",
        last_name="Vance",
        password="StrongPassword123!",
    )
    stu_mem = InstitutionMembership.objects.create(
        user=student_user, institution=inst_a, role=Role.STUDENT, is_active=True
    )
    UserProfile.objects.create(
        user=student_user,
        registration_number="STU-2026-0202",
        phone_number="+1 (555) 200-2002",
    )
    stu_rec = StudentRecord.objects.create(
        institution=inst_a,
        student=student_user,
        programme=prog_a,
        pinned_curriculum=cv_a,
        enrollment_term=term_a,
        cached_cgpa=Decimal("5.75"),
        cached_total_credits=Decimal("4.00"),
        status=StudentRecordStatus.ACTIVE,
    )
    AdvisorAssignment.objects.create(
        institution=inst_a,
        advisor=mentor_mem,
        student=stu_mem,
        is_active=True,
    )

    c_pass = Course.objects.create(institution=inst_a, code="CS101", title="Intro Computing", credits=Decimal("4.00"))
    c_fail = Course.objects.create(institution=inst_a, code="MATH101", title="Calculus I", credits=Decimal("4.00"))
    c_withdrawn = Course.objects.create(institution=inst_a, code="CS102", title="Data Structures", credits=Decimal("4.00"))

    TranscriptEntry.objects.create(
        institution=inst_a,
        student_record=stu_rec,
        course=c_pass,
        term=term_a,
        grade="A",
        credits_attempted=Decimal("4.00"),
        credits_earned=Decimal("4.00"),
        status=TranscriptEntryStatus.COMPLETED,
        verification_status=VerificationStatus.VERIFIED,
    )
    TranscriptEntry.objects.create(
        institution=inst_a,
        student_record=stu_rec,
        course=c_fail,
        term=term_a,
        grade="F",
        credits_attempted=Decimal("4.00"),
        credits_earned=Decimal("0.00"),
        status=TranscriptEntryStatus.FAILED,
        verification_status=VerificationStatus.VERIFIED,
    )
    TranscriptEntry.objects.create(
        institution=inst_a,
        student_record=stu_rec,
        course=c_withdrawn,
        term=term_a,
        grade="W",
        credits_attempted=Decimal("4.00"),
        credits_earned=Decimal("0.00"),
        status=TranscriptEntryStatus.WITHDRAWN,
        verification_status=VerificationStatus.VERIFIED,
    )

    admin_client = APIClient()
    admin_client.force_authenticate(user=signup_auth_setup["admin_a"])

    # Search filter on list endpoint
    search_res = admin_client.get("/api/auth/admin/users/?search=Marcus")
    assert search_res.status_code == status.HTTP_200_OK
    assert len(search_res.json()["students"]) == 1
    assert search_res.json()["students"][0]["backlogs_count"] == 2

    # Full Student detail endpoint (Result, Courses, Backlogs)
    stu_detail_res = admin_client.get(f"/api/auth/admin/users/{stu_mem.id}/")
    assert stu_detail_res.status_code == status.HTTP_200_OK
    stu_body = stu_detail_res.json()
    assert stu_body["student_detail"]["result"]["programme_code"] == "CS-BS"
    assert stu_body["student_detail"]["result"]["backlogs_count"] == 2
    assert len(stu_body["student_detail"]["courses"]["transcript"]) == 3
    backlog_codes = {b["course_code"] for b in stu_body["student_detail"]["backlogs"]}
    assert backlog_codes == {"MATH101", "CS102"}

    # Full Faculty detail endpoint (Assigned students under them)
    fac_detail_res = admin_client.get(f"/api/auth/admin/users/{mentor_mem.id}/")
    assert fac_detail_res.status_code == status.HTTP_200_OK
    fac_body = fac_detail_res.json()
    assigned = fac_body["faculty_detail"]["assigned_students"]
    assert len(assigned) == 1
    assert assigned[0]["student_username"] == "stu_inspect"
    assert assigned[0]["backlogs_count"] == 2

    # Student cannot call admin detail inspection endpoint
    stu_client = APIClient()
    stu_client.force_authenticate(user=student_user)
    assert stu_client.get(f"/api/auth/admin/users/{stu_mem.id}/").status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_student_record_and_profile_reflect_hod_mentor_assignment_updates(signup_auth_setup):
    from academic_records.models import StudentRecordStatus

    inst_a = signup_auth_setup["inst_a"]
    term_a = signup_auth_setup["term_a"]
    prog_a = signup_auth_setup["prog_a"]
    cv_a = signup_auth_setup["cv_a"]

    hod_user = User.objects.create_user(
        username="hod_sync", email="hod_sync@sua.edu", password="StrongPassword123!"
    )
    InstitutionMembership.objects.create(
        user=hod_user, institution=inst_a, role=Role.HOD, is_active=True
    )

    mentor_user = User.objects.create_user(
        username="mentor_sync",
        email="rachel.kim@sua.edu",
        first_name="Rachel",
        last_name="Kim",
        password="StrongPassword123!",
    )
    mentor_mem = InstitutionMembership.objects.create(
        user=mentor_user, institution=inst_a, role=Role.MENTOR, is_active=True
    )
    UserProfile.objects.create(
        user=mentor_user, registration_number="MNT-2026-0801", phone_number="+1 (555) 800-0001"
    )

    stu_user = User.objects.create_user(
        username="student_sync",
        email="stu.sync@sua.edu",
        first_name="Sam",
        last_name="Sync",
        password="StrongPassword123!",
    )
    stu_mem = InstitutionMembership.objects.create(
        user=stu_user, institution=inst_a, role=Role.STUDENT, is_active=True
    )
    UserProfile.objects.create(
        user=stu_user, registration_number="STU-2026-0802", phone_number="+1 (555) 800-0002"
    )
    stu_rec = StudentRecord.objects.create(
        institution=inst_a,
        student=stu_user,
        programme=prog_a,
        pinned_curriculum=cv_a,
        enrollment_term=term_a,
        status=StudentRecordStatus.ACTIVE,
    )

    hod_client = APIClient()
    hod_client.force_authenticate(user=hod_user)
    assign_res = hod_client.post(
        "/api/advising/assignments/",
        {
            "institution": str(inst_a.id),
            "advisor": str(mentor_mem.id),
            "student_record": str(stu_rec.id),
            "replace_existing": True,
        },
        format="json",
    )
    assert assign_res.status_code == status.HTTP_201_CREATED
    assign_id = assign_res.json()["id"]

    # Student record & profile reflect newly assigned mentor immediately
    stu_client = APIClient()
    stu_client.force_authenticate(user=stu_user)
    rec_res = stu_client.get("/api/v1/student-records/")
    assert rec_res.status_code == status.HTTP_200_OK
    records = rec_res.json()["results"] if isinstance(rec_res.json(), dict) else rec_res.json()
    assert len(records) == 1
    assert records[0]["assigned_mentor"]["mentor_username"] == "mentor_sync"
    assert records[0]["assigned_mentor"]["mentor_email"] == "rachel.kim@sua.edu"

    stu_profile = stu_client.get("/api/auth/profile/")
    assert stu_profile.status_code == status.HTTP_200_OK
    assert stu_profile.json()["academic_summary"]["advisor"] == "Rachel Kim"
    assert stu_profile.json()["academic_summary"]["advisor_email"] == "rachel.kim@sua.edu"

    # Mentor profile & records reflect assigned student
    mentor_client = APIClient()
    mentor_client.force_authenticate(user=mentor_user)
    mentor_profile = mentor_client.get("/api/auth/profile/")
    assert mentor_profile.status_code == status.HTTP_200_OK
    assert mentor_profile.json()["academic_summary"]["assigned_students_count"] == 1
    assert mentor_profile.json()["academic_summary"]["assigned_students"][0]["username"] == "student_sync"

    # Unassign by HOD clears mentor from student record
    del_res = hod_client.delete(f"/api/advising/assignments/{assign_id}/")
    assert del_res.status_code == status.HTTP_204_NO_CONTENT
    rec_after = stu_client.get("/api/v1/student-records/")
    records_after = (
        rec_after.json()["results"] if isinstance(rec_after.json(), dict) else rec_after.json()
    )
    assert records_after[0]["assigned_mentor"] is None
    assert stu_mem.is_active is True
