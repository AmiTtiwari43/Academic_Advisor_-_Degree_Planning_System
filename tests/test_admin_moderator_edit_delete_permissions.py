import datetime
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from academic_records.models import (
    AcademicTerm,
    Exemption,
    StudentRecord,
    StudentRecordStatus,
    TermSeason,
    TranscriptEntry,
    TranscriptEntryStatus,
    TransferCredit,
    VerificationStatus,
)
from accounts.models import AdvisorAssignment, InstitutionMembership, Role
from advising.models import OverallRiskLevel, RiskAcknowledgment, StudentRiskProfile
from career_mapping.models import (
    CareerObjective,
    CourseSkillMapping,
    ProficiencyLevel,
    Skill,
    SkillCategory,
    StudentCareerPreference,
)
from curriculum.models import (
    Course,
    CurriculumStatus,
    CurriculumVersion,
    Programme,
    RequirementGroup,
    RequirementGroupCourse,
    RequirementGroupType,
)
from institutions.models import Institution
from planning.models import Plan, PlanStatus, PlanVersion, PlanVersionStatus

User = get_user_model()


@pytest.fixture
def edit_delete_setup(db):
    inst_a = Institution.objects.create(name="EditDel Univ A", code="EDA", domain="eda.edu")
    inst_b = Institution.objects.create(name="EditDel Univ B", code="EDB", domain="edb.edu")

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
    curr_draft = CurriculumVersion.objects.create(
        institution=inst_a,
        programme=prog_a,
        version_number=1,
        academic_year="2026-2027",
        status=CurriculumStatus.DRAFT,
    )
    curr_pub = CurriculumVersion.objects.create(
        institution=inst_a,
        programme=prog_a,
        version_number=2,
        academic_year="2025-2026",
        status=CurriculumStatus.DRAFT,
    )
    course_a = Course.objects.create(
        institution=inst_a, code="CS101", title="Intro CS", credits=Decimal("4.00")
    )
    course_b = Course.objects.create(
        institution=inst_a, code="CS102", title="Data Structures", credits=Decimal("4.00")
    )
    pub_group = RequirementGroup.objects.create(
        institution=inst_a,
        curriculum_version=curr_pub,
        name="Core",
        group_type=RequirementGroupType.MANDATORY,
        min_credits=Decimal("4.00"),
    )
    RequirementGroupCourse.objects.create(
        requirement_group=pub_group, course=course_a, is_mandatory=True
    )
    curr_pub.status = CurriculumStatus.PUBLISHED
    curr_pub.save()

    admin_user = User.objects.create_user(username="ed_admin", password="Password123!")
    moderator_user = User.objects.create_user(username="ed_moderator", password="Password123!")
    coord_user = User.objects.create_user(username="ed_coord", password="Password123!")
    advisor_user = User.objects.create_user(username="ed_advisor", password="Password123!")
    student_user = User.objects.create_user(username="ed_student", password="Password123!")
    foreign_mod = User.objects.create_user(username="ed_foreign_mod", password="Password123!")

    InstitutionMembership.objects.create(user=admin_user, institution=inst_a, role=Role.ADMIN)
    InstitutionMembership.objects.create(user=moderator_user, institution=inst_a, role=Role.MODERATOR)
    InstitutionMembership.objects.create(user=coord_user, institution=inst_a, role=Role.COORDINATOR)
    m_adv = InstitutionMembership.objects.create(user=advisor_user, institution=inst_a, role=Role.ADVISOR)
    m_stu = InstitutionMembership.objects.create(user=student_user, institution=inst_a, role=Role.STUDENT)
    InstitutionMembership.objects.create(user=foreign_mod, institution=inst_b, role=Role.MODERATOR)

    AdvisorAssignment.objects.create(institution=inst_a, advisor=m_adv, student=m_stu, is_active=True)

    student_rec = StudentRecord.objects.create(
        institution=inst_a,
        student=student_user,
        programme=prog_a,
        pinned_curriculum=curr_pub,
        enrollment_term=term_a,
        status=StudentRecordStatus.ACTIVE,
    )

    return {
        "inst_a": inst_a,
        "inst_b": inst_b,
        "term_a": term_a,
        "prog_a": prog_a,
        "curr_draft": curr_draft,
        "curr_pub": curr_pub,
        "course_a": course_a,
        "course_b": course_b,
        "admin": admin_user,
        "moderator": moderator_user,
        "coord": coord_user,
        "advisor": advisor_user,
        "student": student_user,
        "foreign_mod": foreign_mod,
        "student_rec": student_rec,
    }


