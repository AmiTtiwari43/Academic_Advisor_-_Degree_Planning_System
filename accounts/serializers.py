import re

from django.contrib.auth.models import User
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from accounts.models import (
    AdvisorAssignment,
    InstitutionMembership,
    Role,
    SignUpRequest,
    UserProfile,
)
from accounts.validators import (
    validate_email_address,
    validate_login_identifier,
    validate_person_name,
    validate_phone_number,
    validate_preferred_name,
    validate_registration_number,
    validate_username_identifier,
)


def _run_validator(validator, value, *args):
    try:
        return validator(value, *args)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(exc.messages) from exc


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(required=False, allow_blank=False)
    identifier = serializers.CharField(required=False, allow_blank=False)
    registration_number = serializers.CharField(required=False, allow_blank=False)
    password = serializers.CharField(required=True, write_only=True, allow_blank=False)

    def validate(self, attrs):
        raw_ident = (
            attrs.get("username")
            or attrs.get("identifier")
            or attrs.get("registration_number")
            or ""
        )
        cleaned = _run_validator(validate_login_identifier, raw_ident)
        password = attrs.get("password") or ""
        if not password.strip():
            raise serializers.ValidationError({"password": "Password is required."})
        attrs["username"] = cleaned
        return attrs


class SignUpSerializer(serializers.Serializer):
    username = serializers.CharField(required=True, min_length=3, max_length=150)
    email = serializers.EmailField(required=True)
    password = serializers.CharField(required=True, write_only=True, min_length=12)
    confirm_password = serializers.CharField(required=True, write_only=True)
    first_name = serializers.CharField(required=True, min_length=1, max_length=150)
    last_name = serializers.CharField(required=True, min_length=1, max_length=150)
    institution_id = serializers.UUIDField(required=True)
    role = serializers.ChoiceField(
        choices=[
            (Role.STUDENT, "Student"),
            (Role.ADVISOR, "Faculty Advisor"),
            (Role.MENTOR, "Mentor"),
            (Role.COORDINATOR, "Programme Coordinator"),
            (Role.HOD, "Head of Department"),
            (Role.MODERATOR, "Moderator"),
        ],
        default=Role.STUDENT,
    )
    registration_number = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=64
    )
    phone_number = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=32
    )
    notes = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=500
    )

    def validate_username(self, value: str) -> str:
        return _run_validator(validate_username_identifier, value)

    def validate_email(self, value: str) -> str:
        return _run_validator(validate_email_address, value)

    def validate_first_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "First name")

    def validate_last_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "Last name")

    def validate_registration_number(self, value: str) -> str:
        return _run_validator(validate_registration_number, value)

    def validate_phone_number(self, value: str) -> str:
        return _run_validator(validate_phone_number, value)

    def validate_password(self, value: str) -> str:
        if len(value) < 12:
            raise serializers.ValidationError("Password must be at least 12 characters long.")
        if value.isdigit():
            raise serializers.ValidationError("Password cannot be entirely numeric.")
        if (
            not re.search(r"[A-Z]", value)
            or not re.search(r"[a-z]", value)
            or not re.search(r"\d", value)
        ):
            raise serializers.ValidationError(
                "Password must include uppercase, lowercase, and numeric characters."
            )
        return value

    def validate_notes(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) > 500:
            raise serializers.ValidationError("Justification notes cannot exceed 500 characters.")
        return cleaned

    def validate(self, attrs):
        if attrs.get("password") != attrs.get("confirm_password"):
            raise serializers.ValidationError(
                {"confirm_password": "Passwords do not match."}
            )
        return attrs


class TokenRefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField(required=True)


class SignUpReviewSerializer(serializers.Serializer):
    review_notes = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=500
    )
    assign_role = serializers.ChoiceField(
        choices=[
            (Role.MENTOR, "Mentor"),
            (Role.ADVISOR, "Faculty Advisor"),
            (Role.HOD, "Head of Department"),
            (Role.MODERATOR, "Moderator"),
            (Role.COORDINATOR, "Coordinator"),
        ],
        required=False,
        allow_null=True,
    )


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(required=True)


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(required=True)
    token = serializers.CharField(required=True)
    new_password = serializers.CharField(required=True, write_only=True, min_length=8)


