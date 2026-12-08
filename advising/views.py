import uuid

from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from academic_records.models import StudentRecord
from accounts.models import AdvisorAssignment, Role
from accounts.permissions import (
    MENTOR_ROLES,
    MODERATOR_ROLES,
    can_view_student_record,
    get_user_roles_for_institution,
)
from advising.models import (
    CurriculumRectification,
    CurriculumRectificationStatus,
    RiskAcknowledgment,
)
from advising.serializers import (
    CurriculumRectificationSerializer,
    InstitutionRiskSummarySerializer,
    RiskAcknowledgmentSerializer,
    RiskEvaluationResultSerializer,
)
from advising.services.risk_service import (
    evaluate_student_risks,
    get_institution_risk_summary,
    get_student_risk_profile,
)
from institutions.models import Institution
from planning.models import Plan


def _get_active_institution(request: Request, institution_id: str | None = None) -> Institution:
    """Helper to resolve and validate the request institution context."""
    user = request.user
    if institution_id:
        return get_object_or_404(Institution, id=institution_id)

    header_inst = request.headers.get("X-Institution-ID")
    if header_inst:
        try:
            return get_object_or_404(Institution, id=header_inst)
        except (ValueError, ValidationError):  # noqa: F821
            pass

    membership = user.institution_memberships.filter(is_active=True).first()
    if membership:
        return membership.institution

    raise PermissionDenied("Active institutional context required.")


class StudentRiskProfileView(APIView):
    """
    Fetches transparent rule-based academic risk indicators for a student.
    - Students can access only their own risk profile.
    - Faculty advisors can access assigned advisees.
    - Coordinators and Admins can access all students within their institution.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = RiskEvaluationResultSerializer

    @extend_schema(
        summary="Get Student Academic Risk Profile",
        description="Returns deterministic rule-based academic risk indicators with contributing factors.",
        parameters=[
            OpenApiParameter(
                name="refresh",
                type=bool,
                required=False,
                description="Force live re-evaluation of all transparent risk rules.",
            ),
        ],
        responses={200: RiskEvaluationResultSerializer, 403: dict, 404: dict},
    )
    def get(self, request: Request, student_id: str) -> Response:
        institution = _get_active_institution(request)
        student_record = get_object_or_404(
            StudentRecord.objects.select_related("student", "programme", "pinned_curriculum"),
            id=student_id,
            institution=institution,
        )

        if not can_view_student_record(request.user, student_record.student, institution):
            raise PermissionDenied("You do not have permission to view this student's risk profile.")

        refresh = request.query_params.get("refresh", "false").lower() in ("true", "1", "yes")
        result = get_student_risk_profile(student_record, refresh=refresh, user=request.user)

        serializer = RiskEvaluationResultSerializer(result.to_dict())
        return Response(serializer.data, status=status.HTTP_200_OK)


class StudentRiskEvaluateView(APIView):
    """
    Triggers immediate re-evaluation of transparent academic risk rules for a student.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = RiskEvaluationResultSerializer

    @extend_schema(
        summary="Evaluate Student Academic Risks",
        description="Executes all deterministic academic risk checks and updates the persistent profile.",
        request=None,
        responses={200: RiskEvaluationResultSerializer, 403: dict, 404: dict},
    )
    def post(self, request: Request, student_id: str) -> Response:
        institution = _get_active_institution(request)
        student_record = get_object_or_404(
            StudentRecord.objects.select_related("student", "programme", "pinned_curriculum"),
            id=student_id,
            institution=institution,
        )

        if not can_view_student_record(request.user, student_record.student, institution):
            raise PermissionDenied("You do not have permission to evaluate this student's risk profile.")

        result = evaluate_student_risks(student_record, save=True, assessed_by=request.user)
        serializer = RiskEvaluationResultSerializer(result.to_dict())
        return Response(serializer.data, status=status.HTTP_200_OK)


