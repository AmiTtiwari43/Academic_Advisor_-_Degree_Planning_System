# Academic Advisor & Degree Planning System — Complete Project & Website Features Guide

## 1. What This Project Does

The **Academic Advisor & Degree Planning System** is a full-stack university academic planning, advising, and governance web platform built for **Aurelia University of Science & Technology (AUST)**.

It connects **Students**, **Faculty Mentors / Advisors**, **Heads of Department (HODs)**, **Programme Coordinators**, and **System Administrators** in a single platform backed by:
- **Backend**: Django + Django REST Framework, PostgreSQL (Neon), deterministic pure-Python prerequisite rule evaluation, immutable versioned degree plan snapshots, and an idempotent in-app notification engine.
- **Frontend**: React 18 + TypeScript + Vite single-page application with role-based navigation, drag-and-drop scheduling/assignments, interactive monitoring panels, and a role-customized AI Assistant drawer.

---

## 2. Authentication, Field Validation & Role Hierarchy

### Unified Entry (`/login`, `/signup`, `/forgot-password`, `/reset-password`)
- **Single Sign-In Page (`/login`)**:
  - Supports login via **Username**, **Email**, or **Registration Number** (e.g., `STU-2026-0002`).
  - Includes **5 quick-login role shortcuts** (`Student`, `Faculty Advisor`, `Coordinator`, `Head of Department`, `System Administrator`).
  - Enforces client-side and server-side validation on all inputs.
- **Single Sign-Up Page (`/signup`)**:
  - Validates every field: first name, last name, username, email, phone number (digit count & format check), registration number, and password confirmation.
  - **Student accounts** activate immediately upon sign-up.
  - **Faculty / Mentor accounts** create a pending verification request (`SignUpRequest`) requiring Admin approval before accessing faculty tools.

### Role Hierarchy & Governance Rules
1. **Student (`STUDENT`)**: Self-registers freely; tracks 10-point CGPA, transcript, degree audit, multi-semester plans, career skill gaps, mentor course guidance, and advising sessions.
2. **Faculty Mentor / Advisor (`MENTOR` / `ADVISOR`)**: Requires Admin approval; reviews assigned students' degree plans, gives course guidance, schedules advising sessions with time & room number, and accepts/rejects students' selected subjects after sessions.
3. **Head of Department (`HOD`)**: Promoted/managed by Admin from approved faculty; oversees department analytics, manages mentors, enforces the **maximum 10 active students per mentor** limit via drag-and-drop assignment, and issues curriculum rectifications.
4. **Programme Coordinator (`COORDINATOR` / `MODERATOR`)**: Manages accredited programmes, curriculum versions, prerequisite rules, career skill mappings, and the institutional directory (can perform admin directory operations except deleting other Coordinators).
5. **System Administrator (`ADMIN`)**: Fixed top-level registrar authority; approves/rejects pending faculty sign-ups, promotes/revokes `HOD`, performs full CRUD across profiles, and monitors institutional charts, student records/backlogs, and faculty supervisees (without cluttering the sidebar with Student/Faculty workspace links).

---

## 3. Website Pages & Features Breakdown

### A. Student Features
1. **Student Dashboard (`/dashboard`)**:
   - **Academic KPIs**: Standardized **10.00-scale CGPA** with graduation threshold badge, degree credit progress bar (`Earned / Required`), enrolled programme & catalog version, and **Assigned Mentor/Advisor** card (dynamically updated whenever HOD assigns/reassigns a mentor).
   - **Recent Academic History Table**: Sortable transcript history showing grades, 10-point grade points, credits, and status (`Completed`, `In Progress`).
   - **Mentor Course Guidance**: Displays course recommendations and guidance notes shared by the student's assigned mentor, with an **Acknowledge** button.
   - **Apply for Mentor Advising Session (`Schedule Advisor Meeting` / `Apply for Session`)**: Dialog pre-loaded with the assigned mentor, purpose message, optional preferred time window, and selectable subjects from the student's active plan/catalog.
   - **My Mentor Advising Sessions**: Tracks all session states (`REQUESTED`, `ACCEPTED` with confirmed **Scheduled Time & Room Number**, and `COMPLETED` with **Mentor Feedback** and per-subject **`ACCEPTED` / `REJECTED`** badges).
   - **HOD Curriculum Rectifications**: Displays department curriculum rectification suggestions with **Mark Addressed** actions.

