"""Idempotent database seed script for CampusDesk Academic ERP.

Creates:
- 3 Academic Departments
- 3 Initial Demo Accounts (HOD, Professor, Student) with securely hashed passwords
- Initial Profiles, Courses, Q&A Activity, Sample Library PDF, Fee Assignments, and Online Exam

Run from `campusdesk-demo/backend/`:
    python3 scripts/seed_erp.py
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_erp_settings
from app.database import ERPDatabase
from app.security import hash_password

SAMPLE_PDF_BYTES = (BACKEND_ROOT / "data" / "library_pdfs" / "seed_algorithms_guide.pdf").read_bytes()


def seed_database(db: ERPDatabase, uploads_dir: Path) -> dict[str, int]:
    db.run_migrations()
    uploads_dir.mkdir(parents=True, exist_ok=True)

    # Allow overriding demo seed passwords via environment variables
    hod_pw = os.getenv("SEED_HOD_PASSWORD", "HodPass@2026")
    prof_pw = os.getenv("SEED_PROF_PASSWORD", "ProfPass@2026")
    student_pw = os.getenv("SEED_STUDENT_PASSWORD", "StudentPass@2026")

    with db.transaction() as conn:
        # 1. Departments
        depts = [
            ("CSE", "Computer Science & Engineering"),
            ("ECE", "Electronics & Communication"),
            ("DS", "Data Science & Analytics"),
        ]
        for code, name in depts:
            conn.execute(
                "INSERT OR IGNORE INTO departments (code, name) VALUES (?, ?)",
                (code, name),
            )
        cse_id = conn.execute("SELECT id FROM departments WHERE code = 'CSE'").fetchone()["id"]

        # 2. Initial Demo Users (1 HOD, 1 Professor, 1 Student)
        def upsert_user(username: str, email: str, password: str, role: str, full_name: str) -> int:
            existing = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
            if existing:
                return existing["id"]
            cur = conn.execute(
                """
                INSERT INTO users (username, email, password_hash, role, full_name, department_id, is_active)
                VALUES (?, ?, ?, ?, ?, ?, 1)
                """,
                (username, email, hash_password(password), role, full_name, cse_id),
            )
            return cur.lastrowid

        hod_id = upsert_user("hod.admin", "hod@campusdesk.edu", hod_pw, "hod", "Dr. Aravind Deshmukh")
        prof_id = upsert_user("prof.navarro", "elena.navarro@campusdesk.edu", prof_pw, "professor", "Dr. Elena Navarro")
        stu_id = upsert_user("stu.mayachen", "maya.chen@campusdesk.edu", student_pw, "student", "Maya Chen")

        # 3. Initial Profiles
        conn.execute(
            """
            INSERT OR IGNORE INTO professor_profiles
                (user_id, professor_code, phone, office_location, designation, qualification, specialization, bio, status)
            VALUES (?, 'PROF-1001', '+1-555-0142', 'Engineering Block B, Room 312',
                    'Associate Professor', 'Ph.D. Computer Science', 'Algorithms & Distributed Systems',
                    'Faculty lead for undergraduate systems and algorithm design.', 'Draft')
            """,
            (prof_id,),
        )
        conn.execute(
            """
            INSERT OR IGNORE INTO student_profiles
                (user_id, student_code, phone, address, program, academic_year, guardian_contact, bio, status)
            VALUES (?, 'STU-2026-001', '+1-555-0198', 'Northridge Residence Hall, Suite 4B',
                    'B.Sc. Computer Science', 'Year 2 (2026-2027)', 'Li Chen (+1-555-0199)',
                    'Focused on software architecture and applied data systems.', 'Draft')
            """,
            (stu_id,),
        )

        # 4. Initial Courses
        conn.execute(
            """
            INSERT OR IGNORE INTO courses
                (code, name, description, department_id, professor_id, academic_year, duration, learning_material, status)
            VALUES (
                'CS-204',
                'Data Structures & Algorithms',
                'Core algorithmic paradigms, graph traversal, dynamic programming, and complexity analysis.',
                ?, ?, '2026-2027', '16 Weeks',
                'Module 1: Asymptotic Complexity & Recurrences\nModule 2: Balanced Trees & Heaps\nModule 3: Graph Algorithms & Shortest Paths',
                'Published'
            )
            """,
            (cse_id, prof_id),
        )
        conn.execute(
            """
            INSERT OR IGNORE INTO courses
                (code, name, description, department_id, professor_id, academic_year, duration, learning_material, status)
            VALUES (
                'CS-218',
                'Enterprise Web Systems',
                'REST API design, relational data modeling, authentication, and scalable frontend engineering.',
                ?, ?, '2026-2027', '14 Weeks',
                'Module 1: HTTP & REST Contracts\nModule 2: Relational Schemas & RBAC\nModule 3: Reactive SPA Patterns',
                'Published'
            )
            """,
            (cse_id, prof_id),
        )
        cs204_id = conn.execute("SELECT id FROM courses WHERE code = 'CS-204'").fetchone()["id"]

        # Register demo student in CS-204
        conn.execute(
            "INSERT OR IGNORE INTO course_registrations (course_id, student_id, status, progress_percent) VALUES (?, ?, 'Registered', 0)",
            (cs204_id, stu_id),
        )

        # 5. Initial Course Q&A Activity
        existing_act = conn.execute("SELECT id FROM course_activities WHERE course_id = ?", (cs204_id,)).fetchone()
        if not existing_act:
            conn.execute(
                """
                INSERT INTO course_activities
                    (course_id, title, instructions, questions_json, max_marks, deadline, is_published, created_by)
                VALUES (?, ?, ?, ?, 20.0, '2026-12-20', 1, ?)
                """,
                (
                    cs204_id,
                    "Activity 1: Time Complexity & Graph Representations",
                    "Answer both questions concisely in your own words.",
                    json.dumps([
                        "Compare adjacency list and adjacency matrix representations for sparse graphs.",
                        "Explain why Dijkstra's algorithm requires non-negative edge weights.",
                    ]),
                    prof_id,
                ),
            )

        # 6. Initial Library PDF Book
        existing_book = conn.execute("SELECT id FROM library_books LIMIT 1").fetchone()
        if not existing_book:
            sample_file = uploads_dir / "seed_algorithms_guide.pdf"
            sample_file.write_bytes(SAMPLE_PDF_BYTES)
            conn.execute(
                """
                INSERT INTO library_books
                    (title, description, subject, department_id, file_name, stored_path, file_size_bytes, mime_type, uploaded_by)
                VALUES (?, ?, 'Algorithms', ?, 'Algorithms_Reference_Guide.pdf', 'seed_algorithms_guide.pdf', ?, 'application/pdf', ?)
                """,
                (
                    "Algorithms & Data Structures Reference Guide",
                    "Departmental study handbook covering complexity analysis, trees, and shortest-path algorithms.",
                    cse_id,
                    len(SAMPLE_PDF_BYTES),
                    prof_id,
                ),
            )

        # 7. Initial Fee Assignments
        existing_fee = conn.execute("SELECT id FROM fee_assignments WHERE student_id = ?", (stu_id,)).fetchone()
        if not existing_fee:
            conn.execute(
                """
                INSERT INTO fee_assignments (student_id, assigned_by, title, description, amount, paid_amount, due_date, status)
                VALUES (?, ?, 'Fall 2026 Tuition Fee', 'Standard semester tuition assessment (12-18 credit band).', 3200.00, 3200.00, '2026-09-15', 'Paid')
                """,
                (stu_id, prof_id),
            )
            paid_fee_id = conn.execute("SELECT id FROM fee_assignments WHERE student_id = ? AND status = 'Paid'", (stu_id,)).fetchone()["id"]
            conn.execute(
                """
                INSERT OR IGNORE INTO payment_transactions
                    (receipt_number, fee_assignment_id, student_id, amount, status, payment_method_label, is_simulated)
                VALUES ('DEMO-RCPT-20260910-SEED01', ?, ?, 3200.00, 'Success', 'Simulated Demo Gateway', 1)
                """,
                (paid_fee_id, stu_id),
            )
            conn.execute(
                """
                INSERT INTO fee_assignments (student_id, assigned_by, title, description, amount, paid_amount, due_date, status)
                VALUES (?, ?, 'Laboratory & Computing Access Fee', 'Semester access to departmental compute labs and digital resources.', 250.00, 0.00, '2026-12-15', 'Pending')
                """,
                (stu_id, prof_id),
            )

        # 8. Initial Online Examination (Open window for immediate testing)
        existing_exam = conn.execute("SELECT id FROM examinations WHERE course_id = ?", (cs204_id,)).fetchone()
        if not existing_exam:
            now = datetime.now(timezone.utc)
            start_iso = (now - timedelta(days=1)).isoformat()
            end_iso = (now + timedelta(days=30)).isoformat()
            cur = conn.execute(
                """
                INSERT INTO examinations
                    (course_id, title, description, instructions, duration_minutes, start_at, end_at, is_published, results_published, created_by)
                VALUES (?, ?, ?, ?, 45, ?, ?, 1, 0, ?)
                """,
                (
                    cs204_id,
                    "CS-204 Midterm Online Assessment",
                    "Evaluates foundational understanding of Big-O complexity, trees, and graph traversal.",
                    "Answer all 3 questions. Objective questions are auto-graded; short answers are evaluated by your professor.",
                    start_iso,
                    end_iso,
                    prof_id,
                ),
            )
            exam_id = cur.lastrowid
            conn.execute("INSERT OR IGNORE INTO exam_assignments (exam_id, student_id) VALUES (?, ?)", (exam_id, stu_id))

            seed_questions = [
                (
                    0,
                    "mcq",
                    "What is the worst-case time complexity of binary search on a sorted array of n elements?",
                    json.dumps(["O(1)", "O(log n)", "O(n)", "O(n log n)"]),
                    "O(log n)",
                    5.0,
                ),
                (
                    1,
                    "true_false",
                    "Breadth-First Search (BFS) uses a Queue data structure to explore vertices level by level.",
                    json.dumps(["True", "False"]),
                    "True",
                    5.0,
                ),
                (
                    2,
                    "short_answer",
                    "Briefly explain the difference between a Stack and a Queue with one real-world software use case.",
                    json.dumps([]),
                    "",
                    10.0,
                ),
            ]
            for order_idx, qtype, prompt, opts_json, corr, marks in seed_questions:
                conn.execute(
                    """
                    INSERT INTO exam_questions (exam_id, order_index, question_type, prompt, options_json, correct_answer, marks)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (exam_id, order_idx, qtype, prompt, opts_json, corr, marks),
                )

    return {"hod_id": hod_id, "professor_id": prof_id, "student_id": stu_id}


if __name__ == "__main__":
    settings = get_erp_settings()
    settings.ensure_dirs()
    db = ERPDatabase(settings.db_path, settings.migrations_dir)
    ids = seed_database(db, settings.uploads_dir)
    print(f"CampusDesk ERP database seeded at {settings.db_path}: {ids}")
