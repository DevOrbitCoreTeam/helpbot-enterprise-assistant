import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import {
  ArrowUpDown,
  BookOpen,
  Building2,
  ChevronRight,
  Eye,
  GraduationCap,
  Pencil,
  Search,
  Users,
} from "lucide-react";
import { resolveProfilePhotoUrl } from "../graphql/client";
import {
  ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
  DEPARTMENT_PROFESSORS_QUERY,
  PROFESSOR_ACADEMIC_OVERVIEW_QUERY,
} from "../graphql/operations";
import { DepartmentManagementModal } from "./DepartmentManagementModal";
import { AcademicHierarchyOverviewSkeleton, TableSkeleton } from "./Skeletons";
import { StudentAcademicAnalysisModal } from "./StudentAcademicAnalysisModal";

interface AcademicHierarchyExplorerProps {
  effectiveScope: "super_admin" | "hod" | "professor";
  initialDepartmentId?: number | null;
  initialProfessorId?: number | null;
}

type SortKey = "studentName" | "notesProgressPercent" | "assignmentCompletionPercent" | "overallProgressPercent";

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export const AcademicHierarchyExplorer: React.FC<AcademicHierarchyExplorerProps> = ({
  effectiveScope,
  initialDepartmentId = null,
  initialProfessorId = null,
}) => {
  const [selectedDepartment, setSelectedDepartment] = useState<{
    departmentId: number;
    departmentName: string;
    hodName: string;
  } | null>(null);

  const [selectedProfessor, setSelectedProfessor] = useState<{
    professorId: number;
    fullName: string;
  } | null>(
    effectiveScope === "professor" && initialProfessorId
      ? { professorId: initialProfessorId, fullName: "My Academic Scope" }
      : null
  );

  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>("studentName");
  const [sortAsc, setSortAsc] = useState(true);
  const [analysisTarget, setAnalysisTarget] = useState<{
    studentId: number;
    professorId?: number | null;
    courseId?: number | null;
  } | null>(null);
  const [showDepartmentModal, setShowDepartmentModal] = useState(false);

  // Determine current hierarchy level
  const currentLevel: 1 | 2 | 3 =
    effectiveScope === "professor"
      ? 3
      : selectedProfessor
        ? 3
        : effectiveScope === "hod" || selectedDepartment
          ? 2
          : 1;

  // Level 1: Super Admin HOD Overview
  const {
    data: overviewData,
    loading: overviewLoading,
    error: overviewError,
    refetch: refetchOverview,
  } = useQuery(ACADEMIC_HIERARCHY_OVERVIEW_QUERY, {
    skip: currentLevel !== 1,
    fetchPolicy: "cache-and-network",
  });

  // Level 2: Department Professors
  const activeDepartmentId =
    selectedDepartment?.departmentId ?? (effectiveScope === "hod" ? initialDepartmentId : null);

  const {
    data: deptProfData,
    loading: deptProfLoading,
    error: deptProfError,
  } = useQuery(DEPARTMENT_PROFESSORS_QUERY, {
    variables: { departmentId: activeDepartmentId ?? undefined },
    skip: currentLevel !== 2,
    fetchPolicy: "cache-and-network",
  });

  // Level 3 & 4: Professor & Subject Overview + Student Academic Table
  const activeProfessorId =
    effectiveScope === "professor"
      ? initialProfessorId
      : selectedProfessor?.professorId ?? null;

  const {
    data: profOverviewData,
    loading: profOverviewLoading,
    error: profOverviewError,
  } = useQuery(PROFESSOR_ACADEMIC_OVERVIEW_QUERY, {
    variables: {
      professorId: activeProfessorId ?? undefined,
      courseId: selectedCourseId ?? undefined,
      search: searchTerm.trim() || undefined,
      page,
      pageSize: 15,
    },
    skip: currentLevel !== 3,
    fetchPolicy: "cache-and-network",
  });

  const sortedStudents = useMemo(() => {
    const rows = [...(profOverviewData?.professorAcademicOverview?.students ?? [])];
    rows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "string" && typeof bv === "string") {
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
    return rows;
  }, [profOverviewData, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === "studentName");
    }
  };

  const overview = overviewData?.academicHierarchyOverview;
  const deptProf = deptProfData?.departmentProfessors;
  const profOverview = profOverviewData?.professorAcademicOverview;
  const totalPages = profOverview
    ? Math.max(1, Math.ceil(profOverview.totalStudentRows / profOverview.pageSize))
    : 1;

  return (
    <div className="lms-hierarchy-shell">
      {/* Breadcrumb Navigation */}
      <nav className="lms-breadcrumb" aria-label="Academic hierarchy breadcrumb">
        {effectiveScope === "super_admin" && (
          <button
            type="button"
            className={`lms-crumb-btn ${currentLevel === 1 ? "active" : ""}`}
            onClick={() => {
              setSelectedDepartment(null);
              setSelectedProfessor(null);
              setSelectedCourseId(null);
              setPage(1);
            }}
          >
            Academic Overview
          </button>
        )}

        {(effectiveScope === "hod" || selectedDepartment) && (
          <>
            {effectiveScope === "super_admin" && <ChevronRight size={14} className="muted" />}
            <button
              type="button"
              className={`lms-crumb-btn ${currentLevel === 2 ? "active" : ""}`}
              onClick={() => {
                setSelectedProfessor(null);
                setSelectedCourseId(null);
                setPage(1);
              }}
            >
              {selectedDepartment
                ? `${selectedDepartment.hodName} (${selectedDepartment.departmentName})`
                : deptProf?.department?.name || "My Department"}
            </button>
          </>
        )}

        {currentLevel === 3 && (
          <>
            {(effectiveScope === "super_admin" || effectiveScope === "hod") && (
              <ChevronRight size={14} className="muted" />
            )}
            <span className="lms-crumb-btn active">
              {profOverview?.professor?.fullName || selectedProfessor?.fullName || "Professor Overview"}
            </span>
          </>
        )}
      </nav>

      {/* LEVEL 1: SUPER ADMIN HOD OVERVIEW */}
      {currentLevel === 1 && (
        <>
          {overviewError && (
            <div className="notice-box danger" role="alert">
              {overviewError.message}
            </div>
          )}

          {overviewLoading && !overview ? (
            <AcademicHierarchyOverviewSkeleton
              showDepartmentActionHint={effectiveScope === "super_admin"}
            />
          ) : overview ? (
            <>
              <section className="lms-kpi-grid" aria-label="Institution academic metrics">
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <Users size={15} /> Total HODs
                  </div>
                  <div className="lms-kpi-value">{overview.kpis.totalHods}</div>
                </div>
                {effectiveScope === "super_admin" ? (
                  <button
                    type="button"
                    className="lms-kpi-card lms-kpi-card-interactive"
                    onClick={() => setShowDepartmentModal(true)}
                    aria-label={`Manage Departments (${overview.kpis.totalDepartments})`}
                    title="Click to add, edit, or delete departments"
                  >
                    <div className="lms-kpi-card-header-row">
                      <span className="lms-kpi-label">
                        <Building2 size={15} /> Departments
                      </span>
                      <span className="lms-kpi-action-hint">
                        <Pencil size={11} /> Manage
                      </span>
                    </div>
                    <div className="lms-kpi-value">{overview.kpis.totalDepartments}</div>
                  </button>
                ) : (
                  <div className="lms-kpi-card">
                    <div className="lms-kpi-label">
                      <Building2 size={15} /> Departments
                    </div>
                    <div className="lms-kpi-value">{overview.kpis.totalDepartments}</div>
                  </div>
                )}
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <GraduationCap size={15} /> Professors
                  </div>
                  <div className="lms-kpi-value">{overview.kpis.totalProfessors}</div>
                </div>
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <BookOpen size={15} /> Subjects / Courses
                  </div>
                  <div className="lms-kpi-value">{overview.kpis.totalCourses}</div>
                </div>
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <Users size={15} /> Students
                  </div>
                  <div className="lms-kpi-value">{overview.kpis.totalStudents}</div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h3>Department Heads (HOD Overview)</h3>
                    <p className="card-subtitle">
                      Select an HOD to inspect their department's professors, subjects, and student progress.
                    </p>
                  </div>
                </div>

                {overview.hods.length === 0 ? (
                  <div className="empty-state">No HOD accounts found.</div>
                ) : (
                  <div className="lms-entity-grid">
                    {overview.hods.map(
                      (h: {
                        hodId: number;
                        hodName: string;
                        hodEmail: string;
                        photoUrl: string;
                        departmentId: number | null;
                        departmentName: string;
                        departmentCode: string;
                        professorCount: number;
                        courseCount: number;
                        studentCount: number;
                      }) => (
                        <button
                          key={h.hodId}
                          type="button"
                          className="lms-entity-card"
                          disabled={!h.departmentId}
                          onClick={() => {
                            if (!h.departmentId) return;
                            setSelectedDepartment({
                              departmentId: h.departmentId,
                              departmentName: h.departmentName,
                              hodName: h.hodName,
                            });
                          }}
                        >
                          <div className="lms-entity-card-top">
                            <div className="lms-avatar-md">
                              {resolveProfilePhotoUrl(h.photoUrl) ? (
                                <img src={resolveProfilePhotoUrl(h.photoUrl)!} alt={h.hodName} />
                              ) : (
                                <span>{getInitials(h.hodName)}</span>
                              )}
                            </div>
                            <div className="lms-entity-card-title">
                              <strong>{h.hodName}</strong>
                              <span className="muted text-xs">{h.hodEmail}</span>
                            </div>
                            <span className="erp-code-pill">{h.departmentCode}</span>
                          </div>
                          <div className="lms-entity-card-dept">{h.departmentName}</div>
                          <div className="lms-entity-stats">
                            <span>
                              <strong>{h.professorCount}</strong> Professors
                            </span>
                            <span>
                              <strong>{h.courseCount}</strong> Subjects
                            </span>
                            <span>
                              <strong>{h.studentCount}</strong> Students
                            </span>
                          </div>
                        </button>
                      )
                    )}
                  </div>
                )}
              </section>
            </>
          ) : null}
        </>
      )}

      {/* LEVEL 2: DEPARTMENT PROFESSORS */}
      {currentLevel === 2 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>
                {deptProf?.department?.name || "Department"} — Faculty Directory
              </h3>
              <p className="card-subtitle">
                {deptProf?.hodName ? `HOD: ${deptProf.hodName} · ` : ""}
                Select a professor to inspect assigned subjects, enrolled students, and academic progress.
              </p>
            </div>
          </div>

          {deptProfError && (
            <div className="notice-box danger" role="alert">
              {deptProfError.message}
            </div>
          )}

          {deptProfLoading && !deptProf ? (
            <TableSkeleton
              ariaLabel="Loading department professors"
              rows={4}
              columns={[
                { label: "Professor", kind: "two-line" },
                { label: "ID", kind: "pill" },
                { label: "Assigned Subjects", kind: "text" },
                { label: "Students", kind: "numeric" },
                { label: "Academic Activity", kind: "text" },
              ]}
            />
          ) : deptProf?.professors?.length === 0 ? (
            <div className="empty-state">No professors assigned to this department yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Professor</th>
                    <th>Professor ID</th>
                    <th>Designation</th>
                    <th>Assigned Subjects</th>
                    <th className="col-numeric">Enrolled Students</th>
                    <th>Academic Activity</th>
                    <th className="col-action">Explore</th>
                  </tr>
                </thead>
                <tbody>
                  {deptProf?.professors?.map(
                    (p: {
                      professorId: number;
                      fullName: string;
                      email: string;
                      professorCode: string;
                      designation: string;
                      subjectCount: number;
                      subjectCodes: string[];
                      enrolledStudentCount: number;
                      materialCount: number;
                      assignmentCount: number;
                      examCount: number;
                    }) => (
                      <tr key={p.professorId}>
                        <td>
                          <div className="cell-primary">{p.fullName}</div>
                          <div className="muted text-xs">{p.email}</div>
                        </td>
                        <td>
                          <span className="erp-code-pill">{p.professorCode}</span>
                        </td>
                        <td>{p.designation}</td>
                        <td>
                          <div className="lms-pill-row">
                            {p.subjectCodes.length > 0 ? (
                              p.subjectCodes.map((code) => (
                                <span key={code} className="erp-badge erp-badge-neutral">
                                  {code}
                                </span>
                              ))
                            ) : (
                              <span className="muted text-xs">None</span>
                            )}
                          </div>
                        </td>
                        <td className="col-numeric">{p.enrolledStudentCount}</td>
                        <td className="text-xs">
                          {p.materialCount} notes · {p.assignmentCount} assignments · {p.examCount} exams
                        </td>
                        <td className="col-action">
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              setSelectedProfessor({
                                professorId: p.professorId,
                                fullName: p.fullName,
                              });
                              setSelectedCourseId(null);
                              setPage(1);
                            }}
                          >
                            View Subjects
                          </button>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* LEVEL 3 & 4: PROFESSOR SUBJECTS + STUDENT ACADEMIC OVERVIEW */}
      {currentLevel === 3 && (
        <>
          {profOverviewError && (
            <div className="notice-box danger" role="alert">
              {profOverviewError.message}
            </div>
          )}

          {profOverview && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h3>
                    {profOverview.professor.fullName}{" "}
                    <span className="erp-code-pill">{profOverview.professor.professorCode}</span>
                  </h3>
                  <p className="card-subtitle">
                    {profOverview.professor.designation} · {profOverview.professor.departmentName} ·{" "}
                    {profOverview.uniqueStudentCount} unique enrolled students across{" "}
                    {profOverview.subjects.length} subject{profOverview.subjects.length === 1 ? "" : "s"}
                  </p>
                </div>
              </div>

              {/* Subject Filter Chips & Stats */}
              <div className="lms-subject-filter-bar" role="group" aria-label="Filter by subject">
                <button
                  type="button"
                  className={`lms-subject-chip ${selectedCourseId === null ? "active" : ""}`}
                  onClick={() => {
                    setSelectedCourseId(null);
                    setPage(1);
                  }}
                >
                  All Subjects ({profOverview.subjects.length})
                </button>
                {profOverview.subjects.map(
                  (s: {
                    courseId: number;
                    code: string;
                    name: string;
                    enrolledCount: number;
                    materialCount: number;
                    assignmentCount: number;
                    examCount: number;
                    assignmentCompletionPercent: number;
                  }) => (
                    <div key={s.courseId} className="lms-subject-chip-wrap">
                      <button
                        type="button"
                        className={`lms-subject-chip ${selectedCourseId === s.courseId ? "active" : ""}`}
                        onClick={() => {
                          setSelectedCourseId(s.courseId);
                          setPage(1);
                        }}
                      >
                        <strong>{s.code}</strong> · {s.name} ({s.enrolledCount} stu ·{" "}
                        {s.assignmentCompletionPercent}% assign)
                      </button>
                      <Link
                        className="lms-subject-open-link"
                        to={`/courses/${s.courseId}`}
                        title={`Open ${s.code} workspace`}
                      >
                        Open
                      </Link>
                    </div>
                  )
                )}
              </div>
            </section>
          )}

          {/* Level 4: Student Academic Overview Table */}
          <section className="card">
            <div className="card-header">
              <div>
                <h3>Student Academic Overview</h3>
                <p className="card-subtitle">
                  Track notes reading progress, assignment completion, and online Q&amp;A status. Click the eye icon for full individual analysis.
                </p>
              </div>
              <div className="toolbar">
                <div className="lms-search-box">
                  <Search size={15} className="muted" />
                  <input
                    type="search"
                    className="erp-input"
                    placeholder="Search student name, ID, or course..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
            </div>

            {profOverviewLoading && !profOverview ? (
              <TableSkeleton
                ariaLabel="Loading student academic overview"
                rows={5}
                columns={[
                  { label: "Student", kind: "two-line" },
                  { label: "Course", kind: "pill" },
                  { label: "Notes", kind: "progress" },
                  { label: "Assignments", kind: "text" },
                  { label: "Online Q&A", kind: "text" },
                  { label: "Overall", kind: "progress" },
                  { label: "Inspect", kind: "actions" },
                ]}
              />
            ) : sortedStudents.length === 0 ? (
              <div className="empty-state">No enrolled students match the current filter.</div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>
                          <button
                            type="button"
                            className="lms-sort-btn"
                            onClick={() => toggleSort("studentName")}
                          >
                            Student <ArrowUpDown size={13} />
                          </button>
                        </th>
                        <th>Subject</th>
                        <th>
                          <button
                            type="button"
                            className="lms-sort-btn"
                            onClick={() => toggleSort("notesProgressPercent")}
                          >
                            Notes Read <ArrowUpDown size={13} />
                          </button>
                        </th>
                        <th>
                          <button
                            type="button"
                            className="lms-sort-btn"
                            onClick={() => toggleSort("assignmentCompletionPercent")}
                          >
                            Assignments <ArrowUpDown size={13} />
                          </button>
                        </th>
                        <th>Online Q&amp;A</th>
                        <th>
                          <button
                            type="button"
                            className="lms-sort-btn"
                            onClick={() => toggleSort("overallProgressPercent")}
                          >
                            Overall <ArrowUpDown size={13} />
                          </button>
                        </th>
                        <th className="col-action">Analysis</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedStudents.map((row) => (
                        <tr key={`${row.studentId}-${row.courseId}`}>
                          <td>
                            <div className="cell-primary">{row.studentName}</div>
                            <div className="muted text-xs">
                              {row.studentCode} · {row.studentEmail}
                            </div>
                          </td>
                          <td>
                            <span className="erp-code-pill">{row.courseCode}</span>
                            <div className="muted text-xs">{row.courseName}</div>
                          </td>
                          <td className="erp-progress-cell">
                            <div className="erp-progress-label">{row.notesProgressPercent}%</div>
                            <div className="progress-track">
                              <div
                                className="progress-fill"
                                style={{ width: `${row.notesProgressPercent}%` }}
                              />
                            </div>
                          </td>
                          <td className="cell-nowrap">
                            {row.completedAssignments}/{row.totalAssignments} ({row.assignmentCompletionPercent}%)
                          </td>
                          <td className="cell-nowrap">
                            {row.completedExams}/{row.totalExams} ({row.examCompletionPercent}%)
                          </td>
                          <td className="erp-progress-cell">
                            <div className="erp-progress-label">{row.overallProgressPercent}%</div>
                            <div className="progress-track">
                              <div
                                className="progress-fill"
                                style={{ width: `${row.overallProgressPercent}%` }}
                              />
                            </div>
                          </td>
                          <td className="col-action">
                            <button
                              type="button"
                              className="btn btn-sm lms-eye-btn"
                              aria-label={`View academic analysis for ${row.studentName}`}
                              title="View individual student academic analysis"
                              onClick={() =>
                                setAnalysisTarget({
                                  studentId: row.studentId,
                                  professorId: profOverview?.professor?.professorId ?? null,
                                  courseId: selectedCourseId ?? row.courseId,
                                })
                              }
                            >
                              <Eye size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="lms-pagination">
                    <span className="muted text-xs">
                      Page {page} of {totalPages} ({profOverview?.totalStudentRows ?? 0} records)
                    </span>
                    <div className="toolbar">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      <StudentAcademicAnalysisModal
        studentId={analysisTarget?.studentId ?? null}
        professorId={analysisTarget?.professorId ?? null}
        courseId={analysisTarget?.courseId ?? null}
        onClose={() => setAnalysisTarget(null)}
      />

      {effectiveScope === "super_admin" && (
        <DepartmentManagementModal
          open={showDepartmentModal}
          onClose={() => setShowDepartmentModal(false)}
          onChanged={() => {
            void refetchOverview();
          }}
        />
      )}
    </div>
  );
};
