import re
from typing import Optional

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from accounts.models import (
    AdvisorAssignment,
    InstitutionMembership,
    Role,
    SignUpRequest,
    SignUpRequestStatus,
    UserProfile,
)
from accounts.validators import (
    validate_email_address,
    validate_person_name,
    validate_phone_number,
    validate_preferred_name,
    validate_registration_number,
    validate_username_identifier,
)
from institutions.models import Institution

# Every non-student role requires Admin or Coordinator approval before sign-in
APPROVAL_REQUIRED_SIGNUP_ROLES = {
    Role.ADVISOR,
    Role.MENTOR,
    Role.COORDINATOR,
    Role.HOD,
    Role.MODERATOR,
}
ALLOWED_SIGNUP_ROLES = {
    Role.STUDENT,
    Role.ADVISOR,
    Role.MENTOR,
    Role.COORDINATOR,
    Role.HOD,
    Role.MODERATOR,
}
MAX_STUDENTS_PER_MENTOR = 10
REGISTRATION_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$")


def invalidate_user_sessions(user: User) -> None:
    """
    Terminates all active Django sessions and revokes existing JWT tokens for the given user.
    """
    profile, created = UserProfile.objects.get_or_create(user=user)
    if not created:
        UserProfile.objects.filter(pk=profile.pk).update(token_version=F("token_version") + 1)

    for session in Session.objects.iterator():
        try:
            data = session.get_decoded()
            if str(data.get("_auth_user_id")) == str(user.pk):
                session.delete()
        except Exception:
            continue


def _resolve_user_by_identifier(identifier: str) -> Optional[User]:
    """
    Resolves a User from username, email, or student university registration_number.
    """
    ident = identifier.strip()
    if not ident:
        return None

    user = User.objects.filter(username=ident).first()
    if user:
        return user

    if "@" in ident:
        user = User.objects.filter(email__iexact=ident).first()
        if user:
            return user

    profile = (
        UserProfile.objects.select_related("user")
        .filter(registration_number__iexact=ident)
        .first()
    )
    if profile:
        return profile.user

    return User.objects.filter(username__iexact=ident).first()


def authenticate_and_login(request, username: str, password: str) -> User:
    """
    Authenticates user credentials and verifies active membership.
    Supports username, institutional email, and university registration ID.
    On success, starts a session; on failure, raises ValidationError.
    """
    ident = username.strip()
    user = authenticate(request, username=ident, password=password)
    if not user:
        matched_user = _resolve_user_by_identifier(ident)
        if matched_user:
            if matched_user.is_active:
                user = authenticate(request, username=matched_user.username, password=password)
            elif matched_user.check_password(password):
                pending_req = (
                    SignUpRequest.objects.filter(user=matched_user)
                    .order_by("-created_at")
                    .first()
                )
                if pending_req and pending_req.status == SignUpRequestStatus.PENDING:
                    raise ValidationError(
                        "Your account request is pending Administrator approval."
                    )
                if pending_req and pending_req.status == SignUpRequestStatus.REJECTED:
                    raise ValidationError(
                        "Your account request was declined by an Administrator."
                    )

    if not user or not user.is_active:
        raise ValidationError("Invalid credentials.")

    if not user.is_superuser:
        has_active_membership = InstitutionMembership.objects.filter(
            user=user,
            is_active=True,
        ).exists()
        if not has_active_membership:
            pending_req = (
                SignUpRequest.objects.filter(user=user)
                .order_by("-created_at")
                .first()
            )
            if pending_req and pending_req.status == SignUpRequestStatus.PENDING:
                raise ValidationError(
                    "Your account request is pending Administrator approval."
                )
            raise ValidationError("User has no active institutional membership.")

    if request is not None:
        login(request, user)
    return user


def logout_user(request) -> None:
    """
    Logs out the current session and revokes active JWTs for the authenticated user.
    """
    user = getattr(request, "user", None)
    if user and getattr(user, "is_authenticated", False):
        profile, created = UserProfile.objects.get_or_create(user=user)
        if not created:
            UserProfile.objects.filter(pk=profile.pk).update(
                token_version=F("token_version") + 1
            )
    logout(request)