@pytest.mark.django_db
@pytest.mark.parametrize("actor_key", ["admin", "moderator"])
def test_admin_and_moderator_can_edit_and_delete_curriculum_entities(edit_delete_setup, actor_key):
    client = APIClient()
    client.force_authenticate(user=edit_delete_setup[actor_key])
    inst_a = edit_delete_setup["inst_a"]

    # 1. Programme create / edit / delete
    p_resp = client.post(
        "/api/v1/programmes/",
        {"code": f"SE-{actor_key[:3].upper()}", "name": "Software Engineering"},
        format="json",
    )
    assert p_resp.status_code == status.HTTP_201_CREATED
    prog_id = p_resp.json()["id"]

    p_patch = client.patch(
        f"/api/v1/programmes/{prog_id}/",
        {"name": "Software Engineering Updated"},
        format="json",
    )
    assert p_patch.status_code == status.HTTP_200_OK
    assert p_patch.json()["name"] == "Software Engineering Updated"

    p_del = client.delete(f"/api/v1/programmes/{prog_id}/")
    assert p_del.status_code == status.HTTP_204_NO_CONTENT

    # 2. Course create / edit / delete
    c_resp = client.post(
        "/api/v1/courses/",
        {"code": f"CS999{actor_key[0].upper()}", "title": "Temp Course", "credits": "3.00"},
        format="json",
    )
    assert c_resp.status_code == status.HTTP_201_CREATED
    course_id = c_resp.json()["id"]

    c_patch = client.patch(
        f"/api/v1/courses/{course_id}/",
        {"title": "Updated Temp Course"},
        format="json",
    )
    assert c_patch.status_code == status.HTTP_200_OK
    assert c_patch.json()["title"] == "Updated Temp Course"

    c_del = client.delete(f"/api/v1/courses/{course_id}/")
    assert c_del.status_code == status.HTTP_204_NO_CONTENT

    # 3. Draft CurriculumVersion edit / delete
    draft_v = CurriculumVersion.objects.create(
        institution=inst_a,
        programme=edit_delete_setup["prog_a"],
        version_number=10 if actor_key == "admin" else 11,
        academic_year="2027-2028",
        status=CurriculumStatus.DRAFT,
    )
    v_patch = client.patch(
        f"/api/v1/curricula/{draft_v.id}/",
        {"academic_year": "2028-2029"},
        format="json",
    )
    assert v_patch.status_code == status.HTTP_200_OK
    assert v_patch.json()["academic_year"] == "2028-2029"

    # RequirementGroup edit / delete on draft
    rg = RequirementGroup.objects.create(
        institution=inst_a,
        curriculum_version=draft_v,
        name="Temp Group",
        group_type=RequirementGroupType.ELECTIVE,
        min_credits=Decimal("6.00"),
    )
    rg_patch = client.patch(
        f"/api/v1/requirement-groups/{rg.id}/",
        {"name": "Edited Group"},
        format="json",
    )
    assert rg_patch.status_code == status.HTTP_200_OK
    assert rg_patch.json()["name"] == "Edited Group"

    rg_del = client.delete(f"/api/v1/requirement-groups/{rg.id}/")
    assert rg_del.status_code == status.HTTP_204_NO_CONTENT

    # PrerequisiteRule create / edit / delete on draft
    pr_resp = client.post(
        "/api/v1/prerequisite-rules/",
        {
            "curriculum_version": str(draft_v.id),
            "course": str(edit_delete_setup["course_b"].id),
            "rule_json": {"schema_version": 1, "type": "course_completed", "course_code": "CS101", "min_grade": "C"},
            "description": "Initial rule",
        },
        format="json",
    )
    assert pr_resp.status_code == status.HTTP_201_CREATED
    pr_id = pr_resp.json()["id"]

    pr_patch = client.patch(
        f"/api/v1/prerequisite-rules/{pr_id}/",
        {"description": "Updated rule"},
        format="json",
    )
    assert pr_patch.status_code == status.HTTP_200_OK
    assert pr_patch.json()["description"] == "Updated rule"

    pr_del = client.delete(f"/api/v1/prerequisite-rules/{pr_id}/")
    assert pr_del.status_code == status.HTTP_204_NO_CONTENT

    v_del = client.delete(f"/api/v1/curricula/{draft_v.id}/")
    assert v_del.status_code == status.HTTP_204_NO_CONTENT

    # 4. Published CurriculumVersion immutability preserved
    pub_v = edit_delete_setup["curr_pub"]
    assert (
        client.patch(
            f"/api/v1/curricula/{pub_v.id}/",
            {"academic_year": "2099-2100"},
            format="json",
        ).status_code
        == status.HTTP_400_BAD_REQUEST
    )
    assert client.delete(f"/api/v1/curricula/{pub_v.id}/").status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
