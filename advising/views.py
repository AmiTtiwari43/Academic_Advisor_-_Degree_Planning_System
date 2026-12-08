import uuid

from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.exceptions import ValidationError as DRFValidationError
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
    AdvisingSession,
    AdvisingSessionStatus,
    CurriculumRectification,
    CurriculumRectificationStatus,
    MentorCourseGuidance,
    RiskAcknowledgment,
)
from advising.serializers import (
    AdvisingSessionAcceptSerializer,
    AdvisingSessionCompleteSerializer,
    AdvisingSessionSerializer,
    CurriculumRectificationSerializer,
    InstitutionRiskSummarySerializer,
    MentorCourseGuidanceSerializer,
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


class MentorCourseGuidanceViewSet(viewsets.ModelViewSet):
    """
    Mentor/Advisor CRUD for sharing structured course guidance with assigned students.
    Students may view their guidance and acknowledge receipt.
    """

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = MentorCourseGuidanceSerializer
    queryset = MentorCourseGuidance.objects.all()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return MentorCourseGuidance.objects.none()

        institution = _get_active_institution(self.request)
        roles = get_user_roles_for_institution(self.request.user, institution)

        qs = MentorCourseGuidance.objects.filter(institution=institution).select_related(
            "student_record__student",
            "student_record__student__profile",
            "student_record__programme",
            "mentor",
            "mentor__profile",
            "target_term",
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
            return qs.filter(student_record__student_id__in=advisee_ids) | qs.filter(
                mentor=self.request.user
            )

        if Role.STUDENT in roles:
            return qs.filter(student_record__student=self.request.user)

        return MentorCourseGuidance.objects.none()

    def _can_guide_student(self, user, institution, student_record: StudentRecord) -> bool:
        if user.is_superuser:
            return True
        roles = get_user_roles_for_institution(user, institution)
        if any(r in roles for r in MODERATOR_ROLES):
            return True
        if any(r in roles for r in MENTOR_ROLES):
            return AdvisorAssignment.objects.filter(
                institution=institution,
                advisor__user=user,
                student__user=student_record.student,
                is_active=True,
            ).exists()
        return False

    def perform_create(self, serializer: MentorCourseGuidanceSerializer) -> None:
        institution = _get_active_institution(self.request)
        student_record = serializer.validated_data["student_record"]
        if student_record.institution_id != institution.id:
            raise PermissionDenied("Student record does not belong to this institution.")
        if not self._can_guide_student(self.request.user, institution, student_record):
            raise PermissionDenied(
                "Only the student's assigned mentor/advisor or academic governance can provide course guidance."
            )
        guidance = serializer.save(institution=institution, mentor=self.request.user)
        try:
            from notifications.services import notify_mentor_course_guidance

            notify_mentor_course_guidance(guidance)
        except Exception:
            pass

    def perform_update(self, serializer: MentorCourseGuidanceSerializer) -> None:
        instance = serializer.instance
        user = self.request.user
        is_author_or_mod = (
            user.is_superuser
            or instance.mentor_id == user.id
            or any(r in get_user_roles_for_institution(user, instance.institution) for r in MODERATOR_ROLES)
        )
        if not is_author_or_mod:
            if instance.student_record.student_id != user.id:
                raise PermissionDenied("You do not have permission to update this guidance.")
            allowed = {"is_acknowledged"}
            if any(k not in allowed for k in serializer.validated_data.keys()):
                raise PermissionDenied("Students may only acknowledge mentor guidance.")
        serializer.save()

    def perform_destroy(self, instance: MentorCourseGuidance) -> None:
        user = self.request.user
        if not (
            user.is_superuser
            or instance.mentor_id == user.id
            or any(r in get_user_roles_for_institution(user, instance.institution) for r in MODERATOR_ROLES)
        ):
            raise PermissionDenied("Only the authoring mentor or governance may delete guidance.")
        instance.delete()


class AdvisingSessionViewSet(viewsets.ModelViewSet):
    """
    End-to-end student <-> mentor advising sessions:
    1. Student applies for session (with purpose & selected subjects) -> notifies assigned mentor.
    2. Mentor accepts session with scheduled_time & room_number -> notifies student.
    3. Mentor completes session with feedback & ACCEPTED/REJECTED per selected subject -> notifies student.
    """

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AdvisingSessionSerializer
    queryset = AdvisingSession.objects.all()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False) or not self.request.user.is_authenticated:
            return AdvisingSession.objects.none()

        institution = _get_active_institution(self.request)
        roles = get_user_roles_for_institution(self.request.user, institution)

        qs = AdvisingSession.objects.filter(institution=institution).select_related(
            "student_record__student",
            "student_record__student__profile",
            "student_record__programme",
            "mentor",
            "mentor__profile",
            "plan",
        )

        student_record_id = self.request.query_params.get("student_record")
        if student_record_id:
            qs = qs.filter(student_record_id=student_record_id)

        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter.upper())

        if self.request.user.is_superuser or any(r in roles for r in MODERATOR_ROLES):
            return qs

        if any(r in roles for r in MENTOR_ROLES):
            advisee_ids = AdvisorAssignment.objects.filter(
                institution=institution,
                advisor__user=self.request.user,
                is_active=True,
            ).values_list("student__user_id", flat=True)
            return qs.filter(mentor=self.request.user) | qs.filter(
                student_record__student_id__in=advisee_ids
            )

        if Role.STUDENT in roles:
            return qs.filter(student_record__student=self.request.user)

        return AdvisingSession.objects.none()

    def perform_create(self, serializer: AdvisingSessionSerializer) -> None:
        institution = _get_active_institution(self.request)
        user = self.request.user
        roles = get_user_roles_for_institution(user, institution)

        student_record = serializer.validated_data.get("student_record")
        if student_record is None:
            student_record = StudentRecord.objects.filter(
                institution=institution,
                student=user,
            ).first()
            if not student_record:
                raise DRFValidationError(
                    {"student_record": "No active student academic record found for your account."}
                )
        else:
            if student_record.institution_id != institution.id:
                raise PermissionDenied("Student record does not belong to this institution.")
            if not (
                user.is_superuser
                or student_record.student_id == user.id
                or any(r in roles for r in MODERATOR_ROLES)
            ):
                raise PermissionDenied("You cannot apply for a session on behalf of another student.")

        assignment = (
            AdvisorAssignment.objects.filter(
                institution=institution,
                student__user=student_record.student,
                is_active=True,
            )
            .select_related("advisor__user")
            .first()
        )
        if not assignment or not assignment.advisor:
            raise DRFValidationError(
                {
                    "detail": (
                        "No active mentor is assigned to this student yet. "
                        "Please ask your HOD to assign a mentor first."
                    )
                }
            )

        plan = serializer.validated_data.get("plan")
        selected_subjects = list(serializer.validated_data.get("selected_subjects") or [])

        if plan is not None and plan.student_record_id != student_record.id:
            raise DRFValidationError({"plan": "Selected degree plan does not belong to this student."})

        # If student attached a plan (or has a primary plan) without explicit subjects, pre-populate from plan items
        if not selected_subjects:
            target_plan = plan or Plan.objects.filter(student_record=student_record).order_by("-is_primary", "-updated_at").first()
            if target_plan:
                if plan is None:
                    plan = target_plan
                selected_subjects = [
                    {
                        "course_id": str(item.course_id),
                        "course_code": item.course.code,
                        "course_title": item.course.title,
                        "term_code": item.planned_term.code if item.planned_term else "",
                        "credits": float(item.course.credits),
                    }
                    for item in target_plan.items.select_related("course", "planned_term").all()[:20]
                ]

        session = serializer.save(
            institution=institution,
            student_record=student_record,
            mentor=assignment.advisor.user,
            plan=plan,
            selected_subjects=selected_subjects,
            status=AdvisingSessionStatus.REQUESTED,
        )
        try:
            from notifications.services import notify_advising_session_requested

            notify_advising_session_requested(session)
        except Exception:
            pass

    def _can_manage_session(self, user, session: AdvisingSession) -> bool:
        if user.is_superuser:
            return True
        if session.mentor_id == user.id:
            return True
        roles = get_user_roles_for_institution(user, session.institution)
        if any(r in roles for r in MODERATOR_ROLES):
            return True
        if any(r in roles for r in MENTOR_ROLES):
            return AdvisorAssignment.objects.filter(
                institution=session.institution,
                advisor__user=user,
                student__user=session.student_record.student,
                is_active=True,
            ).exists()
        return False

    @action(detail=True, methods=["post"], url_path="accept")
    def accept(self, request: Request, pk=None) -> Response:
        session = self.get_object()
        if not self._can_manage_session(request.user, session):
            raise PermissionDenied("Only the assigned mentor or academic governance may accept sessions.")

        if session.status in (AdvisingSessionStatus.COMPLETED, AdvisingSessionStatus.CANCELLED):
            raise DRFValidationError(
                {"detail": f"Cannot accept a session that is already {session.status}."}
            )

        payload_ser = AdvisingSessionAcceptSerializer(data=request.data)
        payload_ser.is_valid(raise_exception=True)

        session.status = AdvisingSessionStatus.ACCEPTED
        session.scheduled_time = payload_ser.validated_data["scheduled_time"]
        session.room_number = payload_ser.validated_data["room_number"]
        session.mentor_note = payload_ser.validated_data.get("mentor_note", "")
        session.accepted_at = timezone.now()
        session.save(
            update_fields=[
                "status",
                "scheduled_time",
                "room_number",
                "mentor_note",
                "accepted_at",
                "updated_at",
            ]
        )

        try:
            from notifications.services import notify_advising_session_accepted

            notify_advising_session_accepted(session)
        except Exception:
            pass

        return Response(self.get_serializer(session).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="complete")
    def complete(self, request: Request, pk=None) -> Response:
        session = self.get_object()
        if not self._can_manage_session(request.user, session):
            raise PermissionDenied("Only the assigned mentor or academic governance may complete sessions.")

        if session.status != AdvisingSessionStatus.ACCEPTED:
            raise DRFValidationError(
                {
                    "detail": (
                        "Session must be accepted and scheduled with a time and room number before completion."
                    )
                }
            )

        payload_ser = AdvisingSessionCompleteSerializer(data=request.data)
        payload_ser.is_valid(raise_exception=True)

        mentor_feedback = payload_ser.validated_data["mentor_feedback"]
        raw_decisions = list(payload_ser.validated_data.get("subject_decisions") or [])
        fallback_decision = payload_ser.validated_data.get("overall_decision")

        selected = list(session.selected_subjects or [])
        decision_by_code = {
            str(d["course_code"]).strip().upper(): d for d in raw_decisions
        }

        final_decisions: list[dict] = []
        if selected:
            for subj in selected:
                code = str(subj.get("course_code") or "").strip().upper()
                matched = decision_by_code.get(code)
                if matched:
                    final_decisions.append(
                        {
                            "course_id": matched.get("course_id") or subj.get("course_id", ""),
                            "course_code": code,
                            "course_title": matched.get("course_title") or subj.get("course_title", ""),
                            "term_code": matched.get("term_code") or subj.get("term_code", ""),
                            "decision": matched["decision"],
                            "comment": matched.get("comment", ""),
                        }
                    )
                elif fallback_decision:
                    final_decisions.append(
                        {
                            "course_id": subj.get("course_id", ""),
                            "course_code": code,
                            "course_title": subj.get("course_title", ""),
                            "term_code": subj.get("term_code", ""),
                            "decision": fallback_decision,
                            "comment": "",
                        }
                    )
                else:
                    raise DRFValidationError(
                        {
                            "subject_decisions": (
                                f"Please accept or reject every selected subject (missing decision for {code})."
                            )
                        }
                    )
        else:
            # No subjects were originally attached on session; use submitted decisions if provided
            final_decisions = [
                {
                    "course_id": d.get("course_id", ""),
                    "course_code": str(d["course_code"]).strip().upper(),
                    "course_title": d.get("course_title", ""),
                    "term_code": d.get("term_code", ""),
                    "decision": d["decision"],
                    "comment": d.get("comment", ""),
                }
                for d in raw_decisions
            ]

        if final_decisions:
            acc_count = sum(1 for d in final_decisions if d["decision"] == "ACCEPTED")
            rej_count = sum(1 for d in final_decisions if d["decision"] == "REJECTED")
            if acc_count > 0 and rej_count == 0:
                overall = "ACCEPTED"
            elif rej_count > 0 and acc_count == 0:
                overall = "REJECTED"
            else:
                overall = "PARTIAL"
        else:
            overall = fallback_decision or "ACCEPTED"

        session.status = AdvisingSessionStatus.COMPLETED
        session.mentor_feedback = mentor_feedback
        session.subject_decisions = final_decisions
        session.overall_subjects_decision = overall
        session.completed_at = timezone.now()
        session.save(
            update_fields=[
                "status",
                "mentor_feedback",
                "subject_decisions",
                "overall_subjects_decision",
                "completed_at",
                "updated_at",
            ]
        )

        try:
            from notifications.services import notify_advising_session_completed

            notify_advising_session_completed(session)
        except Exception:
            pass

        return Response(self.get_serializer(session).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request: Request, pk=None) -> Response:
        session = self.get_object()
        user = request.user
        is_owner = session.student_record.student_id == user.id
        if not (is_owner or self._can_manage_session(user, session)):
            raise PermissionDenied("You do not have permission to cancel this session.")
        if session.status == AdvisingSessionStatus.COMPLETED:
            raise DRFValidationError({"detail": "Completed sessions cannot be cancelled."})
        session.status = AdvisingSessionStatus.CANCELLED
        session.save(update_fields=["status", "updated_at"])
        return Response(self.get_serializer(session).data, status=status.HTTP_200_OK)