def request_password_reset(email: str) -> None:
    """
    Initiates a password reset for the specified email.
    Always succeeds without error to prevent user enumeration.
    """
    users = User.objects.filter(email__iexact=email.strip(), is_active=True)
    for user in users:
        token = default_token_generator.make_token(user)
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        send_mail(
            subject="Password Reset Request - Academic Advisor System",
            message=f"Use token {token} and UID {uid} to reset your password.",
            from_email="noreply@degreeplanning.local",
            recipient_list=[user.email],
            fail_silently=True,
        )


def confirm_password_reset(uidb64: str, token: str, new_password: str) -> None:
    """
    Validates token and updates user password, terminating all prior sessions.
    """
    try:
        uid = force_str(urlsafe_base64_decode(uidb64))
        user = User.objects.get(pk=uid)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        raise ValidationError("Invalid password reset token.")

    if not default_token_generator.check_token(user, token):
        raise ValidationError("Invalid or expired password reset token.")

    validate_password(new_password, user=user)
    user.set_password(new_password)
    user.save()
    invalidate_user_sessions(user)


@transaction.atomic
def update_user_profile(
    user: User,
    phone_number: Optional[str] = None,
    preferred_name: Optional[str] = None,
    first_name: Optional[str] = None,
    last_name: Optional[str] = None,
    email: Optional[str] = None,
) -> UserProfile:
    """
    Updates profile fields for a user atomically. Ignores any privileged attributes.
    """
    profile, _ = UserProfile.objects.get_or_create(user=user)
    if phone_number is not None:
        profile.phone_number = validate_phone_number(phone_number)
    if preferred_name is not None:
        profile.preferred_name = validate_preferred_name(preferred_name)
    profile.save()

    user_updated_fields = []
    if first_name is not None:
        user.first_name = validate_person_name(first_name, "First name")
        user_updated_fields.append("first_name")
    if last_name is not None:
        user.last_name = validate_person_name(last_name, "Last name")
        user_updated_fields.append("last_name")
    if email is not None:
        clean_email = validate_email_address(email)
        if User.objects.filter(email__iexact=clean_email).exclude(pk=user.pk).exists():
            raise ValidationError("An account with this institutional email already exists.")
        user.email = clean_email
        user_updated_fields.append("email")
    if user_updated_fields:
        user.save(update_fields=user_updated_fields)

    return profile


def set_user_active_status(user: User, is_active: bool) -> None:
    """
    Activates or deactivates a user account.
    Deactivation immediately terminates all active user sessions.
    """
    user.is_active = is_active
    user.save(update_fields=["is_active"])
    if not is_active:
        InstitutionMembership.objects.filter(user=user).update(is_active=False)
        invalidate_user_sessions(user)


def set_membership_active_status(membership: InstitutionMembership, is_active: bool) -> None:
    """
    Updates membership status and revokes user sessions if no active memberships remain.
    """
    membership.is_active = is_active
    membership.save(update_fields=["is_active"])
    if not is_active:
        user = membership.user
        if (
            not user.is_superuser
            and not InstitutionMembership.objects.filter(user=user, is_active=True).exists()
        ):
            invalidate_user_sessions(user)


def assign_advisor(
    institution: Institution,
    advisor_membership: InstitutionMembership,
    student_membership: InstitutionMembership,
    replace_existing: bool = False,
) -> AdvisorAssignment:
    """
    Creates an advising / mentoring relationship within the specified institution.
    Enforces a strict maximum of 10 active students per mentor.
    """
    if advisor_membership.institution_id != institution.id:
        raise ValidationError("Mentor does not belong to the institution.")
    if student_membership.institution_id != institution.id:
        raise ValidationError("Student does not belong to the institution.")
    if advisor_membership.role not in [Role.ADVISOR, Role.MENTOR]:
        raise ValidationError("Assigned mentor must have MENTOR or ADVISOR role.")
    if not advisor_membership.is_active:
        raise ValidationError("Assigned mentor account must be active.")
    if student_membership.role != Role.STUDENT:
        raise ValidationError("Assigned student must have STUDENT role.")
    if advisor_membership.user_id == student_membership.user_id:
        raise ValidationError("Cannot assign mentor to themselves.")

    active_count = (
        AdvisorAssignment.objects.filter(
            institution=institution,
            advisor=advisor_membership,
            is_active=True,
        )
        .exclude(student=student_membership)
        .count()
    )
    if active_count >= MAX_STUDENTS_PER_MENTOR:
        raise ValidationError(
            f"Mentor limit reached: a mentor can be assigned at most {MAX_STUDENTS_PER_MENTOR} active students."
        )

    if replace_existing:
        AdvisorAssignment.objects.filter(
            institution=institution,
            student=student_membership,
            is_active=True,
        ).exclude(advisor=advisor_membership).update(is_active=False)

    assignment, _ = AdvisorAssignment.objects.update_or_create(
        institution=institution,
        advisor=advisor_membership,
        student=student_membership,
        defaults={"is_active": True},
    )
    return assignment


