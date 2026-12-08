from typing import Optional

from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.models import Role
from institutions.models import Institution

from .serializers import (
    AssistantCapabilitiesSerializer,
    AssistantQuerySerializer,
    AssistantResponseSerializer,
)
from .services import answer_curriculum_query

ROLE_CAPABILITY_PROFILES = {
    Role.STUDENT: {
        "assistant_title": "Academic AI Advisor",
        "assistant_subtitle": "Student Degree Planning & Progress Advisor",
        "welcome_title": "Degree Planning & Curriculum Assistant",
        "welcome_description": (
            "Ask questions about course prerequisite chains, your 10-point CGPA, graduation progress, "
            "assigned advisor, or remaining degree requirements."
        ),
        "input_placeholder": "Ask about prerequisites, your CGPA, courses, or graduation progress...",
        "supported_query_types": [
            "Course prerequisite validation",
            "Degree progress and graduation credit summary",
            "10-point CGPA standing & improvement guidance",
            "Remaining mandatory course requirements",
        ],
        "grounding_sources": [
            "Published Curriculum Versions",
            "Your Official Student Transcript & Degree Audit",
            "Prerequisite Rule Interpreter",
        ],
        "suggested_prompts": [
            "Can I take CS201 next semester?",
            "How many remaining credits do I need to graduate?",
            "What is my current CGPA on the 10-point scale?",
            "Who is my faculty advisor?",
        ],
        "disclaimer": (
            "AI responses are grounded strictly in your institution's published curriculum "
            "and your official degree audit records. The assistant cannot make exceptions, approve "
            "degree plans, or modify academic records."
        ),
    },
    Role.MENTOR: {
        "assistant_title": "Mentor AI Copilot",
        "assistant_subtitle": "Advisee Progress, Backlogs & Plan Review Assistant",
        "welcome_title": "Faculty Mentor & Advisee Assistant",
        "welcome_description": (
            "Inspect summaries of your assigned students, pending plan reviews, backlog risks, "
            "and curriculum prerequisites."
        ),
        "input_placeholder": "Ask about your assigned students, backlogs, risk alerts, or pending plan reviews...",
        "supported_query_types": [
            "Assigned advisee roster & academic standing summaries",
            "Advisee backlog & critical risk identification",
            "Pending degree plan review queue status",
            "Course prerequisite rules & catalog verification",
        ],
        "grounding_sources": [
            "Your Active Advisor Assignments (Up to 10 Advisees)",
            "Assigned Student Transcripts & Risk Profiles",
            "Plan Review Queue & Curriculum Rules",
        ],
        "suggested_prompts": [
            "Summarize my assigned students and their CGPA",
            "Which of my advisees have backlogs or risk alerts?",
            "How many degree plans are awaiting my review?",
            "Check prerequisite rules for CS301",
        ],
        "disclaimer": (
            "Guidance is strictly scoped to students actively assigned to you under institutional rules. "
            "Plan decisions and overrides must still be submitted through the advising workflow."
        ),
    },
    Role.HOD: {
        "assistant_title": "HOD Departmental AI",
        "assistant_subtitle": "Mentor Capacity (Max 10), Rectifications & Risk Oversight",
        "welcome_title": "Department Head Governance & Oversight Assistant",
        "welcome_description": (
            "Monitor mentor workload limits (10 students/mentor), unassigned students, "
            "curriculum rectification tickets, and departmental academic risks."
        ),
        "input_placeholder": "Ask about mentor capacity, rectifications, at-risk students, or department backlog stats...",
        "supported_query_types": [
            "Mentor workload & 10-student capacity tracking",
            "Curriculum rectification suggestion status",
            "Departmental backlog & high-risk student summary",
            "Plan review turnaround & unassigned student overview",
        ],
        "grounding_sources": [
            "Department Mentor Assignments & Capacity Ledger",
            "Curriculum Rectification Registry",
            "Student Risk Profiles & Institutional Audit Engine",
        ],
        "suggested_prompts": [
            "Show mentor capacity utilization (max 10 students)",
            "Summarize pending curriculum rectifications",
            "Which students have backlogs or critical academic risk?",
            "Show department unassigned students and review queue",
        ],
        "disclaimer": (
            "Departmental insights reflect live institutional records within your university tenant. "
            "Mentor assignments and curriculum rectifications must be applied via official HOD controls."
        ),
    },
    Role.COORDINATOR: {
        "assistant_title": "Coordinator AI Assistant",
        "assistant_subtitle": "Curriculum Catalog, Approvals & Cohort Operations",
        "welcome_title": "Programme Coordinator & Catalog Assistant",
        "welcome_description": (
            "Track accredited programmes, published curriculum versions, pending faculty verifications, "
            "and student/faculty monitoring metrics."
        ),
        "input_placeholder": "Ask about programmes, curriculum versions, pending faculty sign-ups, or student metrics...",
        "supported_query_types": [
            "Programme & published curriculum catalog overview",
            "Non-student sign-up verification queue summary",
            "Faculty advisor capacity & cohort backlog monitoring",
            "Course prerequisite structure & catalog lookup",
        ],
        "grounding_sources": [
            "Institutional Programmes & Curriculum Versions",
            "Faculty Verification & Governance Directory",
            "Cohort Academic Standing & Backlog Summaries",
        ],
        "suggested_prompts": [
            "Summarize active programmes and curriculum versions",
            "How many pending sign-up requests need verification?",
            "Show faculty workload and student backlog summary",
            "Check prerequisite structure for CS301",
        ],
        "disclaimer": (
            "Coordinator assistant summarizes institutional catalog and monitoring data. "
            "Coordinator profiles remain protected under System Administrator permissions."
        ),
    },
    Role.ADMIN: {
        "assistant_title": "Admin Operations AI",
        "assistant_subtitle": "Directory Governance, Sign-Up Approvals & Monitoring",
        "welcome_title": "Institutional Administration & Monitoring Assistant",
        "welcome_description": (
            "Query live institutional directory counts, pending faculty/HOD approvals, "
            "faculty capacity loads, and student result/backlog monitoring summaries."
        ),
        "input_placeholder": "Ask about directory counts, pending approvals, faculty loads, or student backlogs...",
        "supported_query_types": [
            "Institutional user directory counts (Coordinators, Faculty, Students)",
            "Pending non-student sign-up approval queue details",
            "Faculty & HOD capacity and assignment monitoring",
            "Student CGPA distribution, backlogs & risk summary",
        ],
        "grounding_sources": [
            "Institutional Governance Directory",
            "Sign-Up Request Verification Queue",
            "Student Records, Backlogs & Faculty Assignments",
        ],
        "suggested_prompts": [
            "Show university directory counts across roles",
            "List pending faculty sign-up requests awaiting approval",
            "Which students have active backlogs or critical risk?",
            "Summarize faculty mentor assignments and workload",
        ],
        "disclaimer": (
            "Read-only monitoring assistant grounded in live university database records. "
            "Profile CRUD and role approvals are performed through Admin Directory controls."
        ),
    },
}