class InstitutionMembershipSummarySerializer(serializers.ModelSerializer):
    institution_id = serializers.UUIDField(source="institution.id", read_only=True)
    institution_name = serializers.CharField(source="institution.name", read_only=True)
    institution_code = serializers.CharField(source="institution.code", read_only=True)

    class Meta:
        model = InstitutionMembership
        fields = [
            "id",
            "institution_id",
            "institution_name",
            "institution_code",
            "role",
            "is_active",
        ]
        read_only_fields = fields


class UserProfileSerializer(serializers.ModelSerializer):
    phone_number = serializers.CharField(max_length=32, required=False, allow_blank=True)
    preferred_name = serializers.CharField(max_length=128, required=False, allow_blank=True)
    registration_number = serializers.CharField(max_length=64, required=False, allow_blank=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    username = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    institution_name = serializers.SerializerMethodField()
    academic_summary = serializers.SerializerMethodField()

    class Meta:
        model = UserProfile
        fields = [
            "registration_number",
            "phone_number",
            "preferred_name",
            "first_name",
            "last_name",
            "email",
            "username",
            "role",
            "institution_name",
            "academic_summary",
        ]

    def get_username(self, obj: UserProfile) -> str:
        return obj.user.username

    def get_role(self, obj: UserProfile) -> str:
        mem = obj.user.institution_memberships.filter(is_active=True).first()
        if not mem:
            return "Moderator" if obj.user.is_superuser else "Student"
        role = mem.role
        if role in [Role.ADMIN, Role.COORDINATOR, Role.HOD, Role.MODERATOR] or obj.user.is_superuser:
            return "Moderator"
        elif role in [Role.ADVISOR, Role.MENTOR, "FACULTY"]:
            return "Mentor"
        elif role == Role.STUDENT:
            return "Student"
        return role

    def get_institution_name(self, obj: UserProfile) -> str:
        mem = obj.user.institution_memberships.filter(is_active=True).select_related("institution").first()
        return mem.institution.name if mem and mem.institution else "Aurelia University of Science & Technology"

    def get_academic_summary(self, obj: UserProfile) -> dict:
        summary: dict = {}
        try:
            from academic_records.models import StudentRecord
            from accounts.models import AdvisorAssignment
            from planning.models import PlanReviewDecision

            student_rec = (
                StudentRecord.objects.filter(student=obj.user)
                .select_related("programme", "enrollment_term")
                .first()
            )
            if student_rec:
                advisor_assign = (
                    AdvisorAssignment.objects.filter(
                        institution=student_rec.institution,
                        student__user=obj.user,
                        is_active=True,
                    )
                    .select_related("advisor__user")
                    .first()
                )
                adv_name = (
                    advisor_assign.advisor.user.get_full_name()
                    or advisor_assign.advisor.user.username
                    if advisor_assign and advisor_assign.advisor and advisor_assign.advisor.user
                    else "Not Assigned"
                )
                adv_email = (
                    advisor_assign.advisor.user.email
                    if advisor_assign and advisor_assign.advisor and advisor_assign.advisor.user
                    else ""
                )
                summary = {
                    "programme": student_rec.programme.name,
                    "programme_code": student_rec.programme.code,
                    "cgpa": f"{float(student_rec.cached_cgpa):.2f} / 10.00",
                    "credits_earned": float(student_rec.cached_total_credits),
                    "status": student_rec.status,
                    "enrollment_term": (
                        student_rec.enrollment_term.name if student_rec.enrollment_term else "Fall 2024"
                    ),
                    "advisor": adv_name,
                    "advisor_email": adv_email,
                }
            else:
                mentor_mem = obj.user.institution_memberships.filter(
                    role__in=[Role.ADVISOR, Role.MENTOR],
                    is_active=True,
                ).first()
                if mentor_mem:
                    mentees = list(
                        AdvisorAssignment.objects.filter(
                            institution=mentor_mem.institution,
                            advisor=mentor_mem,
                            is_active=True,
                        ).select_related("student__user", "student__user__profile")
                    )
                    reviews_count = PlanReviewDecision.objects.filter(
                        institution=mentor_mem.institution,
                        reviewer=obj.user,
                    ).count()
                    summary = {
                        "mentor_role": mentor_mem.role,
                        "assigned_students_count": len(mentees),
                        "mentor_capacity_max": 10,
                        "reviewed_plans_count": reviews_count,
                        "assigned_students": [
                            {
                                "username": aa.student.user.username,
                                "name": aa.student.user.get_full_name() or aa.student.user.username,
                            }
                            for aa in mentees
                        ],
                    }
        except Exception:
            pass
        return summary

    def validate_phone_number(self, value: str) -> str:
        return _run_validator(validate_phone_number, value)

    def validate_preferred_name(self, value: str) -> str:
        return _run_validator(validate_preferred_name, value)

    def validate_first_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "First name")

    def validate_last_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "Last name")

    def validate_email(self, value: str) -> str:
        clean_email = _run_validator(validate_email_address, value)
        qs = User.objects.filter(email__iexact=clean_email)
        if self.instance and self.instance.user_id:
            qs = qs.exclude(pk=self.instance.user_id)
        if qs.exists():
            raise serializers.ValidationError("An account with this institutional email already exists.")
        return clean_email

    def to_representation(self, instance: UserProfile) -> dict:
        ret = super().to_representation(instance)
        ret["first_name"] = instance.user.first_name
        ret["last_name"] = instance.user.last_name
        ret["email"] = instance.user.email
        return ret