@transaction.atomic
def register_user(
    *,
    username: str,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    institution_id,
    role: str = Role.STUDENT,
    registration_number: str = "",
    phone_number: str = "",
    notes: str = "",
) -> tuple[User, SignUpRequest, bool]:
    """
    Registers a new institutional user account.
    - Students (and non-approval staff roles) are activated immediately.
    - Moderators and HODs require Administrator approval (created as PENDING & inactive).
    - Self-registration as ADMIN is strictly rejected.
    """
    clean_username = username.strip()
    clean_email = email.strip().lower()
    clean_first = first_name.strip()
    clean_last = last_name.strip()
    clean_role = role.strip().upper()
    clean_reg = registration_number.strip().upper()

    if clean_role == Role.ADMIN:
        raise ValidationError("Administrator accounts cannot be created via public sign-up.")

    if clean_role not in ALLOWED_SIGNUP_ROLES:
        raise ValidationError("Selected institutional role is invalid.")

    institution = Institution.objects.filter(id=institution_id, is_active=True).first()
    if not institution:
        raise ValidationError("Selected institution was not found or is inactive.")

    if User.objects.filter(username__iexact=clean_username).exists():
        raise ValidationError("An account with this username already exists.")

    if User.objects.filter(email__iexact=clean_email).exists():
        raise ValidationError("An account with this email already exists.")

    if clean_reg:
        if not REGISTRATION_ID_PATTERN.match(clean_reg):
            raise ValidationError(
                "Registration ID must be 3-64 characters (letters, numbers, hyphens, or underscores)."
            )
        if UserProfile.objects.filter(registration_number__iexact=clean_reg).exists():
            raise ValidationError("This university registration ID is already registered.")

    temp_user = User(
        username=clean_username,
        email=clean_email,
        first_name=clean_first,
        last_name=clean_last,
    )
    validate_password(password, user=temp_user)

    requires_approval = clean_role in APPROVAL_REQUIRED_SIGNUP_ROLES
    user = User.objects.create_user(
        username=clean_username,
        email=clean_email,
        password=password,
        first_name=clean_first,
        last_name=clean_last,
        is_active=not requires_approval,
    )

    InstitutionMembership.objects.create(
        user=user,
        institution=institution,
        role=clean_role,
        is_active=not requires_approval,
    )

    profile = UserProfile.objects.create(
        user=user,
        phone_number=phone_number.strip(),
        preferred_name=f"{clean_first} {clean_last}".strip(),
        registration_number=clean_reg,
    )
    if not profile.registration_number:
        profile.get_or_generate_registration_number()

    signup_req = SignUpRequest.objects.create(
        institution=institution,
        user=user,
        requested_role=clean_role,
        status=(
            SignUpRequestStatus.PENDING
            if requires_approval
            else SignUpRequestStatus.APPROVED
        ),
        registration_number=profile.registration_number,
        notes=notes.strip(),
    )

    if clean_role == Role.STUDENT:
        try:
            from academic_records.models import AcademicTerm, StudentRecord, StudentRecordStatus
            from curriculum.models import CurriculumStatus, CurriculumVersion

            published_cv = (
                CurriculumVersion.objects.filter(
                    institution=institution, status=CurriculumStatus.PUBLISHED
                )
                .select_related("programme")
                .first()
            )
            active_term = AcademicTerm.objects.filter(
                institution=institution, is_active=True
            ).first() or AcademicTerm.objects.filter(institution=institution).first()
            if published_cv and active_term:
                StudentRecord.objects.get_or_create(
                    institution=institution,
                    student=user,
                    programme=published_cv.programme,
                    defaults={
                        "pinned_curriculum": published_cv,
                        "enrollment_term": active_term,
                        "status": StudentRecordStatus.ACTIVE,
                    },
                )
        except Exception:
            pass

    return user, signup_req, requires_approval


