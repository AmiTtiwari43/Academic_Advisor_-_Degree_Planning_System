from django.contrib.auth.models import User
from rest_framework import permissions

from accounts.models import AdvisorAssignment, InstitutionMembership, Role
from institutions.models import Institution

# Unified RBAC Role Groupings: Moderator, Mentor, Student
MODERATOR_ROLES = [Role.COORDINATOR, Role.HOD, Role.ADMIN, Role.MODERATOR]
ADMIN_MODERATOR_ROLES = [Role.ADMIN, Role.MODERATOR]
MENTOR_ROLES = [Role.ADVISOR, Role.MENTOR]
STUDENT_ROLES = [Role.STUDENT]


def is_admin_or_moderator(
    actor_user: User, institution: Institution | None = None
) -> bool:
    """
    Determines if actor_user holds ADMIN or MODERATOR authority (or superuser).
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    if institution is not None:
        roles = get_user_roles_for_institution(actor_user, institution)
        return any(r in roles for r in ADMIN_MODERATOR_ROLES)
    return InstitutionMembership.objects.filter(
        user=actor_user,
        role__in=ADMIN_MODERATOR_ROLES,
        is_active=True,
    ).exists()


def get_user_roles_for_institution(user: User, institution: Institution) -> list[str]:
    """
    Returns active roles for a user within a specific institution.
    """
    if not user.is_authenticated:
        return []
    return list(
        InstitutionMembership.objects.filter(
            user=user,
            institution=institution,
            is_active=True,
        ).values_list("role", flat=True)
    )


def can_view_student_record(
    actor_user: User,
    student_user: User,
    institution: Institution,
) -> bool:
    """
    Determines if actor_user has permission to view student_user's academic record
    in the context of institution.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False

    if actor_user.is_superuser:
        return True

    roles = get_user_roles_for_institution(actor_user, institution)
    if not roles:
        return False

    # Moderators (Coordinators, HODs, Admins) can view any student in their institution
    if any(r in roles for r in MODERATOR_ROLES):
        return True

    # Student viewing own record
    if actor_user.id == student_user.id:
        return any(r in roles for r in STUDENT_ROLES)

    # Faculty advisor / Mentor viewing assigned advisee
    if any(r in roles for r in MENTOR_ROLES):
        advisor_membership = InstitutionMembership.objects.filter(
            user=actor_user,
            institution=institution,
            role__in=MENTOR_ROLES,
            is_active=True,
        ).first()

        student_membership = InstitutionMembership.objects.filter(
            user=student_user,
            institution=institution,
            role__in=STUDENT_ROLES,
            is_active=True,
        ).first()

        if advisor_membership and student_membership:
            return AdvisorAssignment.objects.filter(
                institution=institution,
                advisor=advisor_membership,
                student=student_membership,
                is_active=True,
            ).exists()

    return False


def can_manage_curriculum(actor_user: User, institution: Institution) -> bool:
    """
    Determines if actor_user can build, edit, or publish curriculum for the given institution.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    roles = get_user_roles_for_institution(actor_user, institution)
    return any(r in roles for r in MODERATOR_ROLES)


def can_assign_advisor(actor_user: User, institution: Institution) -> bool:
    """
    Determines if actor_user can assign advisors to students in the institution.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    roles = get_user_roles_for_institution(actor_user, institution)
    return any(r in roles for r in MODERATOR_ROLES)


def can_manage_institution(actor_user: User, institution: Institution) -> bool:
    """
    Determines if actor_user has administrative privileges for the institution.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    roles = get_user_roles_for_institution(actor_user, institution)
    return any(r in roles for r in [Role.ADMIN, Role.MODERATOR])


def is_system_admin(actor_user: User) -> bool:
    """
    Determines if actor_user is a system-wide administrator.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    return InstitutionMembership.objects.filter(
        user=actor_user,
        role__in=[Role.ADMIN, Role.MODERATOR],
        is_active=True,
    ).exists()


def is_strict_admin(
    actor_user: User, institution: Institution | None = None
) -> bool:
    """
    True only for Django superusers or holders of an active Role.ADMIN membership.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    qs = InstitutionMembership.objects.filter(
        user=actor_user,
        role=Role.ADMIN,
        is_active=True,
    )
    if institution is not None:
        qs = qs.filter(institution=institution)
    return qs.exists()


def can_approve_signup_requests(
    actor_user: User, institution: Institution | None = None
) -> bool:
    """
    Admins and Coordinators can approve/reject non-student sign-up requests
    and grant/revoke HOD & Mentor permissions.
    (Coordinators cannot remove or demote other Coordinators.)
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    qs = InstitutionMembership.objects.filter(
        user=actor_user,
        role__in=[Role.ADMIN, Role.COORDINATOR],
        is_active=True,
    )
    if institution is not None:
        qs = qs.filter(institution=institution)
    return qs.exists()


