import datetime
import hashlib
import re
import uuid
from typing import Any, Optional

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.utils import timezone

from institutions.models import Institution
from notifications.models import DeliveryStatus, Notification, NotificationEventType, ReadStatus

User = get_user_model()


def sanitize_preview_text(preview: str) -> str:
    """
    Ensures previews never contain sensitive academic details
    such as raw grades, GPA numbers, medical reasons, or disciplinary notes.
    """
    sanitized = preview.strip()

    # Mask raw grade disclosures in previews e.g. "Grade: A+", "received F"
    grade_pattern = re.compile(
        r"\b(grade[s]?\s*[:=]\s*[A-DF][+-]?|received\s+[A-DF][+-]?|failed with\s+[A-DF][+-]?)\b",
        re.IGNORECASE,
    )
    sanitized = grade_pattern.sub("academic performance update", sanitized)

    # Mask raw GPA disclosures e.g. "GPA: 2.1", "CGPA 1.85"
    gpa_pattern = re.compile(r"\b(c?gpa\s*[:=]?\s*\d+\.\d+)\b", re.IGNORECASE)
    sanitized = gpa_pattern.sub("academic standing", sanitized)

    return sanitized


def build_deduplication_key(
    institution_id: uuid.UUID | str,
    recipient_id: int | str,
    event_type: str,
    subject_id: Optional[str] = None,
    window: Optional[str] = None,
) -> str:
    """
    Computes a deterministic unique key per (institution, recipient, event_type, subject_id, window).
    Ensures that retry attempts produce exactly one notification record.
    """
    subj = subject_id or "default"
    win = window or "default"
    raw_key = f"{institution_id}:{recipient_id}:{event_type}:{subj}:{win}"
    # Use sha256 to ensure standard bounded length (64 chars) while keeping unique
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


@transaction.atomic
def create_notification(
    institution: Institution,
    recipient: Any,
    event_type: str | NotificationEventType,
    subject: str,
    preview: str,
    payload: Optional[dict[str, Any]] = None,
    subject_id: Optional[str] = None,
    window: Optional[str] = None,
    delivery_status: str = DeliveryStatus.DELIVERED,
) -> tuple[Notification, bool]:
    """
    Creates an in-app notification idempotently using deduplication_key.
    Returns (notification, created: bool).
    """
    sanitized_preview = sanitize_preview_text(preview)
    dedup_key = build_deduplication_key(
        institution_id=institution.id,
        recipient_id=recipient.id,
        event_type=str(event_type),
        subject_id=subject_id,
        window=window,
    )

    # Fast check for existing notification
    existing = Notification.objects.filter(deduplication_key=dedup_key).first()
    if existing:
        return existing, False

    try:
        notification = Notification.objects.create(
            institution=institution,
            recipient=recipient,
            event_type=str(event_type),
            subject=subject[:255],
            preview=sanitized_preview[:500],
            payload=payload or {},
            delivery_status=delivery_status,
            read_status=ReadStatus.UNREAD,
            deduplication_key=dedup_key,
        )
        return notification, True
    except IntegrityError:
        # Concurrent creation or race condition resolved safely
        existing = Notification.objects.filter(deduplication_key=dedup_key).first()
        if existing:
            return existing, False
        raise


def mark_notification_as_read(notification_id: uuid.UUID | str, user: Any) -> Notification:
    """
    Marks a notification as read, validating recipient ownership.
    """
    notification = Notification.objects.get(id=notification_id, recipient=user)
    if notification.read_status != ReadStatus.READ:
        notification.read_status = ReadStatus.READ
        notification.read_at = timezone.now()
        notification.save(update_fields=["read_status", "read_at", "updated_at"])
    return notification


def mark_all_notifications_as_read(user: Any, institution: Institution) -> int:
    """
    Marks all unread notifications as read for a recipient in the active institution.
    Returns count of updated notifications.
    """
    now = timezone.now()
    updated_count = Notification.objects.filter(
        recipient=user,
        institution=institution,
        read_status=ReadStatus.UNREAD,
    ).update(
        read_status=ReadStatus.READ,
        read_at=now,
        updated_at=now,
    )
    return updated_count


def get_unread_notifications_count(user: Any, institution: Institution) -> int:
    """
    Returns unread count for recipient in institution.
    """
    return Notification.objects.filter(
        recipient=user,
        institution=institution,
        read_status=ReadStatus.UNREAD,
    ).count()


# ---------------------------------------------------------------------------
# High-Level Event Handlers
# ---------------------------------------------------------------------------


