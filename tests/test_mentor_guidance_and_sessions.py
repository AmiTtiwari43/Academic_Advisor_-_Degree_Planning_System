import datetime
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from academic_records.models import (
    AcademicTerm,
    StudentRecord,
    StudentRecordStatus,
    TermSeason,
)
from accounts.models import AdvisorAssignment, InstitutionMembership, Role
from advising.models import AdvisingSessionStatus
from curriculum.models import Course, CurriculumStatus, CurriculumVersion, Programme
from institutions.models import Institution
from notifications.models import Notification, NotificationEventType

User = get_user_model()


@pytest.fixture
def advising_session_setup(db):
    inst = Institution.objects.create(
        name="Aurelia University", code="AUST", domain="aust.edu"
    )
    term = AcademicTerm.objects.create(
        institution=inst,
        code="SP2027",
        name="Spring 2027",
        season=TermSeason.SPRING,
        year=2027,
        start_date=datetime.date(2027, 1, 15),
        end_date=datetime.date(2027, 5, 15),
        is_active=True,
    )
    prog = Programme.objects.create(
        institution=inst, code="CS-BS", name="B.S. Computer Science"
    )
    cv = CurriculumVersion.objects.create(
        institution=inst,
        programme=prog,
        version_number=1,
        academic_year="2026-2027",
        status=CurriculumStatus.PUBLISHED,
        total_credits_required=Decimal("120.00"),
    )
    cs301 = Course.objects.create(
        institution=inst,
        code="CS301",
        title="Algorithms & Complexity",
        credits=Decimal("4.00"),
    )
    cs305 = Course.objects.create(
        institution=inst,
        code="CS305",
        title="Operating Systems",
        credits=Decimal("4.00"),
    )

    mentor_user = User.objects.create_user(
        username="mentor_one",
        email="mentor1@aust.edu",
        first_name="Elena",
        last_name="Vance",
        password="StrongPassword123!",
    )
    other_mentor = User.objects.create_user(
        username="mentor_other",
        email="mentor2@aust.edu",
        first_name="Marcus",
        last_name="Hale",
        password="StrongPassword123!",
    )
    student_user = User.objects.create_user(
        username="stu_jordan",
        email="jordan@aust.edu",
        first_name="Jordan",
        last_name="Lee",
        password="StrongPassword123!",
    )

    m_mentor = InstitutionMembership.objects.create(
        user=mentor_user, institution=inst, role=Role.MENTOR, is_active=True
    )
    InstitutionMembership.objects.create(
        user=other_mentor, institution=inst, role=Role.MENTOR, is_active=True
    )
    m_student = InstitutionMembership.objects.create(
        user=student_user, institution=inst, role=Role.STUDENT, is_active=True
    )

    AdvisorAssignment.objects.create(
        institution=inst,
        advisor=m_mentor,
        student=m_student,
        is_active=True,
    )

    student_rec = StudentRecord.objects.create(
        institution=inst,
        student=student_user,
        programme=prog,
        pinned_curriculum=cv,
        enrollment_term=term,
        status=StudentRecordStatus.ACTIVE,
    )

    return {
        "inst": inst,
        "term": term,
        "cs301": cs301,
        "cs305": cs305,
        "mentor": mentor_user,
        "other_mentor": other_mentor,
        "student": student_user,
        "student_rec": student_rec,
    }


