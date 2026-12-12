
from datetime import date, datetime
from sqlalchemy import text
from app.database import engine


# ============================================================
# HELPERS
# ============================================================

def parse_date(value):
    return date.fromisoformat(value) if value else None


def parse_datetime(value):
    return datetime.fromisoformat(value) if value else None


def insert_rows(connection, table, columns, rows,
                date_fields=(), datetime_fields=()):
    column_sql = ", ".join(columns)
    value_sql = ", ".join(f":{column}" for column in columns)

    query = text(f"""
        INSERT INTO {table} ({column_sql})
        VALUES ({value_sql})
        ON CONFLICT (id) DO NOTHING
    """)

    for row in rows:
        data = row.copy()

        for field in date_fields:
            data[field] = parse_date(data[field])

        for field in datetime_fields:
            data[field] = parse_datetime(data[field])

        connection.execute(query, data)


# ============================================================
# 1. DEPARTMENTS
# ============================================================

DEPARTMENTS = [
    {"id": "dept-1", "name": "Student Counselling", "lead_name": "Dr. Priya Nair", "sla_hours": 24, "active": True, "modes": ["In-Person", "Online", "Phone Consultation"]},
    {"id": "dept-2", "name": "Academic Support", "lead_name": "Dr. Arjun Mehta", "sla_hours": 24, "active": True, "modes": ["In-Person", "Online"]},
    {"id": "dept-3", "name": "Career Guidance", "lead_name": "Hannah Brooks", "sla_hours": 48, "active": True, "modes": ["Online", "In-Person"]},
    {"id": "dept-4", "name": "Financial Support", "lead_name": "Samuel Grant", "sla_hours": 24, "active": True, "modes": ["Phone Consultation", "In-Person", "Online"]},
    {"id": "dept-5", "name": "Student Wellbeing", "lead_name": "Marcus Vance", "sla_hours": 12, "active": True, "modes": ["In-Person", "Online", "Phone Consultation"]},
]


# ============================================================
# 2. USERS
# ============================================================

USERS = [
    {"id": "usr-student-1", "name": "Rahul Sharma", "initials": "RS", "email": "rahul.sharma@university.edu", "student_or_staff_id": "STU-2026-0412", "role": "student", "department_id": None, "title": "B.Tech Computer Science • Year 3", "phone": "+91 98765 43210", "preferred_contact": "University Email & Phone Callback", "active": True},
    {"id": "usr-staff-1", "name": "Dr. Priya Nair", "initials": "PN", "email": "priya.nair@university.edu", "student_or_staff_id": "STF-2026-104", "role": "staff", "department_id": "dept-1", "title": "Senior Student Support Advisor", "phone": "+91 98111 22334", "preferred_contact": "Staff Workspace Portal", "active": True},
    {"id": "usr-coord-1", "name": "Marcus Vance", "initials": "MV", "email": "marcus.vance@university.edu", "student_or_staff_id": "CRD-2026-201", "role": "coordinator", "department_id": "dept-5", "title": "Joined-Up Case Coordinator (Track 03)", "phone": "+91 98222 33445", "preferred_contact": "Coordinator Control Tower", "active": True},
    {"id": "usr-admin-1", "name": "Elena Rostova", "initials": "ER", "email": "elena.rostova@university.edu", "student_or_staff_id": "ADM-2026-001", "role": "admin", "department_id": None, "title": "Director of Student Support Operations", "phone": "+91 98333 44556", "preferred_contact": "Executive Admin Console", "active": True},
    {"id": "usr-student-2", "name": "Ananya Verma", "initials": "AV", "email": "ananya.verma@university.edu", "student_or_staff_id": "STU-2026-0388", "role": "student", "department_id": None, "title": "M.Sc Data Science • Year 1", "phone": None, "preferred_contact": None, "active": True},
    {"id": "usr-student-3", "name": "Daniel Okafor", "initials": "DO", "email": "daniel.okafor@university.edu", "student_or_staff_id": "STU-2026-0294", "role": "student", "department_id": None, "title": "B.A Economics • Year 2", "phone": None, "preferred_contact": None, "active": True},
    {"id": "usr-student-4", "name": "Mei Lin", "initials": "ML", "email": "mei.lin@university.edu", "student_or_staff_id": "STU-2026-0519", "role": "student", "department_id": None, "title": "MBA • Year 1", "phone": None, "preferred_contact": None, "active": True},
    {"id": "usr-staff-2", "name": "Dr. Arjun Mehta", "initials": "AM", "email": "arjun.mehta@university.edu", "student_or_staff_id": "STF-2026-109", "role": "staff", "department_id": "dept-2", "title": "Academic Advising Specialist", "phone": None, "preferred_contact": None, "active": True},
]