class PlanRiskView(APIView):
    """
    Evaluates academic risk indicators in the context of a specific degree plan.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = RiskEvaluationResultSerializer

    @extend_schema(
        summary="Get Plan-Specific Academic Risks",
        description="Evaluates academic risks taking into account the planned terms and courses in a degree plan.",
        responses={200: RiskEvaluationResultSerializer, 403: dict, 404: dict},
    )
    def get(self, request: Request, plan_id: uuid.UUID) -> Response:
        institution = _get_active_institution(request)
        plan = get_object_or_404(
            Plan.objects.select_related("student_record__student", "student_record__programme", "curriculum_version"),
            id=plan_id,
            institution=institution,
        )

        student_record = plan.student_record
        if not can_view_student_record(request.user, student_record.student, institution):
            raise PermissionDenied("You do not have permission to view risks for this plan.")

        result = evaluate_student_risks(student_record, plan=plan, save=False, assessed_by=request.user)
        serializer = RiskEvaluationResultSerializer(result.to_dict())
        return Response(serializer.data, status=status.HTTP_200_OK)


class InstitutionRiskSummaryView(APIView):
    """
    Aggregated institution-wide risk metrics. Accessible to Advisors, Coordinators, and Admins.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = InstitutionRiskSummarySerializer

    @extend_schema(
        summary="Get Institution Academic Risk Summary",
        description="Returns aggregated counts of assessed students by risk severity and category.",
        parameters=[
            OpenApiParameter(
                name="programme",
                type=str,
                required=False,
                description="Optional programme code filter (e.g. CS).",
            ),
        ],
        responses={200: InstitutionRiskSummarySerializer, 403: dict},
    )
    def get(self, request: Request) -> Response:
        institution = _get_active_institution(request)
        roles = get_user_roles_for_institution(request.user, institution)

        if not request.user.is_superuser and not any(
            r in roles for r in MODERATOR_ROLES + MENTOR_ROLES
        ):
            raise PermissionDenied("Access restricted to academic advisors, moderators, coordinators, and administrators.")

        programme_code = request.query_params.get("programme")
        summary_data = get_institution_risk_summary(institution, programme_code=programme_code)
        serializer = InstitutionRiskSummarySerializer(summary_data)
        return Response(serializer.data, status=status.HTTP_200_OK)


class RiskAcknowledgmentViewSet(viewsets.ModelViewSet):
    """
    Advisor acknowledgment, action plan, and guidance notes on identified academic risks.
    """
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = RiskAcknowledgmentSerializer
    queryset = RiskAcknowledgment.objects.all()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return RiskAcknowledgment.objects.none()

        institution = _get_active_institution(self.request)
        roles = get_user_roles_for_institution(self.request.user, institution)

        qs = RiskAcknowledgment.objects.filter(institution=institution).select_related(
            "risk_profile__student_record__student",
            "advisor",
        )

        if self.request.user.is_superuser or any(r in roles for r in MODERATOR_ROLES):
            return qs

        if any(r in roles for r in MENTOR_ROLES):
            return qs.filter(advisor=self.request.user)

        # Students can view acknowledgments on their own risk profile
        if Role.STUDENT in roles:
            return qs.filter(risk_profile__student_record__student=self.request.user)

        return RiskAcknowledgment.objects.none()

    def perform_create(self, serializer: RiskAcknowledgmentSerializer) -> None:
        institution = _get_active_institution(self.request)
        roles = get_user_roles_for_institution(self.request.user, institution)
        if not self.request.user.is_superuser and not any(
            r in roles for r in MODERATOR_ROLES + MENTOR_ROLES
        ):
            raise PermissionDenied("Only advisors, moderators, and coordinators can acknowledge or add notes to risks.")

        serializer.save(
            institution=institution,
            advisor=self.request.user,
        )

    def _check_acknowledgment_mutation_permission(self, instance: RiskAcknowledgment) -> None:
        user = self.request.user
        if user.is_superuser:
            return
        roles = get_user_roles_for_institution(user, instance.institution)
        if any(r in roles for r in MODERATOR_ROLES):
            return
        if any(r in roles for r in MENTOR_ROLES) and instance.advisor_id == user.id:
            return
        raise PermissionDenied("Only administrators, moderators, or the authoring advisor can modify risk acknowledgments.")

    def perform_update(self, serializer: RiskAcknowledgmentSerializer) -> None:
        self._check_acknowledgment_mutation_permission(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance: RiskAcknowledgment) -> None:
        self._check_acknowledgment_mutation_permission(instance)
        instance.delete()


