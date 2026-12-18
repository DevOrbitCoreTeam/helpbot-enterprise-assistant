import React, { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import {
  COURSE_DETAIL_QUERY,
  CREATE_ACTIVITY_MUTATION,
  GRADE_SUBMISSION_MUTATION,
  REGISTER_FOR_COURSE_MUTATION,
  SUBMIT_ACTIVITY_MUTATION,
} from "../graphql/operations";
import { StatusChip } from "../components/StatusChip";

export const CourseDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const courseId = Number(id);

  const { data, loading, error, refetch } = useQuery(COURSE_DETAIL_QUERY, {
    variables: { id: courseId },
    skip: !courseId,
  });

  const [registerCourse] = useMutation(REGISTER_FOR_COURSE_MUTATION);
  const [createActivity] = useMutation(CREATE_ACTIVITY_MUTATION);
  const [submitActivity] = useMutation(SUBMIT_ACTIVITY_MUTATION);
  const [gradeSubmission] = useMutation(GRADE_SUBMISSION_MUTATION);

  const [newActTitle, setNewActTitle] = useState("");
  const [newActInstr, setNewActInstr] = useState("");
  const [newActQuestions, setNewActQuestions] = useState("");
  const [newActMarks, setNewActMarks] = useState("20");
  const [answersMap, setAnswersMap] = useState<Record<number, string[]>>({});
  const [gradeMap, setGradeMap] = useState<Record<number, { marks: string; feedback: string }>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const course = data?.course;
  const canManage = user?.role === "hod" || user?.role === "professor";

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const questions = newActQuestions
      .split("\n")
      .map((q) => q.trim())
      .filter(Boolean);
    if (!newActTitle.trim() || questions.length === 0) return;
    await createActivity({
      variables: {
        courseId,
        input: {
          title: newActTitle.trim(),
          instructions: newActInstr.trim(),
          questions,
          maxMarks: Number(newActMarks) || 20,
          isPublished: true,
        },
      },
    });
    setNewActTitle("");
    setNewActInstr("");
    setNewActQuestions("");
    await refetch();
    setNotice("Activity created and published.");
  };

  const handleSubmitAnswers = async (activityId: number, questionCount: number) => {
    const ans = answersMap[activityId] || Array(questionCount).fill("");
    await submitActivity({ variables: { activityId, answers: ans } });
    await refetch();
    setNotice("Activity submitted successfully.");
  };

  const handleGrade = async (submissionId: number) => {
    const g = gradeMap[submissionId];
    if (!g) return;
    await gradeSubmission({
      variables: {
        submissionId,
        marksAwarded: Number(g.marks) || 0,
        feedback: g.feedback || "",
      },
    });
    await refetch();
    setNotice("Submission graded.");
  };

  if (loading && !course) {
    return (
      <div className="cd-page">
        <div className="cd-card">Loading course...</div>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="cd-page">
        <div className="cd-alert cd-alert-danger">{error?.message || "Course not found."}</div>
      </div>
    );
  }

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>
            {course.code} — {course.name}
          </h1>
          <p className="cd-page-subtitle">
            Professor: {course.professorName} · {course.academicYear} · {course.duration}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <StatusChip status={course.status} />
          {user?.role === "student" && !course.isRegistered && (
            <button
              type="button"
              className="cd-btn cd-btn-primary"
              onClick={async () => {
                await registerCourse({ variables: { courseId } });
                await refetch();
                setNotice("Enrolled in course.");
              }}
            >
              Register Now
            </button>
          )}
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/courses")}
          >
            Back to Courses
          </button>
        </div>
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      <div className="cd-card">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Overview & Learning Material</h2>
        <p>{course.description || "No description provided."}</p>
        {course.learningMaterial && (
          <pre className="cd-pre-block">{course.learningMaterial}</pre>
        )}
        {user?.role === "student" && course.isRegistered && (
          <div style={{ marginTop: "0.75rem", fontWeight: 600 }}>
            Your Course Progress: {course.progressPercent}%
          </div>
        )}
      </div>

      {canManage && (
        <div className="cd-card" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>
            Enrolled Students ({course.enrolledStudents.length})
          </h2>
          {course.enrolledStudents.length === 0 ? (
            <p style={{ color: "var(--cd-text-secondary)" }}>No students enrolled yet.</p>
          ) : (
            <ul>
              {course.enrolledStudents.map(
                (s: { id: number; studentName: string; studentCode?: string; progressPercent: number }) => (
                  <li key={s.id}>
                    {s.studentName} ({s.studentCode || "Student"}) — {s.progressPercent}% progress
                  </li>
                )
              )}
            </ul>
          )}
        </div>
      )}

      {canManage && (
        <form onSubmit={handleCreateActivity} className="cd-card cd-form" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Add Course Activity</h2>
          <div className="cd-form-grid">
            <div className="cd-field">
              <label htmlFor="act-title">Activity Title</label>
              <input
                id="act-title"
                required
                value={newActTitle}
                onChange={(e) => setNewActTitle(e.target.value)}
              />
            </div>
            <div className="cd-field">
              <label htmlFor="act-marks">Max Marks</label>
              <input
                id="act-marks"
                type="number"
                min={1}
                value={newActMarks}
                onChange={(e) => setNewActMarks(e.target.value)}
              />
            </div>
          </div>
          <div className="cd-field">
            <label htmlFor="act-instr">Instructions</label>
            <input
              id="act-instr"
              value={newActInstr}
              onChange={(e) => setNewActInstr(e.target.value)}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="act-qs">Questions (one per line)</label>
            <textarea
              id="act-qs"
              rows={3}
              required
              value={newActQuestions}
              onChange={(e) => setNewActQuestions(e.target.value)}
              placeholder="Explain relational normalization..."
            />
          </div>
          <div>
            <button type="submit" className="cd-btn cd-btn-primary">
              Publish Activity
            </button>
          </div>
        </form>
      )}

      <div style={{ marginTop: "1rem", display: "grid", gap: "1rem" }}>
        {course.activities.map(
          (act: {
            id: number;
            title: string;
            instructions: string;
            questions: string[];
            maxMarks: number;
            mySubmission?: {
              status: string;
              marksAwarded?: number | null;
              feedback: string;
            } | null;
            submissions: Array<{
              id: number;
              studentName: string;
              answers: string[];
              status: string;
              marksAwarded?: number | null;
              feedback: string;
            }>;
          }) => (
            <div key={act.id} className="cd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 style={{ margin: 0 }}>{act.title}</h3>
                <span className="cd-chip cd-chip-neutral">Max {act.maxMarks} marks</span>
              </div>
              {act.instructions && (
                <p style={{ color: "var(--cd-text-secondary)" }}>{act.instructions}</p>
              )}

              {user?.role === "student" && course.isRegistered && (
                <div>
                  {act.mySubmission ? (
                    <div className="cd-alert cd-alert-info">
                      <strong>Status:</strong> {act.mySubmission.status}
                      {act.mySubmission.marksAwarded !== null &&
                        act.mySubmission.marksAwarded !== undefined &&
                        ` · Score: ${act.mySubmission.marksAwarded} / ${act.maxMarks}`}
                      {act.mySubmission.feedback && ` · Feedback: ${act.mySubmission.feedback}`}
                    </div>
                  ) : (
                    <div className="cd-form">
                      {act.questions.map((q, idx) => (
                        <div key={idx} className="cd-field">
                          <label>
                            Q{idx + 1}. {q}
                          </label>
                          <textarea
                            rows={2}
                            value={(answersMap[act.id] || [])[idx] || ""}
                            onChange={(e) => {
                              const prev = [...(answersMap[act.id] || Array(act.questions.length).fill(""))];
                              prev[idx] = e.target.value;
                              setAnswersMap({ ...answersMap, [act.id]: prev });
                            }}
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        className="cd-btn cd-btn-primary cd-btn-sm"
                        onClick={() => handleSubmitAnswers(act.id, act.questions.length)}
                      >
                        Submit Answers
                      </button>
                    </div>
                  )}
                </div>
              )}

              {canManage && act.submissions.length > 0 && (
                <div style={{ marginTop: "0.75rem" }}>
                  <strong>Submissions ({act.submissions.length})</strong>
                  {act.submissions.map((sub) => (
                    <div key={sub.id} className="cd-sub-card">
                      <div>
                        <strong>{sub.studentName}</strong> · <StatusChip status={sub.status} />
                        {sub.marksAwarded !== null && sub.marksAwarded !== undefined && (
                          <span> · {sub.marksAwarded}/{act.maxMarks}</span>
                        )}
                      </div>
                      <ol style={{ margin: "0.4rem 0" }}>
                        {sub.answers.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ol>
                      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                        <input
                          type="number"
                          placeholder="Marks"
                          style={{ width: "90px" }}
                          value={gradeMap[sub.id]?.marks ?? String(sub.marksAwarded ?? "")}
                          onChange={(e) =>
                            setGradeMap({
                              ...gradeMap,
                              [sub.id]: {
                                marks: e.target.value,
                                feedback: gradeMap[sub.id]?.feedback ?? sub.feedback,
                              },
                            })
                          }
                        />
                        <input
                          type="text"
                          placeholder="Feedback"
                          style={{ flex: 1, minWidth: "160px" }}
                          value={gradeMap[sub.id]?.feedback ?? sub.feedback}
                          onChange={(e) =>
                            setGradeMap({
                              ...gradeMap,
                              [sub.id]: {
                                marks: gradeMap[sub.id]?.marks ?? String(sub.marksAwarded ?? ""),
                                feedback: e.target.value,
                              },
                            })
                          }
                        />
                        <button
                          type="button"
                          className="cd-btn cd-btn-primary cd-btn-sm"
                          onClick={() => handleGrade(sub.id)}
                        >
                          Save Grade
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
};