def can_manage_mentors(
    actor_user: User, institution: Institution | None = None
) -> bool:
    """
    HODs, Coordinators, and Admins can manage Mentors/Advisors and assign them to students.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False
    if actor_user.is_superuser:
        return True
    qs = InstitutionMembership.objects.filter(
        user=actor_user,
        role__in=[Role.ADMIN, Role.COORDINATOR, Role.HOD],
        is_active=True,
    )
    if institution is not None:
        qs = qs.filter(institution=institution)
    return qs.exists()


def can_modify_target_membership(
    actor_user: User,
    target_membership: InstitutionMembership,
    *,
    action: str = "update",
    new_role: str | None = None,
) -> tuple[bool, str]:
    """
    Enforces hierarchical governance CRUD permissions:
    - ADMIN / superuser: CRUD on every profile except deleting/deactivating self.
    - COORDINATOR: Admin-equivalent CRUD on HOD, MENTOR, ADVISOR, MODERATOR, STUDENT,
      EXCEPT cannot delete, deactivate, or modify COORDINATOR or ADMIN accounts,
      and cannot grant COORDINATOR/ADMIN roles.
    - HOD: CRUD strictly on MENTOR / ADVISOR faculty accounts within the institution.
    """
    if not actor_user.is_authenticated or not actor_user.is_active:
        return False, "Authentication required."

    inst = target_membership.institution
    if target_membership.user_id == actor_user.id and action in ("delete", "deactivate"):
        return False, "You cannot remove or deactivate your own active account."

    if target_membership.role == Role.ADMIN or target_membership.user.is_superuser:
        if not actor_user.is_superuser:
            return False, "Only a superuser can modify or remove System Administrator accounts."

    if is_strict_admin(actor_user, inst):
        if new_role == Role.ADMIN and not actor_user.is_superuser:
            return False, "Only a superuser can grant the System Administrator role."
        return True, ""

    actor_roles = get_user_roles_for_institution(actor_user, inst)

    if Role.COORDINATOR in actor_roles:
        if target_membership.role in (Role.COORDINATOR, Role.ADMIN):
            return (
                False,
                "Coordinators cannot edit, deactivate, or remove Coordinator or Administrator accounts.",
            )
        if new_role in (Role.COORDINATOR, Role.ADMIN):
            return (
                False,
                "Only an Administrator can promote or assign Coordinator or Administrator roles.",
            )
        return True, ""

    if Role.HOD in actor_roles:
        if target_membership.role not in MENTOR_ROLES:
            return False, "HODs can only manage Mentor / Faculty Advisor profiles."
        if new_role is not None and new_role not in MENTOR_ROLES:
            return False, "HODs cannot promote users to HOD, Coordinator, or Admin roles."
        return True, ""

    return False, "You do not have permission to manage institutional user profiles."


class IsAuthenticatedAndActive(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_active)


class IsSystemAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return is_system_admin(request.user)


class CanManageInstitution(permissions.BasePermission):
    def has_permission(self, request, view):
        institution = getattr(view, "institution", None)
        if not institution:
            institution_id = (
                view.kwargs.get("institution_id")
                or request.query_params.get("institution_id")
                or request.data.get("institution_id")
            )
            if institution_id:
                try:
                    institution = Institution.objects.get(id=institution_id)
                except (Institution.DoesNotExist, ValueError):
                    return False
        if not institution:
            return is_system_admin(request.user)
        return can_manage_institution(request.user, institution)


class CanManageCurriculum(permissions.BasePermission):
    def has_permission(self, request, view):
        institution = getattr(view, "institution", None)
        if not institution:
            institution_id = (
                view.kwargs.get("institution_id")
                or request.query_params.get("institution_id")
                or request.data.get("institution_id")
            )
            if institution_id:
                try:
                    institution = Institution.objects.get(id=institution_id)
                except (Institution.DoesNotExist, ValueError):
                    return False
        if not institution:
            return False
        return can_manage_curriculum(request.user, institution)


class CanAssignAdvisor(permissions.BasePermission):
    def has_permission(self, request, view):
        institution = getattr(view, "institution", None)
        if not institution:
            institution_id = (
                view.kwargs.get("institution_id")
                or request.query_params.get("institution_id")
                or request.data.get("institution_id")
            )
            if institution_id:
                try:
                    institution = Institution.objects.get(id=institution_id)
                except (Institution.DoesNotExist, ValueError):
                    return False
        if not institution:
            return False
        return can_assign_advisor(request.user, institution)