# ============================================================
# 3. APPOINTMENTS
# ============================================================

APPOINTMENTS = [
    {"id": "APT-2026-1041", "student_id": "STU-2026-0412", "student_name": "Rahul Sharma", "student_ref": "STU-2026-0412", "department_id": "dept-1", "category": "Academic Stress", "appointment_type": "In-Person", "appointment_date": "2026-12-18", "time_slot": "10:00 AM – 11:00 AM", "status": "Confirmed", "created_at": "2026-12-10T09:15:00", "recovery_case_id": None, "assigned_staff_id": "STF-2026-104"},
    {"id": "APT-2026-1040", "student_id": "STU-2026-0412", "student_name": "Rahul Sharma", "student_ref": "STU-2026-0412", "department_id": "dept-2", "category": "Academic Stress", "appointment_type": "Online", "appointment_date": "2026-12-03", "time_slot": "02:00 PM – 03:00 PM", "status": "Completed", "created_at": "2026-11-28T11:00:00", "recovery_case_id": None, "assigned_staff_id": "STF-2026-109"},
    {"id": "APT-2026-1039", "student_id": "STU-2026-0388", "student_name": "Ananya Verma", "student_ref": "STU-2026-0388", "department_id": "dept-1", "category": "Personal Support", "appointment_type": "In-Person", "appointment_date": "2026-12-11", "time_slot": "02:00 PM – 03:00 PM", "status": "Confirmed", "created_at": "2026-12-09T10:00:00", "recovery_case_id": None, "assigned_staff_id": "STF-2026-104"},
    {"id": "APT-2026-1035", "student_id": "STU-2026-0388", "student_name": "Ananya Verma", "student_ref": "STU-2026-0388", "department_id": "dept-2", "category": "Academic Stress", "appointment_type": "Online", "appointment_date": "2026-12-12", "time_slot": "02:00 PM – 03:00 PM", "status": "Missed", "created_at": "2026-12-08T11:30:00", "recovery_case_id": "REC-2026-304", "assigned_staff_id": "STF-2026-104"},
    {"id": "APT-2026-1031", "student_id": "STU-2026-0294", "student_name": "Daniel Okafor", "student_ref": "STU-2026-0294", "department_id": "dept-4", "category": "Financial Concerns", "appointment_type": "Phone Consultation", "appointment_date": "2026-12-11", "time_slot": "09:00 AM – 10:00 AM", "status": "Missed", "created_at": "2026-12-07T14:20:00", "recovery_case_id": "REC-2026-302", "assigned_staff_id": "STF-2026-104"},
    {"id": "APT-2026-1028", "student_id": "STU-2026-0519", "student_name": "Mei Lin", "student_ref": "STU-2026-0519", "department_id": "dept-3", "category": "Career Guidance", "appointment_type": "Online", "appointment_date": "2026-12-10", "time_slot": "03:00 PM – 04:00 PM", "status": "Rescheduled", "created_at": "2026-12-05T10:00:00", "recovery_case_id": "REC-2026-299", "assigned_staff_id": "STF-2026-104"},
]


# ============================================================
# 4. RECOVERY CASES
# ============================================================