@pytest.mark.parametrize("actor_key", ["admin", "moderator"])
def test_admin_and_moderator_can_edit_and_delete_academic_records(edit_delete_setup, actor_key):
    client = APIClient()
    client.force_authenticate(user=edit_delete_setup[actor_key])
    inst_a = edit_delete_setup["inst_a"]
    student_rec = edit_delete_setup["student_rec"]

    # 1. AcademicTerm create / edit / delete
    t_resp = client.post(
        "/api/v1/terms/",
        {
            "institution": str(inst_a.id),
            "code": f"2028-{actor_key[:3].upper()}",
            "name": "Spring 2028",
            "season": "SPRING",
            "year": 2028,
            "start_date": "2028-01-15",
            "end_date": "2028-05-15",
            "is_active": True,
        },
        format="json",
    )
    assert t_resp.status_code == status.HTTP_201_CREATED
    term_id = t_resp.json()["id"]

    t_patch = client.patch(f"/api/v1/terms/{term_id}/", {"name": "Spring 2028 Updated"}, format="json")
    assert t_patch.status_code == status.HTTP_200_OK
    assert t_patch.json()["name"] == "Spring 2028 Updated"

    t_del = client.delete(f"/api/v1/terms/{term_id}/")
    assert t_del.status_code == status.HTTP_204_NO_CONTENT

    # 2. StudentRecord visibility & edit (for moderator as well as admin)
    sr_get = client.get(f"/api/v1/student-records/{student_rec.id}/")
    assert sr_get.status_code == status.HTTP_200_OK
    sr_patch = client.patch(
        f"/api/v1/student-records/{student_rec.id}/",
        {"status": StudentRecordStatus.PROBATION},
        format="json",
    )
    assert sr_patch.status_code == status.HTTP_200_OK
    assert sr_patch.json()["status"] == StudentRecordStatus.PROBATION

    # 3. TranscriptEntry edit / delete
    te = TranscriptEntry.objects.create(
        institution=inst_a,
        student_record=student_rec,
        course=edit_delete_setup["course_a"],
        term=edit_delete_setup["term_a"],
        grade="B",
        credits_attempted=Decimal("4.00"),
        credits_earned=Decimal("4.00"),
        status=TranscriptEntryStatus.COMPLETED,
        verification_status=VerificationStatus.VERIFIED,
    )
    assert (
        client.patch(f"/api/v1/transcripts/{te.id}/", {"grade": "A"}, format="json").status_code
        == status.HTTP_200_OK
    )
    assert client.delete(f"/api/v1/transcripts/{te.id}/").status_code == status.HTTP_204_NO_CONTENT

    # 4. TransferCredit edit / delete
    tc = TransferCredit.objects.create(
        institution=inst_a,
        student_record=student_rec,
        course_code="EXT-101",
        course_title="External CS",
        source_institution="Partner College",
        credits=Decimal("3.00"),
        grade="A",
    )
    assert (
        client.patch(f"/api/v1/transfer-credits/{tc.id}/", {"is_verified": True}, format="json").status_code
        == status.HTTP_200_OK
    )
    assert client.delete(f"/api/v1/transfer-credits/{tc.id}/").status_code == status.HTTP_204_NO_CONTENT

    # 5. Exemption edit / delete
    ex = Exemption.objects.create(
        institution=inst_a,
        student_record=student_rec,
        course=edit_delete_setup["course_b"],
        reason="AP Exam",
        approved_by=edit_delete_setup["admin"],
    )
    assert (
        client.patch(f"/api/v1/exemptions/{ex.id}/", {"reason": "IB Higher Level"}, format="json").status_code
        == status.HTTP_200_OK
    )
    assert client.delete(f"/api/v1/exemptions/{ex.id}/").status_code == status.HTTP_204_NO_CONTENT


