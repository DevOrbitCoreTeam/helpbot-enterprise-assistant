import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  COURSE_DETAIL_QUERY,
  CREATE_ACTIVITY_MUTATION,
  GRADE_SUBMISSION_MUTATION,
  REGISTER_FOR_COURSE_MUTATION,
  SUBMIT_ACTIVITY_MUTATION,
} from "../graphql/operations";
import { useAuth } from "../context/AuthContext";

interface ActivitySubmission {
  id: number;
  studentName: string;
  answers: string[];
  status: string;
  marksAwarded?: number | null;
  feedback?: string | null;
}

interface CourseActivity {
  id: number;
  title: string;
  instructions?: string | null;
  questions: string[];
  maxMarks: number;
  deadline?: string | null;
  isPublished: boolean;
  mySubmission?: {
    id: number;
    answers: string[];
    status: string;
    marksAwarded?: number | null;
    feedback?: string | null;
  } | null;
  submissions?: ActivitySubmission[];
}

export const CourseDetailPage: React.FC = () => {
  const { id } = useParams();
  const courseId = Number(id);
  const { user } = useAuth();
  const role = user?.role || "student";
  const canManage = role === "hod" || role === "professor";

  const { data, loading, error: queryError, refetch } = useQuery(COURSE_DETAIL_QUERY, {
    variables: { id: courseId },
  });

  const [registerForCourse] = useMutation(REGISTER_FOR_COURSE_MUTATION);
  const [createActivityMutation] = useMutation(CREATE_ACTIVITY_MUTATION);
  const [submitActivityMutation] = useMutation(SUBMIT_ACTIVITY_MUTATION);
  const [gradeSubmissionMutation] = useMutation(GRADE_SUBMISSION_MUTATION);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showNewActivity, setShowNewActivity] = useState(false);

  const [studentAnswers, setStudentAnswers] = useState<Record<number, string[]>>({});
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<number, { marksAwarded: number; feedback: string }>
  >({});

  const [newAct, setNewAct] = useState({
    title: "",
    instructions: "",
    questionsText: "",
    maxMarks: 10,
    deadline: "",
    isPublished: true,
  });

  const course = data?.course;

  useEffect(() => {
    if (!course) return;
    const nextAnswers: Record<number, string[]> = {};
    const nextGrades: Record<number, { marksAwarded: number; feedback: string }> = {};
    for (const act of (course.activities || []) as CourseActivity[]) {
      const existing = act.mySubmission?.answers || [];
      nextAnswers[act.id] = act.questions.map((_, i) => existing[i] || "");
      for (const sub of act.submissions || []) {
        nextGrades[sub.id] = {
          marksAwarded: sub.marksAwarded ?? 0,
          feedback: sub.feedback || "",
        };
      }
    }
    setStudentAnswers(nextAnswers);
    setGradeDrafts(nextGrades);
  }, [course]);

  const handleRegisterNow = async () => {
    setError("");
    setSuccessMsg("");
    try {
      await registerForCourse({ variables: { courseId } });
      setSuccessMsg("Registered for course.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    const questions = newAct.questionsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await createActivityMutation({
        variables: {
          courseId,
          input: {
            title: newAct.title,
            instructions: newAct.instructions,
            questions,
            maxMarks: Number(newAct.maxMarks),
            deadline: newAct.deadline || undefined,
            isPublished: newAct.isPublished,
          },
        },
      });
      setNewAct({
        title: "",
        instructions: "",
        questionsText: "",
        maxMarks: 10,
        deadline: "",
        isPublished: true,
      });
      setShowNewActivity(false);
      setSuccessMsg("Activity created successfully.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create activity.");
    }
  };

  const handleSubmitStudentActivity = async (act: CourseActivity) => {
    setError("");
    setSuccessMsg("");
    try {
      await submitActivityMutation({
        variables: {
          activityId: act.id,
          answers: studentAnswers[act.id] || [],
        },
      });
      setSuccessMsg(`Submitted answers for "${act.title}".`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    }
  };

  const handleGradeSub = async (subId: number) => {
    setError("");
    setSuccessMsg("");
    const draft = gradeDrafts[subId] || { marksAwarded: 0, feedback: "" };
    try {
      await gradeSubmissionMutation({
        variables: {
          submissionId: subId,
          marksAwarded: Number(draft.marksAwarded),
          feedback: draft.feedback,
        },
      });
      setSuccessMsg("Grade and feedback saved.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save grade.");
    }
  };

  return (
    <div>
      {(error || queryError) && (
        <div className="notice-box danger" role="alert">
          {error || queryError?.message}
        </div>
      )}
      {successMsg && (
        <div className="notice-box success" role="status">
          {successMsg}
        </div>
      )}
      {loading && (
        <div className="loading-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>Loading course workspace...</span>
        </div>
      )}

      {!loading && course && (
        <>
          <section className="card">
            <div className="card-header">
              <div>
                <h3>
                  <span className="erp-code-pill">{course.code}</span> {course.name}
                </h3>
                <p className="card-subtitle">
                  Professor: {course.professorName} · {course.departmentName || "General"} ·{" "}
                  {course.duration}
                </p>
              </div>
              <div className="toolbar">
                <Link className="btn btn-sm" to="/courses">
                  Back to Courses
                </Link>
                {role === "student" && !course.isRegistered && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={handleRegisterNow}
                  >
                    Register for Course
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setShowNewActivity((prev) => !prev)}
                  >
                    {showNewActivity ? "Close Activity Form" : "Add Q&A Activity"}
                  </button>
                )}
              </div>
            </div>

            <p className="erp-mb-4">{course.description || "No description provided."}</p>
            {course.learningMaterial && (
              <div className="notice-box erp-prewrap">
                <strong>Learning Material:</strong>
                <br />
                {course.learningMaterial}
              </div>
            )}
            {role === "student" && course.isRegistered && (
              <div className="erp-progress-box">
                <div className="erp-progress-label">
                  Course Progress: {course.progressPercent || 0}% ({course.registrationStatus})
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${course.progressPercent || 0}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {canManage && showNewActivity && (
            <section className="card">
              <div className="card-header">
                <h3>Create Question-and-Answer Activity</h3>
              </div>
              <form onSubmit={handleCreateActivity}>
                <div className="erp-form-grid">
                  <label className="erp-field">
                    <span className="erp-field-label">Activity Title *</span>
                    <input
                      className="erp-input"
                      value={newAct.title}
                      onChange={(e) => setNewAct({ ...newAct, title: e.target.value })}
                      required
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Maximum Marks *</span>
                    <input
                      type="number"
                      min="1"
                      step="0.5"
                      className="erp-input"
                      value={newAct.maxMarks}
                      onChange={(e) => setNewAct({ ...newAct, maxMarks: Number(e.target.value) })}
                      required
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Deadline</span>
                    <input
                      type="date"
                      className="erp-input"
                      value={newAct.deadline}
                      onChange={(e) => setNewAct({ ...newAct, deadline: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Publish Immediately</span>
                    <select
                      className="erp-select"
                      value={String(newAct.isPublished)}
                      onChange={(e) =>
                        setNewAct({ ...newAct, isPublished: e.target.value === "true" })
                      }
                    >
                      <option value="true">Published</option>
                      <option value="false">Draft</option>
                    </select>
                  </label>
                  <label className="erp-field full-span">
                    <span className="erp-field-label">Instructions</span>
                    <textarea
                      className="erp-textarea"
                      value={newAct.instructions}
                      onChange={(e) => setNewAct({ ...newAct, instructions: e.target.value })}
                    />
                  </label>
                  <label className="erp-field full-span">
                    <span className="erp-field-label">Questions (one per line) *</span>
                    <textarea
                      className="erp-textarea"
                      placeholder="Enter each question on a new line..."
                      value={newAct.questionsText}
                      onChange={(e) => setNewAct({ ...newAct, questionsText: e.target.value })}
                      required
                    />
                  </label>
                </div>
                <div className="erp-form-actions">
                  <button type="submit" className="btn btn-primary">
                    Publish Activity
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setShowNewActivity(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="card">
            <div className="card-header">
              <h3>Course Q&amp;A Activities</h3>
            </div>
            {!course.activities?.length && (
              <div className="empty-state">No activities created for this course yet.</div>
            )}

            {(course.activities as CourseActivity[] | undefined)?.map((act) => (
              <div key={act.id} className="card-subtle">
                <div className="card-header">
                  <div>
                    <h3>{act.title}</h3>
                    <p className="card-subtitle">
                      Max Marks: {act.maxMarks} · Deadline: {act.deadline || "Open"}
                    </p>
                  </div>
                  <span
                    className={`erp-badge ${
                      act.isPublished ? "erp-badge-success" : "erp-badge-neutral"
                    }`}
                  >
                    {act.isPublished ? "Published" : "Draft"}
                  </span>
                </div>
                {act.instructions && <p className="muted erp-mb-3">{act.instructions}</p>}

                {role === "student" ? (
                  !course.isRegistered ? (
                    <div className="muted">Register for this course to submit answers.</div>
                  ) : (
                    <div>
                      {act.questions.map((q, idx) => (
                        <div key={idx} className="erp-field erp-mb-3">
                          <span className="erp-field-label">
                            Q{idx + 1}. {q}
                          </span>
                          <textarea
                            className="erp-textarea erp-textarea-compact"
                            placeholder="Write your answer..."
                            value={studentAnswers[act.id]?.[idx] ?? ""}
                            onChange={(e) => {
                              const next = [...(studentAnswers[act.id] || [])];
                              next[idx] = e.target.value;
                              setStudentAnswers({ ...studentAnswers, [act.id]: next });
                            }}
                          />
                        </div>
                      ))}
                      <div className="toolbar">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => handleSubmitStudentActivity(act)}
                        >
                          {act.mySubmission ? "Update Submission" : "Submit Answers"}
                        </button>
                        {act.mySubmission && (
                          <span className="erp-badge erp-badge-info">
                            {act.mySubmission.status}
                            {act.mySubmission.marksAwarded !== null &&
                              act.mySubmission.marksAwarded !== undefined && (
                                <>
                                  {" "}
                                  · Score: {act.mySubmission.marksAwarded} / {act.maxMarks}
                                </>
                              )}
                          </span>
                        )}
                      </div>
                      {act.mySubmission?.feedback && (
                        <p className="notice-box success erp-mt-3 erp-mb-0">
                          <strong>Professor Feedback:</strong> {act.mySubmission.feedback}
                        </p>
                      )}
                    </div>
                  )
                ) : (
                  <>
                    <ol className="erp-question-list">
                      {act.questions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ol>
                    {!act.submissions?.length ? (
                      <div className="muted">No student submissions yet.</div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Student</th>
                              <th>Answers</th>
                              <th>Status</th>
                              <th>Marks &amp; Feedback</th>
                              <th className="col-action">Grade</th>
                            </tr>
                          </thead>
                          <tbody>
                            {act.submissions.map((sub) => (
                              <tr key={sub.id}>
                                <td className="cell-primary">{sub.studentName}</td>
                                <td>
                                  {sub.answers.map((ans, i) => (
                                    <div key={i} className="erp-answer-item">
                                      <strong>A{i + 1}:</strong> {ans}
                                    </div>
                                  ))}
                                </td>
                                <td>
                                  <span
                                    className={`erp-badge ${
                                      sub.status === "Graded"
                                        ? "erp-badge-success"
                                        : "erp-badge-warning"
                                    }`}
                                  >
                                    {sub.status}
                                  </span>
                                </td>
                                <td>
                                  <div className="toolbar">
                                    <input
                                      type="number"
                                      min="0"
                                      max={act.maxMarks}
                                      step="0.5"
                                      className="erp-input erp-input-marks"
                                      aria-label="Marks awarded"
                                      placeholder="Marks"
                                      value={gradeDrafts[sub.id]?.marksAwarded ?? 0}
                                      onChange={(e) =>
                                        setGradeDrafts({
                                          ...gradeDrafts,
                                          [sub.id]: {
                                            marksAwarded: Number(e.target.value),
                                            feedback: gradeDrafts[sub.id]?.feedback || "",
                                          },
                                        })
                                      }
                                    />
                                    <input
                                      className="erp-input erp-input-feedback"
                                      aria-label="Grading feedback"
                                      placeholder="Feedback"
                                      value={gradeDrafts[sub.id]?.feedback ?? ""}
                                      onChange={(e) =>
                                        setGradeDrafts({
                                          ...gradeDrafts,
                                          [sub.id]: {
                                            marksAwarded: gradeDrafts[sub.id]?.marksAwarded ?? 0,
                                            feedback: e.target.value,
                                          },
                                        })
                                      }
                                    />
                                  </div>
                                </td>
                                <td className="col-action">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    onClick={() => handleGradeSub(sub.id)}
                                  >
                                    Save Grade
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
};