RECOVERY_CASES = [
    {"id": "REC-2026-304", "appointment_id": "APT-2026-1035", "student_id": "STU-2026-0388", "student_name": "Ananya Verma", "student_ref": "STU-2026-0388", "originating_department_id": "dept-2", "current_department_id": "dept-1", "assigned_staff_id": "STF-2026-104", "assigned_staff_name": "Dr. Priya Nair", "assigned_coordinator_name": "Marcus Vance", "status": "Callback Requested", "reconnection_choice": "Request Callback", "callback_preferred_time": "Afternoon (02:00 PM – 04:00 PM)", "callback_contact_method": "Phone Call", "callback_note": "Would appreciate a brief check-in on study plan options", "alternative_support_choice": None, "rescheduled_appointment_id": None, "next_action": "Complete afternoon callback & confirm study advisor match", "due_date": "2026-12-14", "is_overdue": False, "escalated": False, "assigned_date": "2026-12-12", "last_updated": "2026-12-12T16:40:00", "outcome_summary": None, "outcome_confirmed_at": None, "outcome_recorded_by": None},
    {"id": "REC-2026-302", "appointment_id": "APT-2026-1031", "student_id": "STU-2026-0294", "student_name": "Daniel Okafor", "student_ref": "STU-2026-0294", "originating_department_id": "dept-4", "current_department_id": "dept-5", "assigned_staff_id": "STF-2026-104", "assigned_staff_name": "Dr. Priya Nair", "assigned_coordinator_name": "Marcus Vance", "status": "Referred", "reconnection_choice": "Alternative Support", "callback_preferred_time": None, "callback_contact_method": None, "callback_note": None, "alternative_support_choice": "Wellbeing Check-in & Emergency Bursary Guidance", "rescheduled_appointment_id": None, "next_action": "Await Wellbeing team intake confirmation", "due_date": "2026-12-11", "is_overdue": True, "escalated": False, "assigned_date": "2026-12-11", "last_updated": "2026-12-11T14:20:00", "outcome_summary": None, "outcome_confirmed_at": None, "outcome_recorded_by": None},
    {"id": "REC-2026-299", "appointment_id": "APT-2026-1028", "student_id": "STU-2026-0519", "student_name": "Mei Lin", "student_ref": "STU-2026-0519", "originating_department_id": "dept-3", "current_department_id": "dept-3", "assigned_staff_id": "STF-2026-104", "assigned_staff_name": "Dr. Priya Nair", "assigned_coordinator_name": "Marcus Vance", "status": "Support Confirmed", "reconnection_choice": "Reschedule Appointment", "callback_preferred_time": None, "callback_contact_method": None, "callback_note": None, "alternative_support_choice": None, "rescheduled_appointment_id": None, "next_action": "Case completed — support delivery confirmed", "due_date": "2026-12-13", "is_overdue": False, "escalated": False, "assigned_date": "2026-12-10", "last_updated": "2026-12-12T11:05:00", "outcome_summary": "Student attended rescheduled online Career Guidance session and received CV review package", "outcome_confirmed_at": "2026-12-12T11:05:00", "outcome_recorded_by": "Marcus Vance"},
]


# ============================================================
# 5. FOLLOW-UP TASKS
# ============================================================

FOLLOW_UP_TASKS = [
    {"id": "tsk-1", "case_id": "REC-2026-304", "title": "Complete afternoon callback", "assigned_to": "Dr. Priya Nair", "due_date": "2026-12-14", "completed": False, "completed_at": None},
    {"id": "tsk-2", "case_id": "REC-2026-302", "title": "Confirm Student Wellbeing intake", "assigned_to": "Marcus Vance", "due_date": "2026-12-11", "completed": False, "completed_at": None},
    {"id": "tsk-3", "case_id": "REC-2026-299", "title": "Confirm CV review package delivery", "assigned_to": "Dr. Priya Nair", "due_date": "2026-12-13", "completed": True, "completed_at": "2026-12-12T11:00:00"},
]


# ============================================================
# 6. INTERNAL NOTES
# ============================================================

INTERNAL_NOTES = [
    {"id": "note-1", "case_id": "REC-2026-304", "note_date": "2026-12-12T16:45:00", "note": "Assigned to afternoon callback queue. Prepared academic skills workshop handouts.", "author": "Dr. Priya Nair", "role": "Support Staff"},
    {"id": "note-2", "case_id": "REC-2026-302", "note_date": "2026-12-11T14:22:00", "note": "Coordinated referral created with Student Wellbeing team for joint support.", "author": "Marcus Vance", "role": "Coordinator"},
    {"id": "note-3", "case_id": "REC-2026-299", "note_date": "2026-12-12T11:06:00", "note": "Rescheduled session completed successfully. Portfolio review links shared.", "author": "Dr. Priya Nair", "role": "Support Staff"},
]