class UserMeSerializer(serializers.ModelSerializer):
    preferred_name = serializers.SerializerMethodField()
    phone_number = serializers.SerializerMethodField()
    registration_number = serializers.SerializerMethodField()
    memberships = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "preferred_name",
            "phone_number",
            "registration_number",
            "memberships",
            "is_staff",
            "is_superuser",
        ]
        read_only_fields = fields

    def get_preferred_name(self, obj: User) -> str:
        profile = getattr(obj, "profile", None)
        return profile.preferred_name if profile else ""

    def get_phone_number(self, obj: User) -> str:
        profile = getattr(obj, "profile", None)
        return profile.phone_number if profile else ""

    def get_registration_number(self, obj: User) -> str:
        profile = getattr(obj, "profile", None)
        if profile:
            return profile.get_or_generate_registration_number()
        return f"REG-2026-{obj.id:04d}"

    def get_memberships(self, obj: User) -> list[dict]:
        memberships = InstitutionMembership.objects.filter(user=obj, is_active=True).select_related(
            "institution"
        )
        return list(InstitutionMembershipSummarySerializer(memberships, many=True).data)


class AdvisorAssignmentSerializer(serializers.ModelSerializer):
    advisor_name = serializers.CharField(source="advisor.user.get_full_name", read_only=True)
    student_name = serializers.CharField(source="student.user.get_full_name", read_only=True)
    advisor_registration_number = serializers.SerializerMethodField()
    student_registration_number = serializers.SerializerMethodField()

    class Meta:
        model = AdvisorAssignment
        fields = [
            "id",
            "institution",
            "advisor",
            "student",
            "advisor_name",
            "student_name",
            "advisor_registration_number",
            "student_registration_number",
            "is_active",
            "assigned_at",
            "end_date",
        ]
        read_only_fields = ["id", "assigned_at"]

    def get_advisor_registration_number(self, obj: AdvisorAssignment) -> str:
        profile = getattr(obj.advisor.user, "profile", None)
        return profile.get_or_generate_registration_number() if profile else f"FAC-2026-{obj.advisor.user_id:04d}"

    def get_student_registration_number(self, obj: AdvisorAssignment) -> str:
        profile = getattr(obj.student.user, "profile", None)
        return profile.get_or_generate_registration_number() if profile else f"STU-2026-{obj.student.user_id:04d}"


class SignUpRequestSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    first_name = serializers.CharField(source="user.first_name", read_only=True)
    last_name = serializers.CharField(source="user.last_name", read_only=True)
    institution_name = serializers.CharField(source="institution.name", read_only=True)
    institution_code = serializers.CharField(source="institution.code", read_only=True)
    reviewed_by_username = serializers.CharField(
        source="reviewed_by.username", read_only=True, default=None
    )

    class Meta:
        model = SignUpRequest
        fields = [
            "id",
            "institution",
            "institution_name",
            "institution_code",
            "user",
            "username",
            "email",
            "first_name",
            "last_name",
            "requested_role",
            "status",
            "registration_number",
            "notes",
            "reviewed_by",
            "reviewed_by_username",
            "reviewed_at",
            "review_notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class GovernanceUserCreateSerializer(serializers.Serializer):
    username = serializers.CharField(required=True, min_length=3, max_length=150)
    email = serializers.EmailField(required=True)
    password = serializers.CharField(required=True, write_only=True, min_length=12)
    first_name = serializers.CharField(required=True, min_length=1, max_length=150)
    last_name = serializers.CharField(required=True, min_length=1, max_length=150)
    preferred_name = serializers.CharField(required=False, allow_blank=True, default="", max_length=128)
    phone_number = serializers.CharField(required=False, allow_blank=True, default="", max_length=32)
    registration_number = serializers.CharField(required=False, allow_blank=True, default="", max_length=64)
    role = serializers.ChoiceField(
        choices=[
            (Role.COORDINATOR, "Coordinator"),
            (Role.HOD, "Head of Department"),
            (Role.MENTOR, "Mentor"),
            (Role.ADVISOR, "Faculty Advisor"),
            (Role.MODERATOR, "Moderator"),
            (Role.STUDENT, "Student"),
        ],
        required=True,
    )
    is_active = serializers.BooleanField(required=False, default=True)

    def validate_username(self, value: str) -> str:
        return _run_validator(validate_username_identifier, value)

    def validate_email(self, value: str) -> str:
        return _run_validator(validate_email_address, value)

    def validate_first_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "First name")

    def validate_last_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "Last name")

    def validate_preferred_name(self, value: str) -> str:
        return _run_validator(validate_preferred_name, value)

    def validate_phone_number(self, value: str) -> str:
        return _run_validator(validate_phone_number, value)

    def validate_registration_number(self, value: str) -> str:
        return _run_validator(validate_registration_number, value)

    def validate_password(self, value: str) -> str:
        if len(value) < 12:
            raise serializers.ValidationError("Password must be at least 12 characters long.")
        if value.isdigit():
            raise serializers.ValidationError("Password cannot be entirely numeric.")
        if (
            not re.search(r"[A-Z]", value)
            or not re.search(r"[a-z]", value)
            or not re.search(r"\d", value)
        ):
            raise serializers.ValidationError(
                "Password must include uppercase, lowercase, and numeric characters."
            )
        return value


class GovernanceUserUpdateSerializer(serializers.Serializer):
    first_name = serializers.CharField(required=False, max_length=150)
    last_name = serializers.CharField(required=False, max_length=150)
    preferred_name = serializers.CharField(required=False, allow_blank=True, max_length=128)
    email = serializers.EmailField(required=False)
    phone_number = serializers.CharField(required=False, allow_blank=True, max_length=32)
    registration_number = serializers.CharField(required=False, allow_blank=True, max_length=64)
    role = serializers.ChoiceField(
        choices=[
            (Role.COORDINATOR, "Coordinator"),
            (Role.HOD, "Head of Department"),
            (Role.MENTOR, "Mentor"),
            (Role.ADVISOR, "Faculty Advisor"),
            (Role.MODERATOR, "Moderator"),
            (Role.STUDENT, "Student"),
        ],
        required=False,
    )
    is_active = serializers.BooleanField(required=False)

    def validate_first_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "First name")

    def validate_last_name(self, value: str) -> str:
        return _run_validator(validate_person_name, value, "Last name")

    def validate_preferred_name(self, value: str) -> str:
        return _run_validator(validate_preferred_name, value)

    def validate_email(self, value: str) -> str:
        return _run_validator(validate_email_address, value)

    def validate_phone_number(self, value: str) -> str:
        return _run_validator(validate_phone_number, value)

    def validate_registration_number(self, value: str) -> str:
        return _run_validator(validate_registration_number, value)


_BACKLOG_HARD_GRADES = {"F", "W", "NC", "U", "FAIL", "WF"}
_BACKLOG_LOW_GRADES = {"D", "D+"}
_CLEARED_PASS_GRADES = {
    "A+",
    "A",
    "A-",
    "B+",
    "B",
    "B-",
    "C+",
    "C",
    "C-",
    "P",
    "S",
    "CR",
}


