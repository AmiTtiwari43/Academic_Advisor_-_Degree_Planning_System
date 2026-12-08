from rest_framework import serializers

from advising.models import (
    CurriculumRectification,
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