# ============================================================
# 7. STUDENT UPDATES
# ============================================================

STUDENT_UPDATES = [
    {"id": "upd-1", "case_id": "REC-2026-304", "update_date": "2026-12-12T15:10:00", "message": "Recovery case opened automatically so you can reconnect easily whenever you are ready.", "author": "SECOND CHANCE System"},
    {"id": "upd-2", "case_id": "REC-2026-304", "update_date": "2026-12-12T16:40:00", "message": "Your callback request has been received. An advisor will reach out during your preferred afternoon window.", "author": "Dr. Priya Nair"},
    {"id": "upd-3", "case_id": "REC-2026-302", "update_date": "2026-12-11T10:15:00", "message": "We noticed you missed your morning phone consultation. Connected support options are ready for you.", "author": "SECOND CHANCE System"},
    {"id": "upd-4", "case_id": "REC-2026-302", "update_date": "2026-12-11T14:20:00", "message": "Your case has been coordinated with Student Wellbeing for joint bursary and support guidance.", "author": "Marcus Vance"},
    {"id": "upd-5", "case_id": "REC-2026-299", "update_date": "2026-12-10T16:05:00", "message": "Recovery case created. You can pick a new time that fits your schedule.", "author": "SECOND CHANCE System"},
    {"id": "upd-6", "case_id": "REC-2026-299", "update_date": "2026-12-12T11:05:00", "message": "Thank you for attending your rescheduled Career Guidance session! Your follow-up resources are ready.", "author": "Dr. Priya Nair"},
]


# ============================================================
# 8. CASE TIMELINES
# ============================================================

TIMELINE_STAGES = [
    "Appointment Booked",
    "Appointment Missed",
    "Recovery Case Created",
    "Student Notified",
    "Student Response",
    "Follow-up Assigned",
    "Department Referral",
    "Referral Acknowledged",
    "Support Delivered",
    "Case Outcome Recorded",
]

TIMELINE_CASES = {
    "REC-2026-304": 6,
    "REC-2026-302": 7,
    "REC-2026-299": 10,
}


# ============================================================
# 9. DEPARTMENT REFERRALS
# ============================================================

DEPARTMENT_REFERRALS = [
    {"id": "REF-2026-108", "case_id": "REC-2026-302", "student_ref": "STU-2026-0294", "sending_department_id": "dept-4", "receiving_department_id": "dept-5", "referral_date": "2026-12-11", "assigned_team": "Student Wellbeing Liaison Team", "reason": "Coordinated financial bursary & holistic student wellbeing support.", "acknowledgment_status": "Pending", "referral_status": "Awaiting Acknowledgment", "last_updated": "2026-12-11T14:20:00"},
    {"id": "REF-2026-107", "case_id": "REC-2026-304", "student_ref": "STU-2026-0388", "sending_department_id": "dept-2", "receiving_department_id": "dept-1", "referral_date": "2026-12-12", "assigned_team": "Student Counselling Liaison Team", "reason": "Callback support requested alongside academic study planning.", "acknowledgment_status": "Acknowledged", "referral_status": "Accepted", "last_updated": "2026-12-12T16:42:00"},
]


# ============================================================
# 10. NOTIFICATIONS
# ============================================================