2. **Interactive Multi-Semester Degree Planner (`/plan`)**:
   - **Curriculum Courses Drawer**: Searchable course catalog automatically filtered to the student's pinned curriculum version (with an optional toggle to browse outside courses) and quick `+ Add` term selector.
   - **Drag-and-Drop Term Grid**: Drag unplanned courses from the catalog drawer into any semester column (`FA2026`, `SP2027`, etc.) or drag planned courses between semesters; detects overload (`> 18` max), ceiling (`> 21`), and underload (`< 12` min) warnings.
   - **Locked Plan Protection & Editable Draft Copy**: Plans in `SUBMITTED`, `UNDER_REVIEW`, or `APPROVED` state lock snapshot mutations and display a banner with 1-click **Switch to Draft** or **Create Editable Draft Copy** (plus modal `+ New Plan`, `Edit Plan`, and `Delete Plan`).
   - **Prerequisite Simulation, Snapshots & What-If**: Run live eligibility checks, inspect immutable **Snapshots & Version Diffs**, model alternative curricula via **What-If Analysis**, view mentor course guidance and `Mentor Accepted` / `Mentor Rejected` subject badges directly on course cards, and **Submit Plan for Advisor Review**.

3. **Official Degree Audit (`/audit`)**:
   - Evaluates satisfaction of every requirement group (`Mandatory`, `Elective`, `Credit Category`) pinned to the student's matriculation catalog version.
   - Includes a searchable transcript tab and an interactive **Course Eligibility Checker** showing exact prerequisite rule evaluations.

4. **Career Guidance (`/careers`)**:
   - Maps student coursework against industry career tracks (e.g., Cloud Engineering, ML Engineer, Cybersecurity Analyst, DevOps/SRE).
   - Provides **Skill Gap Analysis** and **Degree-Respecting Course Recommendations**.

---

### B. Mentor / Faculty Advisor Features
1. **Mentor Dashboard (`/dashboard`) & Mentor Workspace (`/advising`)**:
   - **Priority Plan Review Queue**: Inspects student-submitted snapshots with flag counts, hard constraint checks, version diffs, and append-only audit timelines.
   - **Formal Plan Review Actions**: `Start Review`, `Approve`, `Return for Revision`, `Reject`, plus **Immutable Override Recording** (prerequisite, credit ceiling, offering schedule, or general overrides requiring a >= 15-character academic justification).
   - **Advisee Cohort Roster**: Shows actively assigned advisees with registration IDs, CGPA, credits, standing, and direct audit links.
   - **Student Advising Session Requests & Reviews**:
     - Filter sessions by `ALL`, `REQUESTED`, `ACCEPTED`, or `COMPLETED`.
     - **Accept & Assign Time/Room**: Enter confirmed session date/time, room number, and optional note -> immediately delivers an in-app notification with the exact time & room number to the student.
     - **Complete & Review Subjects**: Record session feedback and mark each student-selected subject **`Accept`** or **`Reject`** (with `Accept All` / `Reject All` quick controls) -> immediately notifies the student and updates their planner/dashboard badges.
   - **Give Course Guidance**: Compose targeted course recommendations by selecting an assigned student, target term, multi-select catalog courses, and advising notes -> notifies the student.

---

### C. Head of Department (HOD) Features
1. **HOD Dashboard (`/dashboard`)**:
   - Department overview metrics (total students, active programmes, graduation rate, pending reviews), programme progress summary, and quick launch into the **Mentor Assignment Board**.
2. **Mentor Assignment Board (`/hod/mentors`)**:
   - **Search & Drag-and-Drop Pairing**: Searchable Student Pool (filterable by `All`, `Unassigned`, `Assigned`) on the left and searchable Mentor Drop Buckets on the right.
   - **10-Student Mentor Cap Enforcement**: Displays live `assignedCount / 10` progress bars per mentor bucket and blocks drops/assignments when a mentor reaches `10` active students; supports dragging students between mentors or into the unassign dropzone.
   - **Mentor CRUD & Curriculum Rectifications Tab**: Create, edit, activate/deactivate, and delete Mentors, plus create/manage HOD curriculum rectification directives attached to student records.

---