def _analyze_student_backlogs(entries) -> tuple[list[dict], list[dict]]:
    """
    Identifies active and cleared course backlogs/deficits from a student's transcript.
    """
    from academic_records.models import TranscriptEntryStatus

    attempts_by_course: dict = {}
    for entry in entries:
        attempts_by_course.setdefault(entry.course_id, []).append(entry)

    active_backlogs: list[dict] = []
    cleared_backlogs: list[dict] = []

    for course_entries in attempts_by_course.values():
        in_progress_entry = next(
            (e for e in reversed(course_entries) if e.status == TranscriptEntryStatus.IN_PROGRESS),
            None,
        )
        deficient_entries = []
        for e in course_entries:
            grade_up = (e.grade or "").strip().upper()
            is_hard = (
                e.status in (TranscriptEntryStatus.FAILED, TranscriptEntryStatus.WITHDRAWN)
                or grade_up in _BACKLOG_HARD_GRADES
            )
            is_low = e.status == TranscriptEntryStatus.COMPLETED and grade_up in _BACKLOG_LOW_GRADES
            if is_hard or is_low:
                deficient_entries.append((e, is_hard, grade_up))

        if not deficient_entries:
            continue

        latest_def, is_hard, grade_up = deficient_entries[-1]
        latest_idx = course_entries.index(latest_def)
        cleared_entry = next(
            (
                e
                for e in course_entries[latest_idx + 1 :]
                if e.status == TranscriptEntryStatus.COMPLETED
                and (e.grade or "").strip().upper() in _CLEARED_PASS_GRADES
            ),
            None,
        )

        if latest_def.status == TranscriptEntryStatus.WITHDRAWN or grade_up == "W":
            reason = "Withdrawn (W) — course pending completion"
        elif latest_def.status == TranscriptEntryStatus.FAILED or grade_up in _BACKLOG_HARD_GRADES:
            reason = f"Failed attempt ({latest_def.grade or 'F'}) — active backlog"
        else:
            reason = f"Low grade ({latest_def.grade}) — below C prerequisite standard"

        if cleared_entry:
            retake_status = (
                f"Cleared in {cleared_entry.term.code} ({cleared_entry.grade})"
                if cleared_entry.term
                else f"Cleared ({cleared_entry.grade})"
            )
        elif in_progress_entry:
            retake_status = (
                f"Retaking in {in_progress_entry.term.code}"
                if in_progress_entry.term
                else "Retaking (In Progress)"
            )
        else:
            retake_status = "Pending Retake / Clearance"

        item = {
            "id": str(latest_def.id),
            "course_id": str(latest_def.course_id),
            "course_code": latest_def.course.code,
            "course_title": latest_def.course.title,
            "term_code": latest_def.term.code if latest_def.term else "",
            "grade": latest_def.grade or latest_def.status,
            "credits": float(latest_def.credits_attempted),
            "status": latest_def.status,
            "attempt_number": latest_def.attempt_number,
            "reason": reason,
            "retaking_term": (
                in_progress_entry.term.code
                if in_progress_entry and in_progress_entry.term
                else None
            ),
            "retake_status": retake_status,
            "is_cleared": bool(cleared_entry),
        }
        if cleared_entry:
            cleared_backlogs.append(item)
        else:
            active_backlogs.append(item)

    return active_backlogs, cleared_backlogs