@transaction.atomic
def approve_signup_request(
    signup_request: SignUpRequest,
    admin_user: User,
    review_notes: str = "",
    assign_role: Optional[str] = None,
) -> SignUpRequest:
    """
    Approves a pending non-student sign-up request, activating the user and membership.
    Admins/Coordinators may approve them directly as Mentor/Faculty or promote to HOD.
    """
    if signup_request.status != SignUpRequestStatus.PENDING:
        raise ValidationError(
            f"Sign-up request has already been {signup_request.status.lower()}."
        )

    target_role = (assign_role or signup_request.requested_role).strip().upper()
    if target_role == Role.ADMIN:
        raise ValidationError("Cannot approve a sign-up request into ADMIN role.")

    user = signup_request.user
    user.is_active = True
    user.save(update_fields=["is_active"])

    existing_mem = InstitutionMembership.objects.filter(
        user=user,
        institution=signup_request.institution,
        role=signup_request.requested_role,
    ).first()
    if existing_mem and existing_mem.role != target_role:
        existing_mem.role = target_role
        existing_mem.is_active = True
        existing_mem.save(update_fields=["role", "is_active"])
    else:
        membership, created = InstitutionMembership.objects.get_or_create(
            user=user,
            institution=signup_request.institution,
            role=target_role,
            defaults={"is_active": True},
        )
        if not created and not membership.is_active:
            membership.is_active = True
            membership.save(update_fields=["is_active"])

    signup_request.status = SignUpRequestStatus.APPROVED
    signup_request.reviewed_by = admin_user
    signup_request.reviewed_at = timezone.now()
    signup_request.review_notes = review_notes.strip()
    signup_request.save(
        update_fields=["status", "reviewed_by", "reviewed_at", "review_notes", "updated_at"]
    )
    return signup_request


@transaction.atomic
def reject_signup_request(
    signup_request: SignUpRequest, admin_user: User, review_notes: str = ""
) -> SignUpRequest:
    """
    Rejects a pending sign-up request, keeping the account inactive.
    """
    if signup_request.status != SignUpRequestStatus.PENDING:
        raise ValidationError(
            f"Sign-up request has already been {signup_request.status.lower()}."
        )

    InstitutionMembership.objects.filter(
        user=signup_request.user,
        institution=signup_request.institution,
        role=signup_request.requested_role,
    ).update(is_active=False)

    signup_request.status = SignUpRequestStatus.REJECTED
    signup_request.reviewed_by = admin_user
    signup_request.reviewed_at = timezone.now()
    signup_request.review_notes = review_notes.strip()
    signup_request.save(
        update_fields=["status", "reviewed_by", "reviewed_at", "review_notes", "updated_at"]
    )
    return signup_request


@transaction.atomic
def create_institutional_user(
    *,
    institution: Institution,
    username: str,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    role: str,
    phone_number: str = "",
    preferred_name: str = "",
    registration_number: str = "",
    is_active: bool = True,
) -> tuple[User, InstitutionMembership]:
    """
    Creates an institutional user account directly from Admin/Coordinator/HOD controls.
    """
    clean_username = validate_username_identifier(username)
    clean_email = validate_email_address(email)
    clean_first = validate_person_name(first_name, "First name")
    clean_last = validate_person_name(last_name, "Last name")
    clean_pref = validate_preferred_name(preferred_name) if preferred_name else f"{clean_first} {clean_last}".strip()
    clean_phone = validate_phone_number(phone_number)
    clean_reg = validate_registration_number(registration_number).upper()
    clean_role = role.strip().upper()

    if clean_role not in {
        Role.COORDINATOR,
        Role.HOD,
        Role.MENTOR,
        Role.ADVISOR,
        Role.MODERATOR,
        Role.STUDENT,
    }:
        raise ValidationError("Invalid institutional role specified.")

    if User.objects.filter(username__iexact=clean_username).exists():
        raise ValidationError("An account with this username already exists.")
    if User.objects.filter(email__iexact=clean_email).exists():
        raise ValidationError("An account with this institutional email already exists.")
    if clean_reg and UserProfile.objects.filter(registration_number__iexact=clean_reg).exists():
        raise ValidationError("This registration number is already in use.")

    temp_user = User(username=clean_username, email=clean_email, first_name=clean_first, last_name=clean_last)
    validate_password(password, user=temp_user)

    user = User.objects.create_user(
        username=clean_username,
        email=clean_email,
        password=password,
        first_name=clean_first,
        last_name=clean_last,
        is_staff=clean_role in [Role.COORDINATOR, Role.HOD, Role.MODERATOR, Role.ADVISOR, Role.MENTOR],
        is_active=is_active,
    )
    membership = InstitutionMembership.objects.create(
        institution=institution,
        user=user,
        role=clean_role,
        is_active=is_active,
    )
    profile = UserProfile.objects.create(
        user=user,
        phone_number=clean_phone,
        preferred_name=clean_pref,
        registration_number=clean_reg,
    )
    if not profile.registration_number:
        profile.get_or_generate_registration_number()

    if clean_role == Role.STUDENT:
        from academic_records.models import AcademicTerm, StudentRecord, StudentRecordStatus
        from curriculum.models import CurriculumStatus, CurriculumVersion

        published_cv = (
            CurriculumVersion.objects.filter(
                institution=institution, status=CurriculumStatus.PUBLISHED
            )
            .select_related("programme")
            .first()
        )
        active_term = AcademicTerm.objects.filter(
            institution=institution, is_active=True
        ).first() or AcademicTerm.objects.filter(institution=institution).first()
        if published_cv and active_term:
            StudentRecord.objects.get_or_create(
                institution=institution,
                student=user,
                programme=published_cv.programme,
                defaults={
                    "pinned_curriculum": published_cv,
                    "enrollment_term": active_term,
                    "status": StudentRecordStatus.ACTIVE,
                },
            )

    return user, membership


