import uuid

from django.conf import settings
from django.db import models

from common.models import TenantModel


class RiskSeverity(models.TextChoices):
    CRITICAL = "CRITICAL", "Critical Risk"
    WARNING = "WARNING", "Warning / Moderate Risk"
    INFO = "INFO", "Informational"


class RiskCategory(models.TextChoices):
    PREREQUISITE = "PREREQUISITE", "Prerequisite & Eligibility"
    COURSE_OFFERING = "COURSE_OFFERING", "Course Offering & Availability"
    TIMELINE_COMPLETION = "TIMELINE_COMPLETION", "Degree Timeline & Credit Shortfall"
    REGISTRATION = "REGISTRATION", "Registration & Deadlines"
    ACADEMIC_STANDING = "ACADEMIC_STANDING", "Academic Standing & Performance"


class OverallRiskLevel(models.TextChoices):
    LOW = "LOW", "Low Risk"
    MEDIUM = "MEDIUM", "Medium Risk"
    HIGH = "HIGH", "High Risk"
    CRITICAL = "CRITICAL", "Critical Risk"


class AcknowledgmentStatus(models.TextChoices):
    ACKNOWLEDGED = "ACKNOWLEDGED", "Acknowledged"
    ACTION_PLAN_CREATED = "ACTION_PLAN_CREATED", "Action Plan Created"
    RESOLVED = "RESOLVED", "Resolved"
    DISMISSED = "DISMISSED", "Dismissed"


class StudentRiskProfile(TenantModel):
    """
    Persisted cache and historical assessment of academic risk indicators for a student.
    Generated deterministically by evaluating transparent academic rules.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student_record = models.OneToOneField(
        "academic_records.StudentRecord",
        on_delete=models.CASCADE,
        related_name="risk_profile",
    )
    overall_risk_level = models.CharField(
        max_length=20,
        choices=OverallRiskLevel.choices,
        default=OverallRiskLevel.LOW,
        db_index=True,
    )
    active_risk_count = models.PositiveIntegerField(default=0)
    critical_risk_count = models.PositiveIntegerField(default=0)
    warning_risk_count = models.PositiveIntegerField(default=0)
    info_risk_count = models.PositiveIntegerField(default=0)
    indicators = models.JSONField(
        default=list,
        blank=True,
        help_text="Structured list of evaluated RiskIndicator objects.",
    )
    summary = models.TextField(blank=True, default="")
    assessed_at = models.DateTimeField(auto_now=True, db_index=True)
    last_assessed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assessed_risk_profiles",
    )

    class Meta:
        verbose_name = "Student Risk Profile"
        verbose_name_plural = "Student Risk Profiles"
        ordering = ["-critical_risk_count", "-warning_risk_count", "-assessed_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["institution", "student_record"],
                name="unique_student_risk_profile_per_institution",
            )
        ]

    def __str__(self) -> str:
        return f"RiskProfile({self.student_record.student.username}: {self.overall_risk_level})"

    def clean(self) -> None:
        if self.student_record and self.institution_id != self.student_record.institution_id:
            self.institution = self.student_record.institution
        super().clean()

    def save(self, *args, **kwargs) -> None:
        if self.student_record and not self.institution_id:
            self.institution = self.student_record.institution
        elif self.student_record and self.institution_id != self.student_record.institution_id:
            self.institution = self.student_record.institution
        super().save(*args, **kwargs)


class RiskAcknowledgment(TenantModel):
    """
    Advisor acknowledgment, guidance note, or action plan tied to an identified academic risk.
    Provides an auditable record of advising intervention.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    risk_profile = models.ForeignKey(
        StudentRiskProfile,
        on_delete=models.CASCADE,
        related_name="acknowledgments",
    )
    indicator_code = models.CharField(max_length=64, db_index=True)
    advisor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="risk_acknowledgments",
    )
    status = models.CharField(
        max_length=32,
        choices=AcknowledgmentStatus.choices,
        default=AcknowledgmentStatus.ACKNOWLEDGED,
    )
    notes = models.TextField(blank=True, default="")
    action_plan = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Risk Acknowledgment"
        verbose_name_plural = "Risk Acknowledgments"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Acknowledgment({self.indicator_code} by {self.advisor.username}: {self.status})"

    def save(self, *args, **kwargs) -> None:
        if self.risk_profile and not self.institution_id:
            self.institution = self.risk_profile.institution
        super().save(*args, **kwargs)


class CurriculumRectificationStatus(models.TextChoices):
    PENDING = "PENDING", "Pending Review"
    ADDRESSED = "ADDRESSED", "Addressed by Student/Mentor"
    RESOLVED = "RESOLVED", "Resolved & Verified"
    DISMISSED = "DISMISSED", "Dismissed"


