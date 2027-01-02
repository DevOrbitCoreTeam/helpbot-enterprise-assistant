import React from "react";
import { useQuery } from "@apollo/client";
import { Link } from "react-router-dom";
import { COURSES_QUERY } from "../graphql/operations";

interface AssignmentCourse {
  id: number;
  code: string;
  name: string;
  departmentName?: string | null;
  professorName: string;
}

const workspaceDescriptions: Record<string, string> = {
  "Create Assignment": "Choose a course to create and publish an assignment or save it as a draft.",
  Submissions: "Choose a course to review student submissions and their current status.",
  "AI Evaluation": "Choose a course to review submissions. AI scores are not available in the current assignment data.",
  Grading: "Choose a course to review submissions and enter marks and feedback.",
  "My Submissions": "Choose a course to upload a PDF, confirm submissions, and check their status.",
  "Marks & Feedback": "Choose a course to review your evaluated assignments and instructor feedback.",
};

export const AssignmentWorkspacePage: React.FC<{ title: string }> = ({ title }) => {
  const { data, loading, error } = useQuery<{ courses: AssignmentCourse[] }>(COURSES_QUERY);
  const courses = data?.courses ?? [];
  const courseQuery = title === "Create Assignment"
    ? "?tab=assignments&action=create"
    : "?tab=assignments";

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3>{title}</h3>
          <p className="card-subtitle">
            {workspaceDescriptions[title] ?? "Choose a course to open its assignment workspace."}
          </p>
        </div>
      </div>

      {loading && <p role="status">Loading courses…</p>}
      {error && (
        <div className="notice-box danger" role="alert">
          Could not load courses: {error.message}
        </div>
      )}
      {!loading && !error && courses.length === 0 && (
        <div className="empty-state">No courses are available for your account.</div>
      )}
      {!loading && !error && courses.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Course</th>
                <th>Department</th>
                <th>Professor</th>
                <th className="col-action">Action</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((course) => (
                <tr key={course.id}>
                  <td>
                    <div className="cell-primary">{course.name}</div>
                    <span className="erp-code-pill">{course.code}</span>
                  </td>
                  <td>{course.departmentName || "General"}</td>
                  <td>{course.professorName}</td>
                  <td className="col-action">
                    <Link
                      className="btn btn-sm btn-primary"
                      to={`/courses/${course.id}${courseQuery}`}
                      aria-label={`Open ${course.code} assignments for ${title}`}
                    >
                      Open assignments
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