@transaction.atomic
def update_institutional_user(
    *,
    membership: InstitutionMembership,
    first_name: Optional[str] = None,
    last_name: Optional[str] = None,
    preferred_name: Optional[str] = None,
    email: Optional[str] = None,
    phone_number: Optional[str] = None,
    registration_number: Optional[str] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> InstitutionMembership:
    """
    Updates profile details, role promotion/demotion, or active status (revoke/restore).
    """
    user = membership.user
    profile, _ = UserProfile.objects.get_or_create(user=user)

    user_fields = []
    if first_name is not None:
        user.first_name = validate_person_name(first_name, "First name")
        user_fields.append("first_name")
    if last_name is not None:
        user.last_name = validate_person_name(last_name, "Last name")
        user_fields.append("last_name")
    if email is not None:
        clean_email = validate_email_address(email)
        if User.objects.filter(email__iexact=clean_email).exclude(pk=user.pk).exists():
            raise ValidationError("An account with this institutional email already exists.")
        user.email = clean_email
        user_fields.append("email")
    if is_active is not None:
        user.is_active = is_active
        user_fields.append("is_active")
    if user_fields:
        user.save(update_fields=user_fields)

    if preferred_name is not None:
        profile.preferred_name = validate_preferred_name(preferred_name)
    if phone_number is not None:
        profile.phone_number = validate_phone_number(phone_number)
    if registration_number is not None:
        clean_reg = validate_registration_number(registration_number).upper()
        if (
            clean_reg
            and UserProfile.objects.filter(registration_number__iexact=clean_reg)
            .exclude(pk=profile.pk)
            .exists()
        ):
            raise ValidationError("This registration number is already assigned to another account.")
        profile.registration_number = clean_reg
    profile.save()

    mem_fields = []
    if role is not None and role.strip().upper() != membership.role:
        clean_role = role.strip().upper()
        if clean_role not in {
            Role.COORDINATOR,
            Role.HOD,
            Role.MENTOR,
            Role.ADVISOR,
            Role.MODERATOR,
            Role.STUDENT,
        }:
            raise ValidationError("Invalid role transition.")
        membership.role = clean_role
        mem_fields.append("role")
    if is_active is not None and is_active != membership.is_active:
        membership.is_active = is_active
        mem_fields.append("is_active")
    if mem_fields:
        membership.save(update_fields=mem_fields)

    if is_active is False:
        invalidate_user_sessions(user)

    return membership


@transaction.atomic
def delete_institutional_user(membership: InstitutionMembership) -> None:
    """
    Removes an institutional user membership and user account safely.
    """
    user = membership.user
    invalidate_user_sessions(user)
    other_memberships = InstitutionMembership.objects.filter(user=user).exclude(pk=membership.pk).exists()
    membership.delete()
    if not other_memberships and not user.is_superuser:
        user.delete()
