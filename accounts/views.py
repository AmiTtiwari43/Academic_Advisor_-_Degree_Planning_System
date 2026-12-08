from django.contrib.auth import login
from django.core.exceptions import ValidationError
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.jwt_auth import create_jwt_pair, refresh_jwt_pair
from accounts.models import (
    AdvisorAssignment,
    InstitutionMembership,
    Role,
    SignUpRequest,
    UserProfile,
)
from accounts.permissions import (
    MENTOR_ROLES,
    can_approve_signup_requests,
    can_assign_advisor,
    can_manage_curriculum,
    can_manage_mentors,
    can_modify_target_membership,
    can_view_student_record,
    is_strict_admin,
)
from accounts.serializers import (
    AdvisorAssignmentSerializer,
    GovernanceUserCreateSerializer,
    GovernanceUserUpdateSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    SignUpRequestSerializer,
    SignUpReviewSerializer,
    SignUpSerializer,
    TokenRefreshSerializer,
    UserMeSerializer,
    UserProfileSerializer,
    serialize_governance_memberships,
    serialize_governance_user_detail,
)
from accounts.services import (
    approve_signup_request,
    assign_advisor,
    authenticate_and_login,
    confirm_password_reset,
    create_institutional_user,
    delete_institutional_user,
    logout_user,
    register_user,
    reject_signup_request,
    request_password_reset,
    update_institutional_user,
    update_user_profile,
)
from accounts.throttling import (
    LoginRateThrottle,
    PasswordResetRateThrottle,
    SignUpRateThrottle,
)
from institutions.models import Institution


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [LoginRateThrottle]
    serializer_class = LoginSerializer

    @extend_schema(
        request=LoginSerializer,
        responses={200: UserMeSerializer, 400: dict},
        description="Authenticate user with username, email, or student registration ID, starting a session and issuing JWT tokens.",
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = authenticate_and_login(
                request,
                username=serializer.validated_data["username"],
                password=serializer.validated_data["password"],
            )
            data = dict(UserMeSerializer(user).data)
            data.update(create_jwt_pair(user))
            return Response(data, status=status.HTTP_200_OK)
        except ValidationError as e:
            return Response(
                {"detail": str(e.message if hasattr(e, "message") else e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class TokenObtainView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [LoginRateThrottle]
    serializer_class = LoginSerializer

    @extend_schema(
        request=LoginSerializer,
        responses={200: dict, 400: dict},
        description="Issue JWT access and refresh tokens for username, email, or student registration ID.",
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = authenticate_and_login(
                None,
                username=serializer.validated_data["username"],
                password=serializer.validated_data["password"],
            )
            tokens = create_jwt_pair(user)
            return Response(
                {**tokens, "user": UserMeSerializer(user).data},
                status=status.HTTP_200_OK,
            )
        except ValidationError as e:
            return Response(
                {"detail": str(e.message if hasattr(e, "message") else e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class TokenRefreshView(APIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = TokenRefreshSerializer

    @extend_schema(
        request=TokenRefreshSerializer,
        responses={200: dict, 401: dict},
        description="Refresh JWT access and refresh tokens using a valid refresh token.",
    )
    def post(self, request):
        serializer = TokenRefreshSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            tokens = refresh_jwt_pair(serializer.validated_data["refresh"])
            return Response(tokens, status=status.HTTP_200_OK)
        except AuthenticationFailed as exc:
            return Response(
                {"detail": str(exc.detail)},
                status=status.HTTP_401_UNAUTHORIZED,
            )


class SignUpView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [SignUpRateThrottle]
    serializer_class = SignUpSerializer

    @extend_schema(
        request=SignUpSerializer,
        responses={201: dict, 400: dict},
        description="Register a new user account. Moderator and HOD sign-up requests require Administrator approval.",
    )
    def post(self, request):
        serializer = SignUpSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        val = serializer.validated_data
        try:
            user, signup_req, requires_approval = register_user(
                username=val["username"],
                email=val["email"],
                password=val["password"],
                first_name=val["first_name"],
                last_name=val["last_name"],
                institution_id=val["institution_id"],
                role=val["role"],
                registration_number=val.get("registration_number", ""),
                phone_number=val.get("phone_number", ""),
                notes=val.get("notes", ""),
            )
        except ValidationError as e:
            detail = (
                " ".join(e.messages)
                if hasattr(e, "messages")
                else str(e.message if hasattr(e, "message") else e)
            )
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)

        if requires_approval:
            return Response(
                {
                    "requires_approval": True,
                    "request_status": signup_req.status,
                    "detail": (
                        f"Your {signup_req.requested_role} sign-up request has been submitted "
                        "and is pending Administrator approval."
                    ),
                    "signup_request": SignUpRequestSerializer(signup_req).data,
                },
                status=status.HTTP_201_CREATED,
            )

        login(request, user)
        data = dict(UserMeSerializer(user).data)
        data.update(create_jwt_pair(user))
        data["requires_approval"] = False
        data["request_status"] = signup_req.status
        return Response(data, status=status.HTTP_201_CREATED)


class SignUpRequestListView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = SignUpRequestSerializer

    @extend_schema(
        responses={200: SignUpRequestSerializer(many=True), 403: dict},
        description="List Moderator and HOD sign-up requests (Administrator access only).",
    )
    def get(self, request):
        if not can_approve_signup_requests(request.user):
            return Response(
                {"detail": "Only Administrators can review sign-up requests."},
                status=status.HTTP_403_FORBIDDEN,
            )

        qs = SignUpRequest.objects.select_related(
            "user", "institution", "reviewed_by"
        )
        if not request.user.is_superuser:
            admin_inst_ids = InstitutionMembership.objects.filter(
                user=request.user,
                role=Role.ADMIN,
                is_active=True,
            ).values_list("institution_id", flat=True)
            qs = qs.filter(institution_id__in=admin_inst_ids)

        status_filter = request.query_params.get("status")
        if status_filter and status_filter.upper() != "ALL":
            qs = qs.filter(status=status_filter.upper())

        return Response(
            SignUpRequestSerializer(qs, many=True).data, status=status.HTTP_200_OK
        )


class SignUpRequestApproveView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = SignUpReviewSerializer

    @extend_schema(
        request=SignUpReviewSerializer,
        responses={200: SignUpRequestSerializer, 400: dict, 403: dict, 404: dict},
        description="Approve a pending Moderator or HOD sign-up request (Administrator access only).",
    )
    def post(self, request, pk):
        if not can_approve_signup_requests(request.user):
            return Response(
                {"detail": "Only Administrators can approve sign-up requests."},
                status=status.HTTP_403_FORBIDDEN,
            )

        signup_req = (
            SignUpRequest.objects.select_related("user", "institution", "reviewed_by")
            .filter(id=pk)
            .first()
        )
        if not signup_req:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_approve_signup_requests(request.user, signup_req.institution):
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = SignUpReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assign_role = serializer.validated_data.get("assign_role")
        if assign_role in (Role.COORDINATOR, Role.ADMIN) and not is_strict_admin(
            request.user, signup_req.institution
        ):
            return Response(
                {"detail": "Only a System Administrator can approve users into Coordinator or Admin roles."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            updated = approve_signup_request(
                signup_req,
                request.user,
                review_notes=serializer.validated_data.get("review_notes", ""),
                assign_role=assign_role,
            )
            return Response(
                SignUpRequestSerializer(updated).data, status=status.HTTP_200_OK
            )
        except ValidationError as e:
            return Response(
                {"detail": str(e.message if hasattr(e, "message") else e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class SignUpRequestRejectView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = SignUpReviewSerializer

    @extend_schema(
        request=SignUpReviewSerializer,
        responses={200: SignUpRequestSerializer, 400: dict, 403: dict, 404: dict},
        description="Reject a pending Moderator or HOD sign-up request (Administrator access only).",
    )
    def post(self, request, pk):
        if not can_approve_signup_requests(request.user):
            return Response(
                {"detail": "Only Administrators can reject sign-up requests."},
                status=status.HTTP_403_FORBIDDEN,
            )

        signup_req = (
            SignUpRequest.objects.select_related("user", "institution", "reviewed_by")
            .filter(id=pk)
            .first()
        )
        if not signup_req:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_approve_signup_requests(request.user, signup_req.institution):
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = SignUpReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            updated = reject_signup_request(
                signup_req,
                request.user,
                review_notes=serializer.validated_data.get("review_notes", ""),
            )
            return Response(
                SignUpRequestSerializer(updated).data, status=status.HTTP_200_OK
            )
        except ValidationError as e:
            return Response(
                {"detail": str(e.message if hasattr(e, "message") else e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        request=None,
        responses={200: dict},
        description="Terminate current session.",
    )
    def post(self, request):
        logout_user(request)
        return Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)


class UserMeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = UserMeSerializer

    @extend_schema(
        responses={200: UserMeSerializer},
        description="Retrieve profile and institutional memberships of the authenticated user.",
    )
    def get(self, request):
        serializer = UserMeSerializer(request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)


class UserProfileView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = UserProfileSerializer

    @extend_schema(
        responses={200: UserProfileSerializer},
        description="Retrieve current user profile data.",
    )
    def get(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        return Response(UserProfileSerializer(profile).data, status=status.HTTP_200_OK)

    @extend_schema(
        request=UserProfileSerializer,
        responses={200: UserProfileSerializer},
        description="Update current user profile data (privileged fields ignored).",
    )
    def patch(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        serializer = UserProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        val = serializer.validated_data
        try:
            updated_profile = update_user_profile(
                user=request.user,
                phone_number=val.get("phone_number"),
                preferred_name=val.get("preferred_name"),
                first_name=val.get("first_name"),
                last_name=val.get("last_name"),
                email=val.get("email"),
            )
        except ValidationError as exc:
            return Response(
                {"detail": " ".join(exc.messages) if hasattr(exc, "messages") else str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        request.user.refresh_from_db()
        return Response(UserProfileSerializer(updated_profile).data, status=status.HTTP_200_OK)


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [PasswordResetRateThrottle]
    serializer_class = PasswordResetRequestSerializer

    @extend_schema(
        request=PasswordResetRequestSerializer,
        responses={200: dict},
        description="Request password reset email. Rate limited; does not leak user existence.",
    )
    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_password_reset(serializer.validated_data["email"])
        return Response(
            {"detail": "If the account exists, a password reset link has been sent."},
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [PasswordResetRateThrottle]
    serializer_class = PasswordResetConfirmSerializer

    @extend_schema(
        request=PasswordResetConfirmSerializer,
        responses={200: dict, 400: dict},
        description="Confirm password reset using token and UID, terminating prior sessions.",
    )
    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            confirm_password_reset(
                uidb64=serializer.validated_data["uid"],
                token=serializer.validated_data["token"],
                new_password=serializer.validated_data["new_password"],
            )
            return Response(
                {"detail": "Password has been successfully reset."},
                status=status.HTTP_200_OK,
            )
        except ValidationError as e:
            return Response(
                {"detail": str(e.message if hasattr(e, "message") else e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class StudentRecordDetailView(APIView):
    """
    Authoritative student record view demonstrating object-level authorization
    and strict multi-tenant isolation.
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        responses={200: dict, 403: dict, 404: dict},
        description="Retrieve student record for authorized users (returns 404 for other institutions).",
    )
    def get(self, request, student_id):
        student_membership = (
            InstitutionMembership.objects.filter(
                id=student_id,
                role=Role.STUDENT,
            )
            .select_related("institution", "user")
            .first()
        )

        if not student_membership:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        student_institution = student_membership.institution
        actor_in_institution = (
            request.user.is_superuser
            or InstitutionMembership.objects.filter(
                user=request.user,
                institution=student_institution,
                is_active=True,
            ).exists()
        )

        if not actor_in_institution:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_view_student_record(request.user, student_membership.user, student_institution):
            return Response(
                {"detail": "You do not have permission to view this student record."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            {
                "id": str(student_membership.id),
                "student_id": str(student_membership.user.id),
                "username": student_membership.user.username,
                "first_name": student_membership.user.first_name,
                "last_name": student_membership.user.last_name,
                "institution": {
                    "id": str(student_institution.id),
                    "name": student_institution.name,
                    "code": student_institution.code,
                },
            },
            status=status.HTTP_200_OK,
        )


class AdvisorAssignmentListView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AdvisorAssignmentSerializer

    @extend_schema(
        responses={200: AdvisorAssignmentSerializer(many=True)},
        description="List advisor assignments for authenticated user institutions.",
    )
    def get(self, request):
        user_institutions = InstitutionMembership.objects.filter(
            user=request.user,
            is_active=True,
        ).values_list("institution_id", flat=True)

        assignments = AdvisorAssignment.objects.filter(
            institution_id__in=user_institutions
        ).select_related("advisor__user", "student__user", "institution")
        serializer = AdvisorAssignmentSerializer(assignments, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @extend_schema(
        request=AdvisorAssignmentSerializer,
        responses={201: AdvisorAssignmentSerializer, 400: dict, 403: dict},
        description="Assign a faculty advisor to a student within the institution.",
    )
    def post(self, request):
        institution_id = request.data.get("institution")
        advisor_id = request.data.get("advisor")
        student_id = request.data.get("student")
        student_record_id = request.data.get("student_record")

        if not advisor_id or (not student_id and not student_record_id):
            return Response(
                {"detail": "Missing required fields."}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            institution = (
                Institution.objects.get(id=institution_id)
                if institution_id
                else _resolve_governance_institution(request)
            )
            if not institution:
                return Response({"detail": "Institution not found."}, status=status.HTTP_404_NOT_FOUND)
            advisor = InstitutionMembership.objects.get(id=advisor_id, institution=institution)
            if student_id:
                student = InstitutionMembership.objects.get(id=student_id, institution=institution)
            else:
                from academic_records.models import StudentRecord

                rec = StudentRecord.objects.get(id=student_record_id, institution=institution)
                student = InstitutionMembership.objects.get(
                    user=rec.student, institution=institution, role=Role.STUDENT
                )
        except Exception:
            return Response({"detail": "Record not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_assign_advisor(request.user, institution):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        try:
            replace_existing = bool(request.data.get("replace_existing", False))
            assignment = assign_advisor(
                institution, advisor, student, replace_existing=replace_existing
            )
            return Response(
                AdvisorAssignmentSerializer(assignment).data, status=status.HTTP_201_CREATED
            )
        except ValidationError as e:
            return Response(
                {"detail": str(e.message if hasattr(e, "message") else e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class AdvisorAssignmentDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = AdvisorAssignmentSerializer

    @extend_schema(
        responses={204: None, 403: dict, 404: dict},
        description="Deactivate/unassign a mentor-student relationship (HOD, Coordinator, or Admin).",
    )
    def delete(self, request, pk):
        assignment = AdvisorAssignment.objects.select_related("institution").filter(id=pk).first()
        if not assignment:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not request.user.is_superuser and not InstitutionMembership.objects.filter(
            user=request.user, institution=assignment.institution, is_active=True
        ).exists():
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_assign_advisor(request.user, assignment.institution):
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        assignment.is_active = False
        assignment.save(update_fields=["is_active"])
        return Response(status=status.HTTP_204_NO_CONTENT)


def _resolve_governance_institution(request) -> Institution | None:
    inst_id = (
        request.query_params.get("institution_id")
        or request.data.get("institution_id")
        or request.headers.get("X-Institution-ID")
    )
    if inst_id:
        return Institution.objects.filter(id=inst_id, is_active=True).first()
    mem = (
        InstitutionMembership.objects.filter(user=request.user, is_active=True)
        .select_related("institution")
        .first()
    )
    if mem:
        return mem.institution
    if request.user.is_superuser:
        return Institution.objects.filter(is_active=True).first()
    return None


class GovernanceUserListCreateView(APIView):
    """
    Lists institutional users grouped/enriched for Admin/Coordinator dashboard or HOD Mentor management,
    and creates new institutional user accounts respecting hierarchical governance boundaries.
    """

    permission_classes = [permissions.IsAuthenticated]
    mentors_only = False

    def _has_access(self, user, institution: Institution) -> bool:
        if self.mentors_only:
            return can_manage_mentors(user, institution)
        return can_approve_signup_requests(user, institution)

    def get(self, request):
        institution = _resolve_governance_institution(request)
        if not institution:
            return Response(
                {"detail": "Institution context not found."}, status=status.HTTP_404_NOT_FOUND
            )
        if not self._has_access(request.user, institution):
            return Response(
                {"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN
            )

        qs = InstitutionMembership.objects.filter(institution=institution)
        if self.mentors_only:
            qs = qs.filter(role__in=MENTOR_ROLES)
        else:
            role_filter = (request.query_params.get("role") or "").strip().upper()
            if role_filter:
                qs = qs.filter(role=role_filter)

        items = serialize_governance_memberships(qs)
        search = (request.query_params.get("search") or "").strip().lower()
        if search:
            items = [
                u
                for u in items
                if any(
                    search in (val or "").lower()
                    for val in (
                        u.get("username"),
                        u.get("first_name"),
                        u.get("last_name"),
                        f"{u.get('first_name', '')} {u.get('last_name', '')}",
                        u.get("preferred_name"),
                        u.get("email"),
                        u.get("registration_number"),
                        u.get("programme_code"),
                        u.get("programme_name"),
                    )
                )
            ]
        if self.mentors_only:
            return Response(items, status=status.HTTP_200_OK)

        return Response(
            {
                "institution": {
                    "id": str(institution.id),
                    "name": institution.name,
                    "code": institution.code,
                    "domain": institution.domain,
                },
                "coordinators": [u for u in items if u["role"] == Role.COORDINATOR],
                "faculty": [
                    u
                    for u in items
                    if u["role"] in (Role.HOD, Role.MENTOR, Role.ADVISOR, Role.MODERATOR)
                ],
                "students": [u for u in items if u["role"] == Role.STUDENT],
                "all_users": items,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        institution = _resolve_governance_institution(request)
        if not institution:
            return Response(
                {"detail": "Institution context not found."}, status=status.HTTP_404_NOT_FOUND
            )
        if not self._has_access(request.user, institution):
            return Response(
                {"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN
            )

        serializer = GovernanceUserCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        target_role = serializer.validated_data["role"].strip().upper()

        if self.mentors_only and target_role not in MENTOR_ROLES:
            return Response(
                {"detail": "HODs may only create Mentor / Faculty Advisor profiles."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if target_role in (Role.COORDINATOR, Role.ADMIN) and not is_strict_admin(
            request.user, institution
        ):
            return Response(
                {"detail": "Only a System Administrator can create Coordinator or Admin accounts."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            _, membership = create_institutional_user(
                institution=institution,
                **serializer.validated_data,
            )
            data = serialize_governance_memberships(
                InstitutionMembership.objects.filter(id=membership.id)
            )[0]
            return Response(data, status=status.HTTP_201_CREATED)
        except ValidationError as exc:
            return Response(
                {"detail": " ".join(exc.messages) if hasattr(exc, "messages") else str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class GovernanceUserDetailView(APIView):
    """
    Retrieve, update/promote/revoke, or delete an institutional user membership.
    Enforces strict coordinator-removal protection and HOD mentor-only boundaries.
    """

    permission_classes = [permissions.IsAuthenticated]
    mentors_only = False

    def _get_target(self, request, membership_id):
        target = (
            InstitutionMembership.objects.select_related("user", "institution")
            .filter(id=membership_id)
            .first()
        )
        if not target:
            return None
        if not request.user.is_superuser and not InstitutionMembership.objects.filter(
            user=request.user, institution=target.institution, is_active=True
        ).exists():
            return None
        return target

    def get(self, request, membership_id):
        target = self._get_target(request, membership_id)
        if not target:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        has_access = (
            can_manage_mentors(request.user, target.institution)
            if self.mentors_only
            else can_approve_signup_requests(request.user, target.institution)
        )
        if not has_access:
            return Response({"detail": "Permission denied."}, status=status.HTTP_403_FORBIDDEN)

        if self.mentors_only and target.role not in MENTOR_ROLES:
            return Response(
                {"detail": "HODs can only view Mentor / Faculty Advisor accounts."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            serialize_governance_user_detail(target),
            status=status.HTTP_200_OK,
        )

    def patch(self, request, membership_id):
        target = self._get_target(request, membership_id)
        if not target:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if self.mentors_only and target.role not in MENTOR_ROLES:
            return Response(
                {"detail": "HODs can only modify Mentor / Faculty Advisor accounts."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = GovernanceUserUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        new_role = serializer.validated_data.get("role")
        action = "deactivate" if serializer.validated_data.get("is_active") is False else "update"

        allowed, reason = can_modify_target_membership(
            request.user, target, action=action, new_role=new_role
        )
        if not allowed:
            return Response({"detail": reason}, status=status.HTTP_403_FORBIDDEN)

        try:
            updated = update_institutional_user(
                membership=target,
                **serializer.validated_data,
            )
            data = serialize_governance_memberships(
                InstitutionMembership.objects.filter(id=updated.id)
            )[0]
            return Response(data, status=status.HTTP_200_OK)
        except ValidationError as exc:
            return Response(
                {"detail": " ".join(exc.messages) if hasattr(exc, "messages") else str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

    def delete(self, request, membership_id):
        target = self._get_target(request, membership_id)
        if not target:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if self.mentors_only and target.role not in MENTOR_ROLES:
            return Response(
                {"detail": "HODs can only remove Mentor / Faculty Advisor accounts."},
                status=status.HTTP_403_FORBIDDEN,
            )

        allowed, reason = can_modify_target_membership(
            request.user, target, action="delete"
        )
        if not allowed:
            return Response({"detail": reason}, status=status.HTTP_403_FORBIDDEN)

        delete_institutional_user(target)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CurriculumManageTestStubView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        request=None,
        responses={200: dict, 403: dict, 404: dict},
        description="Stub endpoint testing curriculum management authorization.",
    )
    def post(self, request):
        institution_id = request.data.get("institution_id") or request.query_params.get(
            "institution_id"
        )
        if not institution_id:
            return Response(
                {"detail": "institution_id required."}, status=status.HTTP_400_BAD_REQUEST
            )

        try:
            institution = Institution.objects.get(id=institution_id)
        except (Institution.DoesNotExist, ValueError):
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)

        if not can_manage_curriculum(request.user, institution):
            return Response(
                {"detail": "Permission denied to manage curriculum for this institution."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            {"status": "Curriculum management authorized for institution."},
            status=status.HTTP_200_OK,
        )
