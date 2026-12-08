import uuid
from typing import Any, Dict, Optional

from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied

from academic_records.models import (
    StudentRecord,
    TranscriptEntry,
    TranscriptEntryStatus,
    VerificationStatus,
)
from accounts.models import (
    AdvisorAssignment,
    InstitutionMembership,
    Role,
    SignUpRequest,
    SignUpRequestStatus,
)
from accounts.serializers import _analyze_student_backlogs
from advising.models import CurriculumRectification
from career_mapping.models import StudentCareerPreference
from curriculum.models import (
    Course,
    CurriculumStatus,
    CurriculumVersion,
    PrerequisiteRule,
    Programme,
)
from degree_audit.services.audit_service import run_degree_audit
from institutions.models import Institution
from planning.models import Plan, PlanStatus


def get_authorized_context(
    user: Any,
    institution: Institution,
    student_record_id: Optional[str | uuid.UUID] = None,
) -> Dict[str, Any]:
    """
    Retrieves academic context strictly scoped to the requesting user's authorization.
    CRITICAL: Permission filtering is enforced BEFORE any records are accessed.
    """
    membership = user.institution_memberships.filter(
        institution=institution,
        is_active=True,
    ).first()

    if not membership:
        if getattr(user, "is_superuser", False):
            user_role = Role.ADMIN
        else:
            raise PermissionDenied("User is not an active member of this institution.")
    else:
        user_role = membership.role

    # 1. Resolve authorized StudentRecord
    target_student_rec: Optional[StudentRecord] = None

    if user_role == Role.STUDENT:
        # A student may ONLY query their own record
        target_student_rec = StudentRecord.objects.filter(
            institution=institution,
            student=user,
        ).select_related("programme", "pinned_curriculum", "enrollment_term").first()

        if student_record_id:
            # If explicit ID passed, verify ownership
            if not target_student_rec or str(target_student_rec.id) != str(student_record_id):
                raise PermissionDenied("Students may not access records of other students.")

    elif user_role in (Role.ADVISOR, Role.MENTOR):
        if student_record_id:
            target_student_rec = get_object_or_404(
                StudentRecord,
                id=student_record_id,
                institution=institution,
            )
            # Check assignment
            is_assigned = AdvisorAssignment.objects.filter(
                institution=institution,
                advisor__user=user,
                student__user=target_student_rec.student,
                is_active=True,
            ).exists()
            if not is_assigned:
                raise PermissionDenied("Advisor is not assigned to this student.")

    elif user_role in (Role.COORDINATOR, Role.ADMIN, Role.HOD, Role.MODERATOR):
        if student_record_id:
            target_student_rec = get_object_or_404(
                StudentRecord,
                id=student_record_id,
                institution=institution,
            )

    # 2. Extract grounded curriculum and student state
    context_data: Dict[str, Any] = {
        "institution_code": institution.code,
        "institution_name": institution.name,
        "user_role": user_role,
        "actor_username": user.username,
        "student_record": None,
        "assigned_advisor": None,
        "pinned_curriculum": None,
        "degree_audit": None,
        "completed_courses": [],
        "in_progress_courses": [],
        "failed_courses": [],
        "withdrawn_courses": [],
        "degree_plans": [],
        "career_preferences": [],
        "catalog_courses": [],
        "prerequisite_rules": [],
        "role_overview": {},
    }

    # 2B. Populate role-scoped operational context when non-student roles query without a specific student record
    if user_role in (Role.ADVISOR, Role.MENTOR):
        assigned_student_uids = list(
            AdvisorAssignment.objects.filter(
                institution=institution,
                advisor__user=user,
                is_active=True,
            ).values_list("student__user_id", flat=True)
        )
        assigned_recs = list(
            StudentRecord.objects.filter(
                institution=institution,
                student_id__in=assigned_student_uids,
            )
            .select_related("student", "student__profile", "programme", "risk_profile")
            .prefetch_related("transcript_entries__course", "transcript_entries__term")
        )
        advisees_summary = []
        for rec in assigned_recs:
            prof = getattr(rec.student, "profile", None)
            active_bl, _ = _analyze_student_backlogs(list(rec.transcript_entries.all()))
            rp = getattr(rec, "risk_profile", None)
            advisees_summary.append({
                "student_record_id": str(rec.id),
                "username": rec.student.username,
                "name": rec.student.get_full_name() or rec.student.username,
                "registration_number": prof.registration_number if prof else "",
                "programme_code": rec.programme.code if rec.programme else "",
                "cgpa": float(rec.cached_cgpa),
                "earned_credits": float(rec.cached_total_credits),
                "backlogs_count": len(active_bl),
                "backlog_courses": [b["course_code"] for b in active_bl],
                "risk_level": rp.overall_risk_level if rp else "LOW",
            })
        pending_plans = list(
            Plan.objects.filter(
                institution=institution,
                student_record__student_id__in=assigned_student_uids,
                status__in=[PlanStatus.SUBMITTED, PlanStatus.RESUBMITTED, PlanStatus.UNDER_REVIEW],
            ).select_related("student_record__student")
        )
        context_data["role_overview"] = {
            "assigned_students_count": len(advisees_summary),
            "mentor_capacity_max": 10,
            "assigned_students": advisees_summary,
            "pending_review_plans": [
                {
                    "plan_name": p.name,
                    "status": p.status,
                    "student_name": p.student_record.student.get_full_name() or p.student_record.student.username,
                }
                for p in pending_plans
            ],
        }

    elif user_role in (Role.HOD, Role.COORDINATOR, Role.ADMIN, Role.MODERATOR):
        active_memberships = list(
            InstitutionMembership.objects.filter(
                institution=institution, is_active=True
            ).select_related("user")
        )
        role_counts = {
            "coordinators": sum(1 for m in active_memberships if m.role == Role.COORDINATOR),
            "hods": sum(1 for m in active_memberships if m.role == Role.HOD),
            "mentors": sum(1 for m in active_memberships if m.role in (Role.MENTOR, Role.ADVISOR)),
            "students": sum(1 for m in active_memberships if m.role == Role.STUDENT),
        }
        mentor_mems = [m for m in active_memberships if m.role in (Role.MENTOR, Role.ADVISOR)]
        assignments = list(
            AdvisorAssignment.objects.filter(
                institution=institution, is_active=True
            ).select_related("advisor__user", "student__user")
        )
        assigned_counts_by_mentor: dict = {}
        assigned_student_ids = set()
        for aa in assignments:
            assigned_counts_by_mentor[aa.advisor_id] = assigned_counts_by_mentor.get(aa.advisor_id, 0) + 1
            assigned_student_ids.add(aa.student_id)

        faculty_loads = [
            {
                "username": m.user.username,
                "name": m.user.get_full_name() or m.user.username,
                "role": m.role,
                "assigned_students_count": assigned_counts_by_mentor.get(m.id, 0),
                "capacity_max": 10,
            }
            for m in mentor_mems
        ]

        all_stu_recs = list(
            StudentRecord.objects.filter(institution=institution)
            .select_related("student", "student__profile", "programme", "risk_profile")
            .prefetch_related("transcript_entries__course", "transcript_entries__term")
        )
        flagged_students = []
        avg_cgpa = 0.0
        if all_stu_recs:
            avg_cgpa = round(
                sum(float(r.cached_cgpa) for r in all_stu_recs) / len(all_stu_recs), 2
            )
        for rec in all_stu_recs:
            active_bl, _ = _analyze_student_backlogs(list(rec.transcript_entries.all()))
            rp = getattr(rec, "risk_profile", None)
            risk_lvl = rp.overall_risk_level if rp else "LOW"
            if active_bl or risk_lvl in ("HIGH", "CRITICAL"):
                flagged_students.append({
                    "username": rec.student.username,
                    "name": rec.student.get_full_name() or rec.student.username,
                    "programme_code": rec.programme.code if rec.programme else "",
                    "cgpa": float(rec.cached_cgpa),
                    "backlogs_count": len(active_bl),
                    "backlog_courses": [b["course_code"] for b in active_bl],
                    "risk_level": risk_lvl,
                })

        pending_signups = list(
            SignUpRequest.objects.filter(
                institution=institution, status=SignUpRequestStatus.PENDING
            ).select_related("user")
        )
        pending_rects = list(
            CurriculumRectification.objects.filter(
                institution=institution,
                status__in=["PENDING", "ADDRESSED"],
            ).select_related("student_record__student")
        )
        progs = list(Programme.objects.filter(institution=institution, is_active=True))
        published_cv_count = CurriculumVersion.objects.filter(
            institution=institution, status=CurriculumStatus.PUBLISHED
        ).count()
        pending_plans_count = Plan.objects.filter(
            institution=institution,
            status__in=[PlanStatus.SUBMITTED, PlanStatus.RESUBMITTED, PlanStatus.UNDER_REVIEW],
        ).count()

        context_data["role_overview"] = {
            "directory_counts": role_counts,
            "faculty_loads": faculty_loads,
            "unassigned_students_count": max(0, role_counts["students"] - len(assigned_student_ids)),
            "total_student_records": len(all_stu_recs),
            "avg_cgpa": avg_cgpa,
            "flagged_students": flagged_students,
            "pending_signup_requests": [
                {
                    "username": r.user.username,
                    "name": r.user.get_full_name() or r.user.username,
                    "requested_role": r.requested_role,
                }
                for r in pending_signups
            ],
            "pending_rectifications": [
                {
                    "title": rt.title,
                    "status": rt.status,
                    "student_name": rt.student_record.student.get_full_name() or rt.student_record.student.username,
                }
                for rt in pending_rects[:10]
            ],
            "programmes": [{"code": p.code, "name": p.name} for p in progs],
            "published_curricula_count": published_cv_count,
            "pending_plan_reviews_count": pending_plans_count,
        }

    pinned_version: Optional[CurriculumVersion] = None

    if target_student_rec:
        pinned_version = target_student_rec.pinned_curriculum
        stud_user = target_student_rec.student
        context_data["student_record"] = {
            "id": str(target_student_rec.id),
            "username": stud_user.username,
            "first_name": stud_user.first_name,
            "last_name": stud_user.last_name,
            "email": stud_user.email,
            "programme_code": target_student_rec.programme.code,
            "programme_name": target_student_rec.programme.name,
            "status": target_student_rec.status,
            "enrollment_term": target_student_rec.enrollment_term.code if target_student_rec.enrollment_term else "FA2024",
            "repeated_course_policy": target_student_rec.repeated_course_policy,
            "cached_cgpa": str(target_student_rec.cached_cgpa),
            "cached_total_credits": str(target_student_rec.cached_total_credits),
        }

        # Assigned Advisor lookup
        adv_assign = (
            AdvisorAssignment.objects.filter(
                institution=institution,
                student__user=stud_user,
                is_active=True,
            )
            .select_related("advisor__user")
            .first()
        )
        if adv_assign and adv_assign.advisor and adv_assign.advisor.user:
            adv_u = adv_assign.advisor.user
            name_parts = [p for p in [adv_u.first_name, adv_u.last_name] if p]
            raw_name = " ".join(name_parts).strip()
            if raw_name.lower().startswith("dr.") or raw_name.lower().startswith("dr "):
                adv_display = raw_name
            else:
                adv_display = f"Dr. {raw_name}" if raw_name else f"Advisor {adv_u.username}"
            context_data["assigned_advisor"] = {
                "name": adv_display,
                "email": adv_u.email,
                "department": getattr(adv_assign.advisor, "department", "School of Computing & Engineering"),
            }

        # All transcript entries
        all_entries = TranscriptEntry.objects.filter(
            institution=institution,
            student_record=target_student_rec,
        ).select_related("course", "term")

        for e in all_entries:
            course_payload = {
                "code": e.course.code,
                "title": e.course.title,
                "credits": float(e.credits_earned or e.course.credits),
                "credits_attempted": float(e.credits_attempted or e.course.credits),
                "grade": e.grade,
                "term_code": e.term.code if e.term else "",
                "status": e.status,
                "attempt_number": e.attempt_number,
            }
            if e.status == TranscriptEntryStatus.COMPLETED and e.verification_status == VerificationStatus.VERIFIED:
                context_data["completed_courses"].append(course_payload)
            elif e.status == TranscriptEntryStatus.IN_PROGRESS:
                context_data["in_progress_courses"].append(course_payload)
            elif e.status == TranscriptEntryStatus.FAILED:
                context_data["failed_courses"].append(course_payload)
            elif e.status == TranscriptEntryStatus.WITHDRAWN:
                context_data["withdrawn_courses"].append(course_payload)

        # Degree Plans
        plans = Plan.objects.filter(
            institution=institution,
            student_record=target_student_rec,
        ).prefetch_related("items__course", "items__planned_term").order_by("-is_primary", "-updated_at")

        for plan in plans:
            items_payload = [
                {
                    "course_code": item.course.code,
                    "course_title": item.course.title,
                    "credits": float(item.course.credits),
                    "term_code": item.planned_term.code if item.planned_term else "",
                    "term_index": item.term_index,
                }
                for item in plan.items.all().order_by("term_index", "position")
            ]
            context_data["degree_plans"].append({
                "id": str(plan.id),
                "name": plan.name,
                "status": plan.status,
                "is_primary": plan.is_primary,
                "courses_count": len(items_payload),
                "planned_courses": items_payload,
            })

        # Career Preferences
        career_prefs = StudentCareerPreference.objects.filter(
            institution=institution,
            student_record=target_student_rec,
        ).select_related("career_objective").prefetch_related("career_objective__skill_requirements__skill").order_by("priority")

        for cp in career_prefs:
            skills = [
                {
                    "code": req.skill.code,
                    "name": req.skill.name,
                    "category": req.skill.category,
                    "min_proficiency": req.min_proficiency,
                    "is_critical": req.is_critical,
                }
                for req in cp.career_objective.skill_requirements.all()
            ]
            context_data["career_preferences"].append({
                "code": cp.career_objective.code,
                "title": cp.career_objective.title,
                "description": cp.career_objective.description,
                "priority": cp.priority,
                "required_skills": skills,
            })

        # Authoritative degree audit evaluation
        try:
            audit_result = run_degree_audit(target_student_rec)
            context_data["degree_audit"] = audit_result.to_dict()
        except Exception:
            context_data["degree_audit"] = None

    if pinned_version:
        context_data["pinned_curriculum"] = {
            "id": str(pinned_version.id),
            "version_number": pinned_version.version_number,
            "status": pinned_version.status,
            "programme_code": pinned_version.programme.code,
            "min_cgpa_required": str(pinned_version.min_cgpa_required),
            "total_credits_required": float(pinned_version.total_credits_required),
        }

        # Prerequisite rules for pinned version
        rules_map = {
            r.course_id: r.rule_json
            for r in PrerequisiteRule.objects.filter(
                institution=institution,
                curriculum_version=pinned_version,
            )
        }

        # Courses in pinned curriculum
        curr_courses = Course.objects.filter(
            institution=institution,
            requirement_groups__curriculum_version=pinned_version,
            is_active=True,
        ).distinct()

        context_data["catalog_courses"] = [
            {
                "code": c.code,
                "title": c.title,
                "credits": float(c.credits),
                "description": c.description,
                "prerequisite_rule": rules_map.get(c.id),
            }
            for c in curr_courses
        ]
    else:
        # General active courses for institution
        catalog = Course.objects.filter(institution=institution, is_active=True)[:60]
        general_rules_map = {
            r.course_id: r.rule_json
            for r in PrerequisiteRule.objects.filter(
                institution=institution,
                course__in=catalog,
            )
        }
        context_data["catalog_courses"] = [
            {
                "code": c.code,
                "title": c.title,
                "credits": float(c.credits),
                "description": c.description,
                "prerequisite_rule": general_rules_map.get(c.id),
            }
            for c in catalog
        ]

    return context_data