@pytest.mark.django_db
def test_mentor_can_give_course_guidance_and_notify_student(advising_session_setup):
    mentor = advising_session_setup["mentor"]
    other_mentor = advising_session_setup["other_mentor"]
    student = advising_session_setup["student"]
    student_rec = advising_session_setup["student_rec"]
    term = advising_session_setup["term"]

    # Unassigned mentor cannot post guidance for this student
    other_client = APIClient()
    other_client.force_authenticate(user=other_mentor)
    denied = other_client.post(
        "/api/v1/advising/guidance/",
        {
            "student_record": str(student_rec.id),
            "title": "Unauthorized Guidance",
            "guidance_notes": "Should be rejected by assignment check.",
            "recommended_courses": ["CS301"],
        },
        format="json",
    )
    assert denied.status_code == status.HTTP_403_FORBIDDEN

    # Assigned mentor creates course guidance
    mentor_client = APIClient()
    mentor_client.force_authenticate(user=mentor)
    created = mentor_client.post(
        "/api/v1/advising/guidance/",
        {
            "student_record": str(student_rec.id),
            "target_term": term.id,
            "title": "Spring 2027 Core Pathway",
            "recommended_courses": [
                {"course_code": "CS301", "course_title": "Algorithms & Complexity"},
                {"course_code": "CS305", "course_title": "Operating Systems"},
            ],
            "guidance_notes": "Take CS301 first alongside CS305 to balance systems and theory load.",
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    guidance_id = created.data["id"]

    # Student received in-app notification
    notif = Notification.objects.filter(
        recipient=student,
        event_type=NotificationEventType.MENTOR_COURSE_GUIDANCE,
    ).first()
    assert notif is not None
    assert "Spring 2027 Core Pathway" in notif.subject

    # Student can view and acknowledge guidance
    student_client = APIClient()
    student_client.force_authenticate(user=student)
    listed = student_client.get("/api/v1/advising/guidance/")
    assert listed.status_code == status.HTTP_200_OK
    rows = listed.data["results"] if isinstance(listed.data, dict) else listed.data
    assert len(rows) == 1
    assert rows[0]["recommended_courses"][0]["course_code"] == "CS301"

    ack = student_client.patch(
        f"/api/v1/advising/guidance/{guidance_id}/",
        {"is_acknowledged": True},
        format="json",
    )
    assert ack.status_code == status.HTTP_200_OK
    assert ack.data["is_acknowledged"] is True


@pytest.mark.django_db
def test_advising_session_request_accept_notify_and_complete_with_subject_decisions(
    advising_session_setup,
):
    mentor = advising_session_setup["mentor"]
    student = advising_session_setup["student"]
    cs301 = advising_session_setup["cs301"]
    cs305 = advising_session_setup["cs305"]

    # 1. Student applies for advising session with selected subjects
    student_client = APIClient()
    student_client.force_authenticate(user=student)
    req_resp = student_client.post(
        "/api/v1/advising/sessions/",
        {
            "purpose": "Need course approval for Algorithms and Operating Systems.",
            "preferred_timing": "Thu 3:00 PM",
            "selected_subjects": [
                {
                    "course_id": str(cs301.id),
                    "course_code": "CS301",
                    "course_title": "Algorithms & Complexity",
                    "term_code": "SP2027",
                },
                {
                    "course_id": str(cs305.id),
                    "course_code": "CS305",
                    "course_title": "Operating Systems",
                    "term_code": "SP2027",
                },
            ],
        },
        format="json",
    )
    assert req_resp.status_code == status.HTTP_201_CREATED
    session_id = req_resp.data["id"]
    assert req_resp.data["status"] == AdvisingSessionStatus.REQUESTED
    assert len(req_resp.data["selected_subjects"]) == 2

    # Mentor receives notification of student's application
    mentor_notif = Notification.objects.filter(
        recipient=mentor,
        event_type=NotificationEventType.ADVISING_SESSION_REQUESTED,
    ).first()
    assert mentor_notif is not None
    assert "Jordan Lee" in mentor_notif.subject

    # Mentor cannot complete session before accepting and assigning time/room
    mentor_client = APIClient()
    mentor_client.force_authenticate(user=mentor)
    premature_complete = mentor_client.post(
        f"/api/v1/advising/sessions/{session_id}/complete/",
        {
            "mentor_feedback": "Good plan.",
            "subject_decisions": [
                {"course_code": "CS301", "decision": "ACCEPTED"},
                {"course_code": "CS305", "decision": "ACCEPTED"},
            ],
        },
        format="json",
    )
    assert premature_complete.status_code == status.HTTP_400_BAD_REQUEST

    # 2. Mentor accepts session with scheduled time & room number
    accept_resp = mentor_client.post(
        f"/api/v1/advising/sessions/{session_id}/accept/",
        {
            "scheduled_time": "2026-12-10 14:30",
            "room_number": "CS-Block Room 304B",
            "mentor_note": "Bring transcript printouts.",
        },
        format="json",
    )
    assert accept_resp.status_code == status.HTTP_200_OK
    assert accept_resp.data["status"] == AdvisingSessionStatus.ACCEPTED
    assert accept_resp.data["scheduled_time"] == "2026-12-10 14:30"
    assert accept_resp.data["room_number"] == "CS-Block Room 304B"

    # Student receives notification containing exact time & room no
    accepted_notif = Notification.objects.filter(
        recipient=student,
        event_type=NotificationEventType.ADVISING_SESSION_ACCEPTED,
    ).first()
    assert accepted_notif is not None
    assert "2026-12-10 14:30" in accepted_notif.subject
    assert "CS-Block Room 304B" in accepted_notif.subject
    assert "CS-Block Room 304B" in accepted_notif.preview
    assert accepted_notif.payload["room_number"] == "CS-Block Room 304B"
    assert accepted_notif.payload["scheduled_time"] == "2026-12-10 14:30"

    # 3. After session completion, mentor gives feedback & accepts/rejects selected subjects
    complete_resp = mentor_client.post(
        f"/api/v1/advising/sessions/{session_id}/complete/",
        {
            "mentor_feedback": "Proceed with CS301 this term; defer CS305 until Computer Organization is cleared.",
            "subject_decisions": [
                {"course_code": "CS301", "decision": "ACCEPTED"},
                {"course_code": "CS305", "decision": "REJECTED"},
            ],
        },
        format="json",
    )
    assert complete_resp.status_code == status.HTTP_200_OK
    assert complete_resp.data["status"] == AdvisingSessionStatus.COMPLETED
    assert complete_resp.data["overall_subjects_decision"] == "PARTIAL"
    decisions = {
        d["course_code"]: d["decision"]
        for d in complete_resp.data["subject_decisions"]
    }
    assert decisions == {"CS301": "ACCEPTED", "CS305": "REJECTED"}

    # Student receives completion notification with feedback & decisions
    comp_notif = Notification.objects.filter(
        recipient=student,
        event_type=NotificationEventType.ADVISING_SESSION_COMPLETED,
    ).first()
    assert comp_notif is not None
    assert "1 accepted, 1 rejected" in comp_notif.preview
    assert comp_notif.payload["accepted_courses"] == ["CS301"]
    assert comp_notif.payload["rejected_courses"] == ["CS305"]