NOTIFICATIONS = [
    {"id": "notif-1", "target_role": "student", "target_user_id": "STU-2026-0412", "title": "Upcoming Support Appointment Confirmed", "message": "Your Student Counselling In-Person appointment is confirmed for December 18, 2026 at 10:00 AM.", "type": "reschedule", "read": False, "created_at": "2026-12-10T09:15:00", "related_case_id": None},
    {"id": "notif-2", "target_role": "student", "target_user_id": "STU-2026-0412", "title": "SECOND CHANCE Support Promise", "message": "If you need to reschedule or request a callback, support is available without judgment.", "type": "recovery", "read": False, "created_at": "2026-12-10T09:16:00", "related_case_id": None},
    {"id": "notif-3", "target_role": "coordinator", "target_user_id": None, "title": "Referral Awaiting Acknowledgment", "message": "REF-2026-108 for STU-2026-0294 from Financial Support to Student Wellbeing is awaiting acknowledgment.", "type": "referral", "read": False, "created_at": "2026-12-11T14:20:00", "related_case_id": "REC-2026-302"},
    {"id": "notif-4", "target_role": "staff", "target_user_id": None, "title": "Callback Request Assigned", "message": "Case REC-2026-304 (STU-2026-0388) requested an afternoon callback.", "type": "callback", "read": False, "created_at": "2026-12-12T16:40:00", "related_case_id": "REC-2026-304"},
    {"id": "notif-5", "target_role": "admin", "target_user_id": None, "title": "Weekly Organization SLA Summary Ready", "message": "All 5 university departments active with zero silent closures recorded.", "type": "followup", "read": False, "created_at": "2026-12-11T08:00:00", "related_case_id": None},
]


# ============================================================
# 11. ROLE PERMISSIONS
# ============================================================

ROLE_PERMISSIONS = [
    {"id": "perm-1", "capability": "Book & View Own Appointments", "description": "Schedule sessions and inspect personal appointment history.", "student": True, "staff": True, "coordinator": False, "admin": False},
    {"id": "perm-2", "capability": "Recover Missed Sessions (Reschedule / Callback / Alt)", "description": "Initiate blame-free reconnection options on own recovery cases.", "student": True, "staff": False, "coordinator": False, "admin": False},
    {"id": "perm-3", "capability": "Manage Assigned Department Cases & Internal Notes", "description": "Update case progress, complete tasks, and record private staff notes.", "student": False, "staff": True, "coordinator": True, "admin": False},
    {"id": "perm-4", "capability": "Cross-Department Referrals & Escalations", "description": "Create joined-up Track 03 referrals, track acknowledgments, escalate SLAs.", "student": False, "staff": True, "coordinator": True, "admin": True},
    {"id": "perm-5", "capability": "User, Department, RBAC & Audit Governance", "description": "Administer platform accounts, department configs, permissions, and audit logs.", "student": False, "staff": False, "coordinator": False, "admin": True},
]


# ============================================================
# 12. AUDIT LOGS
# ============================================================

AUDIT_LOGS = [
    {"id": "AUD-101", "event_timestamp": "2026-12-11T09:15:00", "actor_name": "SECOND CHANCE Engine", "actor_role": "coordinator", "action": "RECOVERY_CASE_CREATED", "target": "REC-2026-302", "detail": "Auto-created recovery case after missed Financial Support slot APT-2026-1031."},
    {"id": "AUD-102", "event_timestamp": "2026-12-11T10:30:00", "actor_name": "Marcus Vance", "actor_role": "coordinator", "action": "REFERRAL_CREATED", "target": "REF-2026-108", "detail": "Referred case REC-2026-302 from Financial Support to Student Wellbeing."},
    {"id": "AUD-103", "event_timestamp": "2026-12-11T11:05:00", "actor_name": "Dr. Priya Nair", "actor_role": "staff", "action": "SUPPORT_DELIVERED", "target": "REC-2026-299", "detail": "Completed rescheduled Career Guidance session follow-up."},
]


# ============================================================
# MAIN SEED PROCESS
# ============================================================