### D. Coordinator & System Administrator Features
1. **Admin Governance Directory & Monitoring (`/admin`)**:
   - **Interactive Monitoring Charts**: Clickable breakdowns for Student CGPA bands, Backlogs (`Flagged` vs `Clean`), Academic Risk severity, and Faculty Advisee Load (`x / 10` capacity) that filter tables and open detail panels on click.
   - **4 Directory Tabs**: `Pending Approvals`, `Coordinators`, `Faculty & HODs`, and `Students`.
   - **Live Click & Search Detail Inspection**: Clicking any row or typing in the search bar updates side/detail inspector panels showing:
     - **Students**: Results (CGPA, credits, risk level), transcript/planned/transfer/exempt courses, and active vs cleared backlogs.
     - **Faculty**: Assigned students, mentor capacity (`<= 10`), recent plan reviews, and curriculum rectifications.
     - **Coordinators & Sign-Up Requests**: Identity, contact info, role/request status, and approval/rejection controls.
   - **Full CRUD & Promotion**: Approve/reject faculty sign-ups, promote Mentors to `HOD` or revoke back, edit/activate/remove users (Coordinators cannot delete other Coordinators).

2. **Curriculum Catalog & Rule Authoring (`/curriculum`)**:
   - Manage Programmes, Draft/Published Curriculum Versions, Courses, Requirement Groups, and visual **Prerequisite Rule Builder** (deterministic DAG JSON AST validation, publish preview, and version diff comparison).

3. **Institutional Analytics (`/analytics`)**:
   - 7 reporting tabs: **Degree Progress**, **Prerequisite Blockers**, **Advisor Workload**, **Turnaround Times**, **Plan Funnel**, **Graduation Risk**, and **Elective Demand**, with search and date-range filters.

---

### E. Cross-Cutting Platform Capabilities
- **Role-Customized AI Assistant Drawer**: Floating AI assistant backed by curriculum/database grounding whose system instructions and synthesized responses adapt strictly to the user's active role (`ADMIN`, `COORDINATOR`, `HOD`, `MENTOR`/`ADVISOR`, or `STUDENT`).
- **Real-Time Notification Bell**: Header notification center tracking unread alerts for plan submissions/decisions, prerequisite risks, HOD/Mentor course guidance, advising session applications, confirmed session time/room notices, and completed session reviews.
- **Global Search (`Ctrl+K`) & Profile Page (`/profile`)**: Universal header search bar and dedicated profile management page displaying validated user contact details, student advisor email, or mentor workload (`assigned / 10` + mentee list).

---

## 4. Application Routes Summary

| Route | Purpose | Allowed Roles |
| --- | --- | --- |
| `/login`, `/signup` | Single Sign-In (with 5 role shortcuts) & Sign-Up | Public |
| `/forgot-password`, `/reset-password` | Password recovery flow | Public |
| `/dashboard` | Role-tailored overview dashboard | All authenticated roles |
| `/plan` | Interactive drag-and-drop Multi-Semester Degree Planner | Student, Mentor (hidden from HOD & Admin sidebar) |
| `/audit` | Official Degree Audit & Course Eligibility | Student, Mentor |
| `/careers` | Career Skill Gap Analysis & Course Recommendations | Student, Mentor (taxonomy editable by Governance) |
| `/advising` | Plan Review Queue, Overrides, Advising Sessions & Course Guidance | Mentor / Advisor, Coordinator, HOD |
| `/hod/mentors` | Search & Drag-and-Drop Mentor Assignment Board & Rectifications | HOD, Coordinator |
| `/curriculum` | Programmes, Curricula, Courses & Prerequisite Rules | Coordinator, HOD, Admin |
| `/analytics` | 7-Tab Institutional Monitoring & Reports | Coordinator, HOD, Admin |
| `/admin` | Institutional Directory, Approvals, Charts & CRUD | Admin, Coordinator |
| `/profile` | Personal Profile & Role Academic/Mentorship Summary | All authenticated roles |

---

## 5. Seeded Demo Accounts (Aurelia University of Science & Technology)

All seeded accounts share the password **`Password123!`**:

| Role | Username | Notes |
| --- | --- | --- |
| System Admin | `admin_super` | Superuser / Registrar |
| Head of Department (HOD) | `hod_alan` | Computer Science & Systems |
| Coordinator | `coordinator_cora` / `coordinator_dev` | Institutional Curriculum & Directory Governance |
| Faculty Advisor / Mentor | `advisor_alice`, `advisor_robert`, `mentor_rachel` | Assigned student cohorts (<= 10 per mentor) |
| Pending Mentor Applicants | `pending_mentor_sam`, `pending_mentor_nina` | Awaiting Admin approval |
| Students | `student_alex`, `student_elena`, `student_jordan`, `student_priya`, `student_marcus`, `student_david`, `student_chloe` | Full transcripts, plans (including editable Draft & Submitted), guidance & advising sessions |