def _resolve_user_role(request: Request, institution: Institution) -> str:
    membership = (
        request.user.institution_memberships.filter(
            institution=institution,
            is_active=True,
        )
        .order_by("created_at")
        .first()
    )
    if membership:
        if membership.role == Role.ADVISOR:
            return Role.MENTOR
        return membership.role
    if request.user.is_superuser:
        return Role.ADMIN
    return Role.STUDENT


class AssistantRateThrottle(UserRateThrottle):
    scope = "assistant"


def _get_active_institution(request: Request, institution_id: Optional[str] = None) -> Institution:
    """Helper to resolve and validate the request institution context."""
    user = request.user
    if institution_id:
        return get_object_or_404(Institution, id=institution_id)

    header_inst = request.headers.get("X-Institution-ID")
    if header_inst:
        try:
            return get_object_or_404(Institution, id=header_inst)
        except (ValueError, ValidationError):
            pass

    membership = user.institution_memberships.filter(is_active=True).first()
    if membership:
        return membership.institution

    if user.is_superuser:
        inst = Institution.objects.filter(is_active=True).first()
        if inst:
            return inst

    raise PermissionDenied("Active institutional context required.")


class AssistantQueryView(APIView):
    """
    Processes curriculum and degree planning inquiries strictly grounded
    in authorized institution catalog and official degree records.
    """

    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [AssistantRateThrottle]
    serializer_class = AssistantQuerySerializer

    @extend_schema(
        summary="Query Curriculum Assistant",
        description=(
            "Queries the curriculum-grounded AI assistant. Pre-retrieval authorization "
            "strictly isolates records by tenant and role. All prerequisite calculations "
            "are grounded in the authoritative pure-Python rule engine."
        ),
        request=AssistantQuerySerializer,
        responses={200: AssistantResponseSerializer},
    )
    def post(self, request: Request) -> Response:
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)

        prompt = serializer.validated_data["prompt"]
        student_record_id = serializer.validated_data.get("student_record_id")

        institution = _get_active_institution(request)

        # Execute grounded query synthesis (pre-retrieval authorization enforced internally)
        result = answer_curriculum_query(
            user=request.user,
            institution=institution,
            prompt=prompt,
            student_record_id=student_record_id,
        )

        response_serializer = AssistantResponseSerializer(result)
        return Response(response_serializer.data, status=status.HTTP_200_OK)


class AssistantCapabilitiesView(APIView):
    """
    Returns assistant capabilities, grounded sources, and advisory notices.
    """

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AssistantCapabilitiesSerializer

    @extend_schema(
        summary="Get Assistant Capabilities",
        description="Returns list of query capabilities, grounding sources, and rate limits.",
        responses={200: AssistantCapabilitiesSerializer},
    )
    def get(self, request: Request) -> Response:
        institution = _get_active_institution(request)
        resolved_role = _resolve_user_role(request, institution)
        if resolved_role == Role.MODERATOR:
            profile = ROLE_CAPABILITY_PROFILES[Role.COORDINATOR]
        else:
            profile = ROLE_CAPABILITY_PROFILES.get(
                resolved_role, ROLE_CAPABILITY_PROFILES[Role.STUDENT]
            )

        capabilities = {
            "role": resolved_role,
            "assistant_title": profile["assistant_title"],
            "assistant_subtitle": profile["assistant_subtitle"],
            "welcome_title": profile["welcome_title"],
            "welcome_description": profile["welcome_description"],
            "input_placeholder": profile["input_placeholder"],
            "suggested_prompts": profile["suggested_prompts"],
            "supported_query_types": profile["supported_query_types"],
            "disclaimer": profile["disclaimer"],
            "grounding_sources": profile["grounding_sources"],
            "rate_limit": "20 requests per minute per user",
        }
        return Response(capabilities, status=status.HTTP_200_OK)
