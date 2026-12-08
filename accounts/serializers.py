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
        summary = {}
        try:
            from academic_records.models import StudentRecord
            from accounts.models import AdvisorAssignment

            student_rec = (
                StudentRecord.objects.filter(student=obj.user)
                .select_related("programme", "enrollment_term")
                .first()
            )
            if student_rec:
                advisor_assign = (
                    AdvisorAssignment.objects.filter(student__user=obj.user, is_active=True)
                    .select_related("advisor__user")
                    .first()
                )
                adv_name = (
                    advisor_assign.advisor.user.get_full_name()
                    if advisor_assign and advisor_assign.advisor and advisor_assign.advisor.user
                    else "Not Assigned"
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


def serialize_governance_memberships(memberships_qs) -> list[dict]:
    """
    Serializes institutional memberships enriched with profile contact fields,
    mentor advisee load (max 10), student record academic metrics, and review counts.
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
        ).select_related("advisor__user", "student__user")
    )
    advisees_by_mentor: dict = {}
    mentor_by_student: dict = {}
    for aa in active_assignments:
        advisees_by_mentor.setdefault(aa.advisor_id, []).append(
            {
                "assignment_id": str(aa.id),
                "student_membership_id": str(aa.student_id),
                "student_username": aa.student.user.username,
                "student_name": aa.student.user.get_full_name() or aa.student.user.username,
            }
        )
        mentor_by_student[aa.student_id] = {
            "assignment_id": str(aa.id),
            "mentor_membership_id": str(aa.advisor_id),
            "mentor_username": aa.advisor.user.username,
            "mentor_name": aa.advisor.user.get_full_name() or aa.advisor.user.username,
        }

    records_by_user = {
        rec.student_id: rec
        for rec in StudentRecord.objects.filter(
            institution_id__in=inst_ids, student_id__in=user_ids
        ).select_related("programme")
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
                "reviewed_plans_count": reviews_by_user.get(u.id, 0),
                "created_at": m.created_at.isoformat(),
            }
        )
    return payload
