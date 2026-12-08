from rest_framework import serializers

from advising.models import (
    AdvisingSession,
    CurriculumRectification,
    MentorCourseGuidance,
    OverallRiskLevel,
    RiskAcknowledgment,
    RiskCategory,
    RiskSeverity,
    StudentRiskProfile,
)


class SourceRecordReferenceSerializer(serializers.Serializer):
    entity_type = serializers.CharField()
    record_id = serializers.CharField()
    display_name = serializers.CharField()


class RiskIndicatorSerializer(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    severity = serializers.ChoiceField(choices=RiskSeverity.choices)
    category = serializers.ChoiceField(choices=RiskCategory.choices)
    message = serializers.CharField()
    contributing_factors = serializers.DictField()
    source_records = SourceRecordReferenceSerializer(many=True)
    actionable_recommendation = serializers.CharField()


class RiskEvaluationResultSerializer(serializers.Serializer):
    student_id = serializers.CharField()
    student_username = serializers.CharField()
    institution_id = serializers.CharField()
    overall_risk_level = serializers.ChoiceField(choices=OverallRiskLevel.choices)
    active_risk_count = serializers.IntegerField()
    critical_risk_count = serializers.IntegerField()
    warning_risk_count = serializers.IntegerField()
    info_risk_count = serializers.IntegerField()
    indicators = RiskIndicatorSerializer(many=True)
    assessed_at = serializers.CharField()
    summary = serializers.CharField()


class StudentRiskProfileModelSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(source="student_record.student.username", read_only=True)
    student_name = serializers.SerializerMethodField()
    student_registration_number = serializers.SerializerMethodField()
    programme_code = serializers.CharField(source="student_record.programme.code", read_only=True)
    programme_name = serializers.CharField(source="student_record.programme.name", read_only=True)

    def get_student_name(self, obj: StudentRiskProfile) -> str:
        s = obj.student_record.student
        profile = getattr(s, "profile", None)
        return s.get_full_name() or (profile.preferred_name if profile else "") or s.username

    def get_student_registration_number(self, obj: StudentRiskProfile) -> str:
        profile = getattr(obj.student_record.student, "profile", None)
        if profile:
            return profile.get_or_generate_registration_number()
        return f"STU-2026-{obj.student_record.student_id:04d}"

    class Meta:
        model = StudentRiskProfile
        fields = [
            "id",
            "institution",
            "student_record",
            "student_username",
            "student_name",
            "student_registration_number",
            "programme_code",
            "programme_name",
            "overall_risk_level",
            "active_risk_count",
            "critical_risk_count",
            "warning_risk_count",
            "info_risk_count",
            "indicators",
            "summary",
            "assessed_at",
            "last_assessed_by",
        ]
        read_only_fields = [
            "id",
            "institution",
            "assessed_at",
            "active_risk_count",
            "critical_risk_count",
            "warning_risk_count",
            "info_risk_count",
            "indicators",
            "summary",
        ]


class RiskAcknowledgmentSerializer(serializers.ModelSerializer):
    advisor_username = serializers.CharField(source="advisor.username", read_only=True)

    class Meta:
        model = RiskAcknowledgment
        fields = [
            "id",
            "risk_profile",
            "indicator_code",
            "advisor",
            "advisor_username",
            "status",
            "notes",
            "action_plan",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "advisor", "created_at", "updated_at"]


class InstitutionRiskSummarySerializer(serializers.Serializer):
    institution_id = serializers.CharField()
    institution_name = serializers.CharField()
    programme_code = serializers.CharField(allow_null=True)
    total_assessed_students = serializers.IntegerField()
    risk_level_counts = serializers.DictField(child=serializers.IntegerField())
    critical_percentage = serializers.FloatField()
    action_required_count = serializers.IntegerField()


class CurriculumRectificationSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(
        source="student_record.student.username", read_only=True
    )
    student_name = serializers.SerializerMethodField()
    student_registration_number = serializers.SerializerMethodField()
    programme_code = serializers.CharField(
        source="student_record.programme.code", read_only=True
    )
    created_by_username = serializers.CharField(
        source="created_by.username", read_only=True
    )
    resolved_by_username = serializers.CharField(
        source="resolved_by.username", read_only=True, default=None
    )

    def get_student_name(self, obj: CurriculumRectification) -> str:
        s = obj.student_record.student
        prof = getattr(s, "profile", None)
        return s.get_full_name() or (prof.preferred_name if prof else "") or s.username

    def get_student_registration_number(self, obj: CurriculumRectification) -> str:
        prof = getattr(obj.student_record.student, "profile", None)
        if prof:
            return prof.get_or_generate_registration_number()
        return f"STU-2026-{obj.student_record.student_id:04d}"

    def validate_title(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Title must be at least 3 characters.")
        return cleaned

    def validate_suggestion(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 5:
            raise serializers.ValidationError(
                "Suggested curriculum change or rectification must be at least 5 characters."
            )
        return cleaned

    class Meta:
        model = CurriculumRectification
        fields = [
            "id",
            "institution",
            "student_record",
            "student_username",
            "student_name",
            "student_registration_number",
            "programme_code",
            "plan",
            "curriculum_version",
            "created_by",
            "created_by_username",
            "title",
            "suggestion",
            "status",
            "resolution_note",
            "resolved_by",
            "resolved_by_username",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "institution",
            "created_by",
            "resolved_by",
            "created_at",
            "updated_at",
        ]


def _user_display_name(user) -> str:
    if not user:
        return ""
    prof = getattr(user, "profile", None)
    preferred = (getattr(prof, "preferred_name", "") or "").strip() if prof else ""
    return (user.get_full_name() or "").strip() or preferred or user.username


def _student_reg_no(student_record) -> str:
    prof = getattr(student_record.student, "profile", None)
    if prof:
        return prof.get_or_generate_registration_number()
    return f"STU-2026-{student_record.student_id:04d}"


def _normalize_course_entries(items) -> list[dict]:
    if not isinstance(items, list):
        raise serializers.ValidationError("Expected a list of course entries.")
    normalized = []
    seen = set()
    for entry in items:
        if isinstance(entry, str):
            code = entry.strip().upper()
            if code and code not in seen:
                seen.add(code)
                normalized.append({"course_code": code, "course_title": ""})
        elif isinstance(entry, dict):
            code = str(entry.get("course_code") or entry.get("code") or "").strip().upper()
            title = str(entry.get("course_title") or entry.get("title") or "").strip()
            course_id = str(entry.get("course_id") or entry.get("id") or "").strip()
            term_code = str(entry.get("term_code") or entry.get("target_term_code") or "").strip()
            reason = str(entry.get("reason") or "").strip()
            credits_val = entry.get("credits")
            if not code and not course_id:
                continue
            dedup = code or course_id
            if dedup in seen:
                continue
            seen.add(dedup)
            row = {"course_code": code, "course_title": title}
            if course_id:
                row["course_id"] = course_id
            if term_code:
                row["term_code"] = term_code
            if reason:
                row["reason"] = reason
            if credits_val is not None:
                row["credits"] = credits_val
            normalized.append(row)
        else:
            raise serializers.ValidationError("Each course entry must be a course code or object.")
    return normalized


class MentorCourseGuidanceSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(
        source="student_record.student.username", read_only=True
    )
    student_name = serializers.SerializerMethodField()
    student_registration_number = serializers.SerializerMethodField()
    programme_code = serializers.CharField(
        source="student_record.programme.code", read_only=True
    )
    mentor_username = serializers.CharField(source="mentor.username", read_only=True)
    mentor_name = serializers.SerializerMethodField()
    target_term_code = serializers.CharField(
        source="target_term.code", read_only=True, default=None
    )

    def get_student_name(self, obj: MentorCourseGuidance) -> str:
        return _user_display_name(obj.student_record.student)

    def get_student_registration_number(self, obj: MentorCourseGuidance) -> str:
        return _student_reg_no(obj.student_record)

    def get_mentor_name(self, obj: MentorCourseGuidance) -> str:
        return _user_display_name(obj.mentor)

    def validate_title(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Title must be at least 3 characters.")
        return cleaned

    def validate_guidance_notes(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 5:
            raise serializers.ValidationError("Guidance notes must be at least 5 characters.")
        return cleaned

    def validate_recommended_courses(self, value):
        return _normalize_course_entries(value or [])

    class Meta:
        model = MentorCourseGuidance
        fields = [
            "id",
            "institution",
            "student_record",
            "student_username",
            "student_name",
            "student_registration_number",
            "programme_code",
            "mentor",
            "mentor_username",
            "mentor_name",
            "plan",
            "target_term",
            "target_term_code",
            "title",
            "recommended_courses",
            "guidance_notes",
            "is_acknowledged",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "institution", "mentor", "created_at", "updated_at"]


class AdvisingSessionSerializer(serializers.ModelSerializer):
    student_username = serializers.CharField(
        source="student_record.student.username", read_only=True
    )
    student_name = serializers.SerializerMethodField()
    student_registration_number = serializers.SerializerMethodField()
    programme_code = serializers.CharField(
        source="student_record.programme.code", read_only=True
    )
    mentor_username = serializers.CharField(source="mentor.username", read_only=True)
    mentor_name = serializers.SerializerMethodField()
    mentor_email = serializers.EmailField(source="mentor.email", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True, default=None)

    def get_student_name(self, obj: AdvisingSession) -> str:
        return _user_display_name(obj.student_record.student)

    def get_student_registration_number(self, obj: AdvisingSession) -> str:
        return _student_reg_no(obj.student_record)

    def get_mentor_name(self, obj: AdvisingSession) -> str:
        return _user_display_name(obj.mentor)

    def validate_purpose(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 5:
            raise serializers.ValidationError(
                "Please describe the session purpose (at least 5 characters)."
            )
        return cleaned

    def validate_selected_subjects(self, value):
        return _normalize_course_entries(value or [])

    class Meta:
        model = AdvisingSession
        fields = [
            "id",
            "institution",
            "student_record",
            "student_username",
            "student_name",
            "student_registration_number",
            "programme_code",
            "mentor",
            "mentor_username",
            "mentor_name",
            "mentor_email",
            "plan",
            "plan_name",
            "purpose",
            "preferred_timing",
            "selected_subjects",
            "status",
            "scheduled_time",
            "room_number",
            "mentor_note",
            "accepted_at",
            "mentor_feedback",
            "subject_decisions",
            "overall_subjects_decision",
            "completed_at",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "student_record": {"required": False},
        }
        read_only_fields = [
            "id",
            "institution",
            "mentor",
            "status",
            "scheduled_time",
            "room_number",
            "mentor_note",
            "accepted_at",
            "mentor_feedback",
            "subject_decisions",
            "overall_subjects_decision",
            "completed_at",
            "created_at",
            "updated_at",
        ]


class AdvisingSessionAcceptSerializer(serializers.Serializer):
    scheduled_time = serializers.CharField(required=True, max_length=120)
    room_number = serializers.CharField(required=True, max_length=80)
    mentor_note = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_scheduled_time(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Scheduled time must be provided.")
        return cleaned

    def validate_room_number(self, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Room number is required.")
        return cleaned


class SubjectDecisionInputSerializer(serializers.Serializer):
    course_code = serializers.CharField(required=True, max_length=40)
    course_title = serializers.CharField(required=False, allow_blank=True, default="")
    course_id = serializers.CharField(required=False, allow_blank=True, default="")
    term_code = serializers.CharField(required=False, allow_blank=True, default="")
    decision = serializers.ChoiceField(choices=["ACCEPTED", "REJECTED"])
    comment = serializers.CharField(required=False, allow_blank=True, default="")


class AdvisingSessionCompleteSerializer(serializers.Serializer):
    mentor_feedback = serializers.CharField(required=True)
    subject_decisions = SubjectDecisionInputSerializer(many=True, required=False, default=list)
    overall_decision = serializers.ChoiceField(
        choices=["ACCEPTED", "REJECTED"],
        required=False,
    )

    def validate_mentor_feedback(self, value: str) -> str:
        cleaned = (value or "").strip()
        if len(cleaned) < 5:
            raise serializers.ValidationError(
                "Session feedback must be at least 5 characters."
            )
        return cleaned