def seed_database():
    print("\nStarting SECOND CHANCE database seeding...\n")

    with engine.begin() as connection:

        insert_rows(
            connection, "departments",
            ["id", "name", "lead_name", "sla_hours", "active", "modes"],
            DEPARTMENTS
        )
        print("Departments: 5")

        insert_rows(
            connection, "users",
            ["id", "name", "initials", "email", "student_or_staff_id",
             "role", "department_id", "title", "phone",
             "preferred_contact", "active"],
            USERS
        )
        print("Users: 8")

        insert_rows(
            connection, "appointments",
            ["id", "student_id", "student_name", "student_ref",
             "department_id", "category", "appointment_type",
             "appointment_date", "time_slot", "status", "created_at",
             "recovery_case_id", "assigned_staff_id"],
            APPOINTMENTS,
            date_fields=["appointment_date"],
            datetime_fields=["created_at"]
        )
        print("Appointments: 6")

        insert_rows(
            connection, "recovery_cases",
            ["id", "appointment_id", "student_id", "student_name",
             "student_ref", "originating_department_id",
             "current_department_id", "assigned_staff_id",
             "assigned_staff_name", "assigned_coordinator_name",
             "status", "reconnection_choice", "callback_preferred_time",
             "callback_contact_method", "callback_note",
             "alternative_support_choice", "rescheduled_appointment_id",
             "next_action", "due_date", "is_overdue", "escalated",
             "assigned_date", "last_updated", "outcome_summary",
             "outcome_confirmed_at", "outcome_recorded_by"],
            RECOVERY_CASES,
            date_fields=["due_date", "assigned_date"],
            datetime_fields=["last_updated", "outcome_confirmed_at"]
        )

        for case in RECOVERY_CASES:
            connection.execute(
                text("""
                    UPDATE appointments
                    SET recovery_case_id = :case_id
                    WHERE id = :appointment_id
                      AND recovery_case_id IS NULL
                """),
                {
                    "case_id": case["id"],
                    "appointment_id": case["appointment_id"],
                }
            )
        print("Recovery cases: 3")

        insert_rows(
            connection, "follow_up_tasks",
            ["id", "case_id", "title", "assigned_to",
             "due_date", "completed", "completed_at"],
            FOLLOW_UP_TASKS,
            date_fields=["due_date"],
            datetime_fields=["completed_at"]
        )
        print("Follow-up tasks: 3")

        insert_rows(
            connection, "internal_notes",
            ["id", "case_id", "note_date", "note", "author", "role"],
            INTERNAL_NOTES,
            datetime_fields=["note_date"]
        )
        print("Internal notes: 3")

        insert_rows(
            connection, "student_updates",
            ["id", "case_id", "update_date", "message", "author"],
            STUDENT_UPDATES,
            datetime_fields=["update_date"]
        )
        print("Student updates: 6")

        timeline_query = text("""
            INSERT INTO case_timeline (
                case_id, stage, completed, event_timestamp, detail
            )
            VALUES (:case_id, :stage, :completed, NULL, NULL)
            ON CONFLICT (case_id, stage) DO NOTHING
        """)

        for case_id, completed_count in TIMELINE_CASES.items():
            for index, stage in enumerate(TIMELINE_STAGES):
                connection.execute(
                    timeline_query,
                    {
                        "case_id": case_id,
                        "stage": stage,
                        "completed": index < completed_count,
                    }
                )
        print("Timeline records: 30")

        insert_rows(
            connection, "department_referrals",
            ["id", "case_id", "student_ref",
             "sending_department_id", "receiving_department_id",
             "referral_date", "assigned_team", "reason",
             "acknowledgment_status", "referral_status", "last_updated"],
            DEPARTMENT_REFERRALS,
            date_fields=["referral_date"],
            datetime_fields=["last_updated"]
        )
        print("Department referrals: 2")

        insert_rows(
            connection, "notifications",
            ["id", "target_role", "target_user_id", "title", "message",
             "type", "read", "created_at", "related_case_id"],
            NOTIFICATIONS,
            datetime_fields=["created_at"]
        )
        print("Notifications: 5")

        insert_rows(
            connection, "role_permissions",
            ["id", "capability", "description", "student",
             "staff", "coordinator", "admin"],
            ROLE_PERMISSIONS
        )
        print("Role permissions: 5")

        insert_rows(
            connection, "audit_logs",
            ["id", "event_timestamp", "actor_name", "actor_role",
             "action", "target", "detail"],
            AUDIT_LOGS,
            datetime_fields=["event_timestamp"]
        )
        print("Audit logs: 3")

    print("\n========================================")
    print("SECOND CHANCE DATABASE SEEDING COMPLETE")
    print("========================================")
    print("Departments:           5")
    print("Users:                 8")
    print("Appointments:          6")
    print("Recovery cases:        3")
    print("Follow-up tasks:       3")
    print("Internal notes:        3")
    print("Student updates:       6")
    print("Timeline records:     30")
    print("Department referrals:  2")
    print("Notifications:         5")
    print("Role permissions:     5")
    print("Audit logs:            3")
    print("========================================\n")


if __name__ == "__main__":
    seed_database()