class CurriculumRectification(TenantModel):
    """
    HOD / Coordinator suggested curriculum change or rectification attached to a
    student's academic record and optional degree plan / curriculum version.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student_record = models.ForeignKey(
        "academic_records.StudentRecord",
        on_delete=models.CASCADE,
        related_name="curriculum_rectifications",
    )
    plan = models.ForeignKey(
        "planning.Plan",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="curriculum_rectifications",
    )
    curriculum_version = models.ForeignKey(
        "curriculum.CurriculumVersion",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="curriculum_rectifications",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="created_rectifications",
    )
    title = models.CharField(max_length=200)
    suggestion = models.TextField()
    status = models.CharField(
        max_length=24,
        choices=CurriculumRectificationStatus.choices,
        default=CurriculumRectificationStatus.PENDING,
        db_index=True,
    )
    resolution_note = models.TextField(blank=True, default="")
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_rectifications",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Curriculum Rectification"
        verbose_name_plural = "Curriculum Rectifications"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Rectification({self.student_record.student.username}: {self.title} [{self.status}])"

    def save(self, *args, **kwargs) -> None:
        if self.student_record and not self.institution_id:
            self.institution = self.student_record.institution
        super().save(*args, **kwargs)


class MentorCourseGuidance(TenantModel):
    """
    Course and degree progression guidance created by a Mentor/Advisor for an assigned student.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student_record = models.ForeignKey(
        "academic_records.StudentRecord",
        on_delete=models.CASCADE,
        related_name="mentor_course_guidance",
    )
    mentor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="issued_course_guidance",
    )
    plan = models.ForeignKey(
        "planning.Plan",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="mentor_course_guidance",
    )
    target_term = models.ForeignKey(
        "academic_records.AcademicTerm",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="mentor_course_guidance",
    )
    title = models.CharField(max_length=200)
    recommended_courses = models.JSONField(
        default=list,
        blank=True,
        help_text="List of recommended course objects ({course_code, course_title, target_term_code, reason}).",
    )
    guidance_notes = models.TextField()
    is_acknowledged = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Mentor Course Guidance"
        verbose_name_plural = "Mentor Course Guidance"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Guidance({self.student_record.student.username} by {self.mentor.username}: {self.title})"

    def save(self, *args, **kwargs) -> None:
        if self.student_record and not self.institution_id:
            self.institution = self.student_record.institution
        super().save(*args, **kwargs)


class AdvisingSessionStatus(models.TextChoices):
    REQUESTED = "REQUESTED", "Requested by Student"
    ACCEPTED = "ACCEPTED", "Accepted & Scheduled"
    COMPLETED = "COMPLETED", "Completed with Feedback"
    CANCELLED = "CANCELLED", "Cancelled"


class AdvisingSession(TenantModel):
    """
    Student-applied mentor advising session lifecycle:
    REQUESTED (with selected subjects & purpose) ->
    ACCEPTED (mentor sets scheduled_time & room_number; notifies student) ->
    COMPLETED (mentor provides feedback & accepts/rejects student's selected subjects).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student_record = models.ForeignKey(
        "academic_records.StudentRecord",
        on_delete=models.CASCADE,
        related_name="advising_sessions",
    )
    mentor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="mentor_advising_sessions",
    )
    plan = models.ForeignKey(
        "planning.Plan",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="advising_sessions",
    )
    purpose = models.TextField()
    preferred_timing = models.CharField(max_length=120, blank=True, default="")
    selected_subjects = models.JSONField(
        default=list,
        blank=True,
        help_text="Subjects selected by the student for review during the advising session.",
    )
    status = models.CharField(
        max_length=24,
        choices=AdvisingSessionStatus.choices,
        default=AdvisingSessionStatus.REQUESTED,
        db_index=True,
    )
    scheduled_time = models.CharField(max_length=120, blank=True, default="")
    room_number = models.CharField(max_length=80, blank=True, default="")
    mentor_note = models.TextField(blank=True, default="")
    accepted_at = models.DateTimeField(null=True, blank=True)
    mentor_feedback = models.TextField(blank=True, default="")
    subject_decisions = models.JSONField(
        default=list,
        blank=True,
        help_text="Mentor per-subject ACCEPTED/REJECTED decisions after session completion.",
    )
    overall_subjects_decision = models.CharField(max_length=24, blank=True, default="")
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Advising Session"
        verbose_name_plural = "Advising Sessions"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return (
            f"AdvisingSession({self.student_record.student.username} -> "
            f"{self.mentor.username} [{self.status}])"
        )

    def save(self, *args, **kwargs) -> None:
        if self.student_record and not self.institution_id:
            self.institution = self.student_record.institution
        super().save(*args, **kwargs)