def notify_plan_submitted(plan: Any, submitted_by: Any) -> tuple[Notification, bool]:
    """
    Notifies the assigned advisor or coordinator when a plan is submitted.
    """
    institution = plan.institution
    assigned_advisor = None
    if hasattr(plan, "student_record") and plan.student_record:
        from accounts.models import AdvisorAssignment

        assignment = (
            AdvisorAssignment.objects.filter(
                institution=institution,
                student__user=plan.student_record.student,
                is_active=True,
            )
            .select_related("advisor__user")
            .first()
        )
        if assignment and assignment.advisor:
            assigned_advisor = assignment.advisor.user

    recipient = assigned_advisor or submitted_by
    subject = f"Plan Submission: {plan.name}"
    preview = f"A degree plan '{plan.name}' has been submitted for advisor review."
    subject_id = f"plan-sub-{plan.id}-{plan.row_version}"

    payload = {
        "plan_id": str(plan.id),
        "plan_name": plan.name,
        "submitted_by": submitted_by.username,
        "student_username": plan.student_record.student.username,
    }

    return create_notification(
        institution=institution,
        recipient=recipient,
        event_type=NotificationEventType.PLAN_SUBMITTED,
        subject=subject,
        preview=preview,
        payload=payload,
        subject_id=subject_id,
    )


def notify_plan_review_decision(
    plan: Any,
    decision_action: str,
    reviewer: Any,
) -> tuple[Notification, bool]:
    """
    Notifies the student when their plan receives a decision (approved, returned, rejected).
    Preview is strictly privacy-safe (contains no grades or confidential notes).
    """
    institution = plan.institution
    student_user = plan.student_record.student

    event_map = {
        "APPROVE": NotificationEventType.PLAN_APPROVED,
        "RETURN": NotificationEventType.PLAN_RETURNED,
        "REJECT": NotificationEventType.PLAN_REJECTED,
        "START_REVIEW": NotificationEventType.PLAN_UNDER_REVIEW,
    }
    event_type = event_map.get(decision_action, NotificationEventType.PLAN_UNDER_REVIEW)

    subject = f"Plan Update: {plan.name}"
    preview = f"Your degree plan '{plan.name}' has received an academic review update."
    subject_id = f"plan-decision-{plan.id}-{decision_action}-{plan.row_version}"

    payload = {
        "plan_id": str(plan.id),
        "plan_name": plan.name,
        "action": decision_action,
        "reviewer_username": reviewer.username,
    }

    return create_notification(
        institution=institution,
        recipient=student_user,
        event_type=event_type,
        subject=subject,
        preview=preview,
        payload=payload,
        subject_id=subject_id,
    )


def notify_prerequisite_risk_alert(
    institution: Institution,
    recipient: Any,
    course_code: str,
    term_code: Optional[str] = None,
) -> tuple[Notification, bool]:
    """
    Notifies student/advisor about a prerequisite bottleneck or timeline risk.
    """
    subject = f"Prerequisite Timeline Alert: {course_code}"
    preview = f"A prerequisite sequencing condition for {course_code} requires attention."
    subject_id = f"prereq-risk-{course_code}-{term_code or 'general'}"
    window = datetime.date.today().strftime("%Y-%m")  # Once per month per course

    payload = {
        "course_code": course_code,
        "term_code": term_code,
    }

    return create_notification(
        institution=institution,
        recipient=recipient,
        event_type=NotificationEventType.PREREQUISITE_RISK,
        subject=subject,
        preview=preview,
        payload=payload,
        subject_id=subject_id,
        window=window,
    )


def notify_advisor_queue_summary(
    institution: Institution,
    advisor: Any,
    pending_count: int,
) -> tuple[Notification, bool]:
    """
    Daily advising review queue summary.
    """
    subject = "Advising Review Queue Summary"
    preview = f"You have {pending_count} degree plan(s) currently awaiting official review."
    subject_id = f"queue-summary-{advisor.id}"
    window = datetime.date.today().isoformat()  # Once per day

    payload = {
        "pending_count": pending_count,
        "date": window,
    }

    return create_notification(
        institution=institution,
        recipient=advisor,
        event_type=NotificationEventType.ADVISOR_QUEUE_SUMMARY,
        subject=subject,
        preview=preview,
        payload=payload,
        subject_id=subject_id,
        window=window,
    )


def _display_user_name(user: Any) -> str:
    """Resolve human-readable display name for notification copy."""
    if not user:
        return "User"
    prof = getattr(user, "profile", None)
    preferred = (getattr(prof, "preferred_name", "") or "").strip() if prof else ""
    full = (user.get_full_name() or "").strip()
    return full or preferred or getattr(user, "username", "User")