@pytest.mark.django_db
@pytest.mark.parametrize("actor_key", ["student", "advisor"])
def test_student_and_advisor_cannot_edit_or_delete_protected_academic_records(edit_delete_setup, actor_key):
    client = APIClient()
    client.force_authenticate(user=edit_delete_setup[actor_key])
    inst_a = edit_delete_setup["inst_a"]
    term_a = edit_delete_setup["term_a"]
    student_rec = edit_delete_setup["student_rec"]

    assert (
        client.patch(f"/api/v1/terms/{term_a.id}/", {"name": "Hacked Term"}, format="json").status_code
        == status.HTTP_403_FORBIDDEN
    )
    assert client.delete(f"/api/v1/terms/{term_a.id}/").status_code == status.HTTP_403_FORBIDDEN

    assert (
        client.patch(
            f"/api/v1/student-records/{student_rec.id}/",
            {"status": StudentRecordStatus.GRADUATED},
            format="json",
        ).status_code
        == status.HTTP_403_FORBIDDEN
    )
    assert (
        client.delete(f"/api/v1/student-records/{student_rec.id}/").status_code
        == status.HTTP_403_FORBIDDEN
    )

    te = TranscriptEntry.objects.create(
        institution=inst_a,
        student_record=student_rec,
        course=edit_delete_setup["course_a"],
        term=term_a,
        grade="C",
        credits_attempted=Decimal("4.00"),
        credits_earned=Decimal("4.00"),
        status=TranscriptEntryStatus.COMPLETED,
    )
    assert (
        client.patch(f"/api/v1/transcripts/{te.id}/", {"grade": "A+"}, format="json").status_code
        == status.HTTP_403_FORBIDDEN
    )
    assert client.delete(f"/api/v1/transcripts/{te.id}/").status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