def serialize_governance_memberships(memberships_qs) -> list[dict]:
    """
    Serializes institutional memberships enriched with profile contact fields,
    mentor advisee load (max 10), student record academic metrics, backlog counts,
    and review counts.
    """
    from academic_records.models import StudentRecord
    from planning.models import PlanReviewDecision

    memberships = list(
        memberships_qs.select_related("user", "user__profile", "institution").order_by(
            "role", "user__first_name", "user__username"
        )
    )
    if not memberships:
        return []

    inst_ids = {m.institution_id for m in memberships}
    user_ids = [m.user_id for m in memberships]

    active_assignments = list(
        AdvisorAssignment.objects.filter(
            institution_id__in=inst_ids, is_active=True
        ).select_related("advisor__user", "student__user", "student__user__profile")
    )

    all_student_user_ids = set(user_ids) | {
        aa.student.user_id for aa in active_assignments
    }

    records_by_user = {
        rec.student_id: rec
        for rec in StudentRecord.objects.filter(
            institution_id__in=inst_ids, student_id__in=all_student_user_ids
        )
        .select_related("programme", "risk_profile")
        .prefetch_related("transcript_entries__course", "transcript_entries__term")
    }

    backlogs_count_by_user: dict[int, int] = {}
    risk_by_user: dict[int, str | None] = {}
    for uid, rec in records_by_user.items():
        active_bl, _ = _analyze_student_backlogs(list(rec.transcript_entries.all()))
        backlogs_count_by_user[uid] = len(active_bl)
        rp = getattr(rec, "risk_profile", None)
        risk_by_user[uid] = rp.overall_risk_level if rp else None

    advisees_by_mentor: dict = {}
    mentor_by_student: dict = {}
    for aa in active_assignments:
        stu_user = aa.student.user
        stu_prof = getattr(stu_user, "profile", None)
        stu_rec = records_by_user.get(stu_user.id)
        stu_reg = (
            stu_prof.get_or_generate_registration_number()
            if stu_prof
            else f"REG-2026-{stu_user.id:04d}"
        )
        advisees_by_mentor.setdefault(aa.advisor_id, []).append(
            {
                "assignment_id": str(aa.id),
                "student_membership_id": str(aa.student_id),
                "student_user_id": str(stu_user.id),
                "student_username": stu_user.username,
                "student_name": stu_user.get_full_name() or stu_user.username,
                "registration_number": stu_reg,
                "email": stu_user.email,
                "phone_number": stu_prof.phone_number if stu_prof else "",
                "programme_code": (
                    stu_rec.programme.code if stu_rec and stu_rec.programme else None
                ),
                "programme_name": (
                    stu_rec.programme.name if stu_rec and stu_rec.programme else None
                ),
                "cgpa": float(stu_rec.cached_cgpa) if stu_rec else None,
                "earned_credits": (
                    float(stu_rec.cached_total_credits) if stu_rec else None
                ),
                "backlogs_count": backlogs_count_by_user.get(stu_user.id, 0),
                "overall_risk_level": risk_by_user.get(stu_user.id),
            }
        )
        mentor_by_student[aa.student_id] = {
            "assignment_id": str(aa.id),
            "mentor_membership_id": str(aa.advisor_id),
            "mentor_username": aa.advisor.user.username,
            "mentor_name": aa.advisor.user.get_full_name() or aa.advisor.user.username,
        }

    reviews_by_user: dict[int, int] = {}
    for rev_uid in PlanReviewDecision.objects.filter(
        institution_id__in=inst_ids, reviewer_id__in=user_ids
    ).values_list("reviewer_id", flat=True):
        reviews_by_user[rev_uid] = reviews_by_user.get(rev_uid, 0) + 1

    payload = []
    for m in memberships:
        u = m.user
        prof = getattr(u, "profile", None)
        reg_no = (
            prof.get_or_generate_registration_number()
            if prof
            else f"REG-2026-{u.id:04d}"
        )
        rec = records_by_user.get(u.id)
        advisee_list = advisees_by_mentor.get(m.id, [])
        mentor_info = mentor_by_student.get(m.id)
        payload.append(
            {
                "membership_id": str(m.id),
                "user_id": str(u.id),
                "username": u.username,
                "email": u.email,
                "first_name": u.first_name,
                "last_name": u.last_name,
                "preferred_name": prof.preferred_name if prof else "",
                "phone_number": prof.phone_number if prof else "",
                "registration_number": reg_no,
                "role": m.role,
                "is_active": m.is_active and u.is_active,
                "is_staff": u.is_staff,
                "is_superuser": u.is_superuser,
                "institution_id": str(m.institution_id),
                "institution_name": m.institution.name,
                "institution_code": m.institution.code,
                "assigned_students_count": len(advisee_list),
                "mentor_capacity_max": 10,
                "assigned_students": advisee_list,
                "assigned_mentor": mentor_info,
                "student_record_id": str(rec.id) if rec else None,
                "programme_name": rec.programme.name if rec and rec.programme else None,
                "programme_code": rec.programme.code if rec and rec.programme else None,
                "cgpa": float(rec.cached_cgpa) if rec else None,
                "earned_credits": float(rec.cached_total_credits) if rec else None,
                "backlogs_count": backlogs_count_by_user.get(u.id, 0) if rec else 0,
                "overall_risk_level": risk_by_user.get(u.id) if rec else None,
                "reviewed_plans_count": reviews_by_user.get(u.id, 0),
                "created_at": m.created_at.isoformat(),
            }
        )
    return payload