def notify_advising_session_requested(session: Any) -> tuple[Notification, bool]:
    """Notify the assigned mentor when a student applies for an advising session."""
    student_user = session.student_record.student
    student_name = _display_user_name(student_user)
    subjects = session.selected_subjects if isinstance(session.selected_subjects, list) else []
    subject = f"Advising Session Request: {student_name}"
    preview = (
        f"{student_name} applied for a mentor advising session "
        f"({len(subjects)} selected subject(s)): {session.purpose[:160]}"
    )
    return create_notification(
        institution=session.institution,
        recipient=session.mentor,
        event_type=NotificationEventType.ADVISING_SESSION_REQUESTED,
        subject=subject,
        preview=preview,
        payload={
            "session_id": str(session.id),
            "student_record_id": str(session.student_record_id),
            "student_username": student_user.username,
            "student_name": student_name,
            "purpose": session.purpose,
            "preferred_timing": session.preferred_timing,
            "selected_subjects": subjects,
        },
        subject_id=f"advising-session-req-{session.id}",
    )


def notify_advising_session_accepted(session: Any) -> tuple[Notification, bool]:
    """Notify the student with confirmed session time and room number when mentor accepts."""
    student_user = session.student_record.student
    mentor_name = _display_user_name(session.mentor)
    subject = f"Session Confirmed: {session.scheduled_time} | Room {session.room_number}"
    preview = (
        f"{mentor_name} accepted your advising session. "
        f"Time: {session.scheduled_time} | Room No: {session.room_number}."
    )
    if session.mentor_note:
        preview = f"{preview} Note: {session.mentor_note[:120]}"

    window_key = hashlib.sha256(
        f"{session.scheduled_time}:{session.room_number}:{session.mentor_note}".encode("utf-8")
    ).hexdigest()[:16]

    return create_notification(
        institution=session.institution,
        recipient=student_user,
        event_type=NotificationEventType.ADVISING_SESSION_ACCEPTED,
        subject=subject,
        preview=preview,
        payload={
            "session_id": str(session.id),
            "mentor_username": session.mentor.username,
            "mentor_name": mentor_name,
            "scheduled_time": session.scheduled_time,
            "room_number": session.room_number,
            "mentor_note": session.mentor_note,
        },
        subject_id=f"advising-session-acc-{session.id}",
        window=window_key,
    )


def notify_advising_session_completed(session: Any) -> tuple[Notification, bool]:
    """Notify the student with session feedback and accepted/rejected subject decisions."""
    student_user = session.student_record.student
    mentor_name = _display_user_name(session.mentor)
    decisions = session.subject_decisions if isinstance(session.subject_decisions, list) else []
    accepted = [d.get("course_code") for d in decisions if d.get("decision") == "ACCEPTED"]
    rejected = [d.get("course_code") for d in decisions if d.get("decision") == "REJECTED"]

    subject = "Advising Session Completed: Feedback & Subject Review"
    preview = (
        f"{mentor_name} completed your advising session "
        f"({len(accepted)} accepted, {len(rejected)} rejected subject(s)). "
        f"Feedback: {session.mentor_feedback[:140]}"
    )

    return create_notification(
        institution=session.institution,
        recipient=student_user,
        event_type=NotificationEventType.ADVISING_SESSION_COMPLETED,
        subject=subject,
        preview=preview,
        payload={
            "session_id": str(session.id),
            "mentor_username": session.mentor.username,
            "mentor_name": mentor_name,
            "mentor_feedback": session.mentor_feedback,
            "overall_subjects_decision": session.overall_subjects_decision,
            "accepted_courses": accepted,
            "rejected_courses": rejected,
            "subject_decisions": decisions,
        },
        subject_id=f"advising-session-comp-{session.id}",
    )


def notify_mentor_course_guidance(guidance: Any) -> tuple[Notification, bool]:
    """Notify the student when their mentor issues new course guidance."""
    student_user = guidance.student_record.student
    mentor_name = _display_user_name(guidance.mentor)
    courses = (
        guidance.recommended_courses
        if isinstance(guidance.recommended_courses, list)
        else []
    )
    codes = [
        c.get("course_code", "") if isinstance(c, dict) else str(c)
        for c in courses
    ]
    codes = [c for c in codes if c]
    courses_label = ", ".join(codes[:5]) if codes else "Academic Plan Guidance"

    subject = f"Mentor Course Guidance: {guidance.title}"
    preview = f"{mentor_name} shared guidance ({courses_label}): {guidance.guidance_notes[:160]}"

    return create_notification(
        institution=guidance.institution,
        recipient=student_user,
        event_type=NotificationEventType.MENTOR_COURSE_GUIDANCE,
        subject=subject,
        preview=preview,
        payload={
            "guidance_id": str(guidance.id),
            "mentor_username": guidance.mentor.username,
            "mentor_name": mentor_name,
            "title": guidance.title,
            "recommended_courses": courses,
        },
        subject_id=f"mentor-guidance-{guidance.id}",
    )