@pytest.mark.parametrize("actor_key", ["admin", "moderator"])
def test_admin_and_moderator_can_edit_and_delete_plans_career_advising_and_analytics(
    edit_delete_setup, actor_key
):
    client = APIClient()
    client.force_authenticate(user=edit_delete_setup[actor_key])
    inst_a = edit_delete_setup["inst_a"]
    student_rec = edit_delete_setup["student_rec"]

    # 1. Plan edit & delete (draft)
    plan = Plan.objects.create(
        institution=inst_a,
        student_record=student_rec,
        curriculum_version=edit_delete_setup["curr_pub"],
        name="Draft Plan",
        status=PlanStatus.DRAFT,
    )
    p_patch = client.patch(
        f"/api/v1/plans/{plan.id}/",
        {"expected_row_version": plan.row_version, "name": "Renamed By Staff"},
        format="json",
    )
    assert p_patch.status_code == status.HTTP_200_OK
    assert p_patch.json()["name"] == "Renamed By Staff"
    assert client.delete(f"/api/v1/plans/{plan.id}/").status_code == status.HTTP_204_NO_CONTENT

    # Plan with frozen PlanVersion returns clean 400 on delete (no 500)
    frozen_plan = Plan.objects.create(
        institution=inst_a,
        student_record=student_rec,
        curriculum_version=edit_delete_setup["curr_pub"],
        name="Submitted Plan",
        status=PlanStatus.SUBMITTED,
    )
    PlanVersion.objects.create(
        institution=inst_a,
        plan=frozen_plan,
        version_number=1,
        snapshot_data={"items": []},
        status=PlanVersionStatus.SUBMITTED,
        submitted_by=edit_delete_setup["student"],
    )
    assert client.delete(f"/api/v1/plans/{frozen_plan.id}/").status_code == status.HTTP_400_BAD_REQUEST

    # 2. Career Skill, Objective, Mapping, Preference edit & delete
    skill = Skill.objects.create(
        institution=inst_a,
        code=f"SK_{actor_key.upper()}",
        name="Systems Design",
        category=SkillCategory.TECHNICAL,
    )
    assert (
        client.patch(f"/api/v1/career/skills/{skill.id}/", {"name": "Systems Arch"}, format="json").status_code
        == status.HTTP_200_OK
    )
    obj = CareerObjective.objects.create(
        institution=inst_a,
        code=f"OBJ_{actor_key.upper()}",
        title="Backend Engineer",
    )
    assert (
        client.patch(f"/api/v1/career/objectives/{obj.id}/", {"title": "Staff Backend"}, format="json").status_code
        == status.HTTP_200_OK
    )
    mapping = CourseSkillMapping.objects.create(
        institution=inst_a,
        course=edit_delete_setup["course_a"],
        skill=skill,
        proficiency_level=ProficiencyLevel.INTERMEDIATE,
    )
    pref = StudentCareerPreference.objects.create(
        institution=inst_a,
        student_record=student_rec,
        career_objective=obj,
        priority=1,
    )
    assert (
        client.patch(f"/api/v1/career/preferences/{pref.id}/", {"priority": 2}, format="json").status_code
        == status.HTTP_200_OK
    )
    assert client.delete(f"/api/v1/career/preferences/{pref.id}/").status_code == status.HTTP_204_NO_CONTENT
    assert client.delete(f"/api/v1/career/course-skills/{mapping.id}/").status_code == status.HTTP_204_NO_CONTENT
    assert client.delete(f"/api/v1/career/objectives/{obj.id}/").status_code == status.HTTP_204_NO_CONTENT
    assert client.delete(f"/api/v1/career/skills/{skill.id}/").status_code == status.HTTP_204_NO_CONTENT

    # 3. Advising RiskAcknowledgment edit & delete + Risk summary + Analytics
    assert client.get("/api/v1/advising/risks/summary/").status_code == status.HTTP_200_OK
    assert client.get("/api/v1/analytics/overview/").status_code == status.HTTP_200_OK
    assert client.get("/api/v1/analytics/advisor-workload/").status_code == status.HTTP_200_OK

    profile = StudentRiskProfile.objects.create(
        institution=inst_a,
        student_record=student_rec,
        overall_risk_level=OverallRiskLevel.MEDIUM,
    )
    ack = RiskAcknowledgment.objects.create(
        institution=inst_a,
        risk_profile=profile,
        indicator_code="LOW_VELOCITY",
        advisor=edit_delete_setup["advisor"],
        notes="Initial advisor note",
    )
    assert (
        client.patch(
            f"/api/v1/advising/risks/acknowledgments/{ack.id}/",
            {"notes": "Updated by admin/mod"},
            format="json",
        ).status_code
        == status.HTTP_200_OK
    )
    assert (
        client.delete(f"/api/v1/advising/risks/acknowledgments/{ack.id}/").status_code
        == status.HTTP_204_NO_CONTENT
    )