def serialize_governance_user_detail(membership: InstitutionMembership) -> dict:
    """
    Returns full inspectable details for an Admin/Coordinator governance user:
    - Students: academic result summary (CGPA, credits, degree audit standing, risk),
      transcript/planned/transfer/exempt courses, and active/cleared backlogs.
    - Faculty/HOD/Mentor: assigned students with metrics, recent plan review decisions,
      and HOD curriculum rectification suggestions.
    """
    from academic_records.models import (
        Exemption,
        StudentRecord,
        TranscriptEntry,
        TranscriptEntryStatus,
        TransferCredit,
    )
    from advising.models import CurriculumRectification
    from degree_audit.services.audit_service import run_degree_audit
    from planning.models import Plan, PlanReviewDecision

    base = serialize_governance_memberships(
        InstitutionMembership.objects.filter(id=membership.id)
    )[0]

    student_detail = None
    rec = (
        StudentRecord.objects.filter(
            institution=membership.institution, student=membership.user
        )
        .select_related(
            "programme",
            "pinned_curriculum",
            "enrollment_term",
            "expected_graduation_term",
            "risk_profile",
        )
        .first()
    )

    if rec is not None or membership.role == Role.STUDENT:
        if rec is not None:
            entries = list(
                TranscriptEntry.objects.filter(student_record=rec)
                .select_related("course", "term")
                .order_by("term__year", "term__start_date", "course__code", "attempt_number")
            )
            transfers = list(TransferCredit.objects.filter(student_record=rec))
            exemptions = list(
                Exemption.objects.filter(student_record=rec).select_related("course")
            )
            active_plan = (
                Plan.objects.filter(student_record=rec)
                .prefetch_related("items__course", "items__planned_term")
                .order_by("-is_primary", "-updated_at")
                .first()
            )
            planned_items = (
                list(
                    active_plan.items.select_related("course", "planned_term").order_by(
                        "term_index", "position", "course__code"
                    )
                )
                if active_plan
                else []
            )

            active_backlogs, cleared_backlogs = _analyze_student_backlogs(entries)

            audit = None
            if rec.pinned_curriculum_id:
                try:
                    audit = run_degree_audit(rec)
                except Exception:
                    audit = None

            required_credits = float(
                audit.total_credits_required
                if audit
                else (
                    rec.pinned_curriculum.total_credits_required
                    if rec.pinned_curriculum
                    else 120.0
                )
            )
            earned_credits = float(
                audit.total_credits_earned if audit else rec.cached_total_credits
            )
            in_progress_credits = float(
                audit.total_credits_in_progress
                if audit
                else sum(
                    float(e.credits_attempted)
                    for e in entries
                    if e.status == TranscriptEntryStatus.IN_PROGRESS
                )
            )
            remaining_credits = float(
                audit.remaining_credits_required
                if audit
                else max(0.0, required_credits - earned_credits)
            )
            cgpa = float(audit.overall_cgpa if audit else rec.cached_cgpa)
            min_cgpa = float(
                audit.min_cgpa_required
                if audit
                else (
                    rec.pinned_curriculum.min_cgpa_required
                    if rec.pinned_curriculum
                    else 5.0
                )
            )
            completion_pct = (
                round(min(100.0, (earned_credits / required_credits) * 100.0), 1)
                if required_credits > 0
                else 0.0
            )
            risk_profile = getattr(rec, "risk_profile", None)

            student_detail = {
                "result": {
                    "student_record_id": str(rec.id),
                    "status": rec.status,
                    "programme_name": rec.programme.name if rec.programme else None,
                    "programme_code": rec.programme.code if rec.programme else None,
                    "curriculum_version": (
                        f"v{rec.pinned_curriculum.version_number} ({rec.pinned_curriculum.academic_year})"
                        if rec.pinned_curriculum
                        else None
                    ),
                    "enrollment_term": (
                        rec.enrollment_term.code if rec.enrollment_term else None
                    ),
                    "expected_graduation_term": (
                        rec.expected_graduation_term.code
                        if rec.expected_graduation_term
                        else None
                    ),
                    "cgpa": cgpa,
                    "min_cgpa_required": min_cgpa,
                    "earned_credits": earned_credits,
                    "in_progress_credits": in_progress_credits,
                    "required_credits": required_credits,
                    "remaining_credits": remaining_credits,
                    "completion_percentage": completion_pct,
                    "is_degree_satisfied": (
                        bool(audit.is_degree_satisfied) if audit else False
                    ),
                    "overall_risk_level": (
                        risk_profile.overall_risk_level if risk_profile else None
                    ),
                    "risk_summary": risk_profile.summary if risk_profile else "",
                    "completed_courses_count": sum(
                        1 for e in entries if e.status == TranscriptEntryStatus.COMPLETED
                    ),
                    "in_progress_courses_count": sum(
                        1
                        for e in entries
                        if e.status == TranscriptEntryStatus.IN_PROGRESS
                    ),
                    "planned_courses_count": len(planned_items),
                    "backlogs_count": len(active_backlogs),
                },
                "courses": {
                    "transcript": [
                        {
                            "id": str(e.id),
                            "course_code": e.course.code,
                            "course_title": e.course.title,
                            "term_code": e.term.code if e.term else "",
                            "term_name": e.term.name if e.term else "",
                            "credits_attempted": float(e.credits_attempted),
                            "credits_earned": float(e.credits_earned),
                            "grade": e.grade or "—",
                            "status": e.status,
                            "verification_status": e.verification_status,
                            "attempt_number": e.attempt_number,
                        }
                        for e in entries
                    ],
                    "planned": [
                        {
                            "id": str(item.id),
                            "course_code": item.course.code,
                            "course_title": item.course.title,
                            "credits": float(item.course.credits),
                            "term_code": (
                                item.planned_term.code if item.planned_term else ""
                            ),
                            "term_index": item.term_index,
                        }
                        for item in planned_items
                    ],
                    "transfer_credits": [
                        {
                            "id": str(tc.id),
                            "course_code": tc.course_code,
                            "course_title": tc.course_title,
                            "source_institution": tc.source_institution,
                            "credits": float(tc.credits),
                            "grade": tc.grade or "CR",
                            "is_verified": tc.is_verified,
                        }
                        for tc in transfers
                    ],
                    "exemptions": [
                        {
                            "id": str(ex.id),
                            "course_code": ex.course.code,
                            "course_title": ex.course.title,
                            "reason": ex.reason,
                        }
                        for ex in exemptions
                    ],
                    "active_plan_name": active_plan.name if active_plan else None,
                    "active_plan_status": active_plan.status if active_plan else None,
                },
                "backlogs": active_backlogs,
                "cleared_backlogs": cleared_backlogs,
            }

    faculty_detail = None
    if membership.role in (
        Role.HOD,
        Role.MENTOR,
        Role.ADVISOR,
        Role.MODERATOR,
        Role.COORDINATOR,
    ):
        recent_reviews = list(
            PlanReviewDecision.objects.filter(
                institution=membership.institution, reviewer=membership.user
            )
            .select_related("plan__student_record__student", "plan_version")
            .order_by("-created_at")[:10]
        )
        rectifications = list(
            CurriculumRectification.objects.filter(
                institution=membership.institution, created_by=membership.user
            )
            .select_related("student_record__student")
            .order_by("-created_at")[:10]
        )
        faculty_detail = {
            "assigned_students_count": base["assigned_students_count"],
            "mentor_capacity_max": base["mentor_capacity_max"],
            "assigned_students": base["assigned_students"],
            "reviewed_plans_count": base["reviewed_plans_count"],
            "recent_reviews": [
                {
                    "id": str(rv.id),
                    "plan_name": rv.plan.name,
                    "version_number": rv.plan_version.version_number,
                    "student_username": rv.plan.student_record.student.username,
                    "student_name": (
                        rv.plan.student_record.student.get_full_name()
                        or rv.plan.student_record.student.username
                    ),
                    "action": rv.action,
                    "to_status": rv.to_status,
                    "comments": rv.comments,
                    "created_at": rv.created_at.isoformat(),
                }
                for rv in recent_reviews
            ],
            "rectifications": [
                {
                    "id": str(rt.id),
                    "title": rt.title,
                    "suggestion": rt.suggestion,
                    "status": rt.status,
                    "student_username": rt.student_record.student.username,
                    "student_name": (
                        rt.student_record.student.get_full_name()
                        or rt.student_record.student.username
                    ),
                    "created_at": rt.created_at.isoformat(),
                }
                for rt in rectifications
            ],
        }

    base["student_detail"] = student_detail
    base["faculty_detail"] = faculty_detail
    return base