class CurriculumRectificationViewSet(viewsets.ModelViewSet):
    """
    HOD/Coordinator/Admin CRUD for suggesting student curriculum changes & rectifications.
    Assigned Mentors and Students may view relevant suggestions and mark them ADDRESSED.
    """

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = CurriculumRectificationSerializer
    queryset = CurriculumRectification.objects.all()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return CurriculumRectification.objects.none()

        institution = _get_active_institution(self.request)
        roles = get_user_roles_for_institution(self.request.user, institution)

        qs = CurriculumRectification.objects.filter(institution=institution).select_related(
            "student_record__student",
            "student_record__student__profile",
            "student_record__programme",
            "created_by",
            "resolved_by",
        )

        student_record_id = self.request.query_params.get("student_record")
        if student_record_id:
            qs = qs.filter(student_record_id=student_record_id)

        if self.request.user.is_superuser or any(r in roles for r in MODERATOR_ROLES):
            return qs

        if any(r in roles for r in MENTOR_ROLES):
            advisee_ids = AdvisorAssignment.objects.filter(
                institution=institution,
                advisor__user=self.request.user,
                is_active=True,
            ).values_list("student__user_id", flat=True)
            return qs.filter(student_record__student_id__in=advisee_ids)

        if Role.STUDENT in roles:
            return qs.filter(student_record__student=self.request.user)

        return CurriculumRectification.objects.none()

    def _is_hod_or_governance(self, user, institution) -> bool:
        if user.is_superuser:
            return True
        roles = get_user_roles_for_institution(user, institution)
        return any(r in roles for r in [Role.HOD, Role.COORDINATOR, Role.ADMIN, Role.MODERATOR])

    def perform_create(self, serializer: CurriculumRectificationSerializer) -> None:
        institution = _get_active_institution(self.request)
        if not self._is_hod_or_governance(self.request.user, institution):
            raise PermissionDenied(
                "Only HODs, Coordinators, or Administrators can issue curriculum rectification suggestions."
            )
        student_record = serializer.validated_data["student_record"]
        if student_record.institution_id != institution.id:
            raise PermissionDenied("Student record does not belong to this institution.")
        serializer.save(institution=institution, created_by=self.request.user)

    def perform_update(self, serializer: CurriculumRectificationSerializer) -> None:
        instance = serializer.instance
        user = self.request.user
        is_gov = self._is_hod_or_governance(user, instance.institution)

        if not is_gov:
            # Mentors/Students on the record can only mark ADDRESSED and attach a resolution_note
            if not can_view_student_record(
                user, instance.student_record.student, instance.institution
            ):
                raise PermissionDenied("You do not have permission to update this rectification.")
            allowed_keys = {"status", "resolution_note"}
            if any(k not in allowed_keys for k in serializer.validated_data.keys()):
                raise PermissionDenied(
                    "Only HODs, Coordinators, or Administrators may edit rectification title or suggestion text."
                )
            new_status = serializer.validated_data.get("status")
            if new_status and new_status != CurriculumRectificationStatus.ADDRESSED:
                raise PermissionDenied(
                    "Mentors and Students may only mark suggestions as ADDRESSED."
                )

        new_status = serializer.validated_data.get("status")
        resolved_by = instance.resolved_by
        if new_status in (
            CurriculumRectificationStatus.RESOLVED,
            CurriculumRectificationStatus.ADDRESSED,
        ):
            resolved_by = user
        serializer.save(resolved_by=resolved_by)

    def perform_destroy(self, instance: CurriculumRectification) -> None:
        if not self._is_hod_or_governance(self.request.user, instance.institution):
            raise PermissionDenied(
                "Only HODs, Coordinators, or Administrators can delete curriculum rectifications."
            )
        instance.delete()