@pytest.mark.django_db
def test_student_cannot_edit_or_delete_risk_acknowledgments_and_cross_tenant_mod_gets_404(edit_delete_setup):
    inst_a = edit_delete_setup["inst_a"]
    student_rec = edit_delete_setup["student_rec"]
    profile = StudentRiskProfile.objects.create(
        institution=inst_a,
        student_record=student_rec,
        overall_risk_level=OverallRiskLevel.HIGH,
    )
    ack = RiskAcknowledgment.objects.create(
        institution=inst_a,
        risk_profile=profile,
        indicator_code="CGPA_DROP",
        advisor=edit_delete_setup["advisor"],
        notes="Advisor note",
    )

    student_client = APIClient()
    student_client.force_authenticate(user=edit_delete_setup["student"])
    assert (
        student_client.patch(
            f"/api/v1/advising/risks/acknowledgments/{ack.id}/",
            {"notes": "Tampered"},
            format="json",
        ).status_code
        == status.HTTP_403_FORBIDDEN
    )
    assert (
        student_client.delete(f"/api/v1/advising/risks/acknowledgments/{ack.id}/").status_code
        == status.HTTP_403_FORBIDDEN
    )

    # Cross-tenant moderator gets 404 (no existence leakage)
    foreign_client = APIClient()
    foreign_client.force_authenticate(user=edit_delete_setup["foreign_mod"])
    assert (
        foreign_client.patch(
            f"/api/v1/courses/{edit_delete_setup['course_a'].id}/",
            {"title": "Hacked"},
            format="json",
        ).status_code
        == status.HTTP_404_NOT_FOUND
    )
    assert (
        foreign_client.delete(f"/api/v1/courses/{edit_delete_setup['course_a'].id}/").status_code
        == status.HTTP_404_NOT_FOUND
    )


@pytest.mark.django_db
@pytest.mark.parametrize("actor_key", ["student", "advisor", "coord", "admin", "moderator"])
def test_all_profiles_can_add_move_and_remove_plan_courses_via_both_url_styles(
    edit_delete_setup, actor_key
):
    inst_a = edit_delete_setup["inst_a"]
    student_rec = edit_delete_setup["student_rec"]
    term_a = edit_delete_setup["term_a"]
    course_a = edit_delete_setup["course_a"]

    term_b = AcademicTerm.objects.create(
        institution=inst_a,
        code="2027-SPRING",
        name="Spring 2027",
        season=TermSeason.SPRING,
        year=2027,
        start_date=datetime.date(2027, 1, 15),
        end_date=datetime.date(2027, 5, 15),
    )

    plan = Plan.objects.create(
        institution=inst_a,
        student_record=student_rec,
        curriculum_version=edit_delete_setup["curr_pub"],
        name=f"Plan-{actor_key}",
        status=PlanStatus.DRAFT,
    )

    client = APIClient()
    client.force_authenticate(user=edit_delete_setup[actor_key])

    # Test underscored add_course, move_course, remove_course aliases
    add_res = client.post(
        f"/api/v1/plans/{plan.id}/add_course/",
        {"course_id": str(course_a.id), "planned_term_id": term_a.id, "term_index": 1},
        format="json",
    )
    assert add_res.status_code == status.HTTP_201_CREATED
    item_id = add_res.json()["id"]

    move_res = client.post(
        f"/api/v1/plans/{plan.id}/move_course/",
        {"plan_item_id": item_id, "target_term_id": term_b.id, "target_term_index": 2},
        format="json",
    )
    assert move_res.status_code == status.HTTP_200_OK
    assert move_res.json()["term_index"] == 2

    rem_res = client.post(
        f"/api/v1/plans/{plan.id}/remove_course/",
        {"plan_item_id": item_id},
        format="json",
    )
    assert rem_res.status_code == status.HTTP_204_NO_CONTENT

    # Also test hyphenated add-course / remove-course
    add_h = client.post(
        f"/api/v1/plans/{plan.id}/add-course/",
        {"course_id": str(course_a.id), "planned_term_id": term_a.id, "term_index": 1},
        format="json",
    )
    assert add_h.status_code == status.HTTP_201_CREATED
    rem_h = client.post(
        f"/api/v1/plans/{plan.id}/remove-course/",
        {"plan_item_id": add_h.json()["id"]},
        format="json",
    )
    assert rem_h.status_code == status.HTTP_204_NO_CONTENT

