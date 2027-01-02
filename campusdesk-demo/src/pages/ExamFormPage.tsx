import { extractReturnToFromState } from "../utils/navigation";
import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  COURSES_QUERY,
  CREATE_EXAM_MUTATION,
  EXAM_DETAIL_QUERY,
  EXAMS_QUERY,
  UPDATE_EXAM_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";

interface QuestionDraft {
  questionType: "mcq" | "true_false" | "short_answer";
  prompt: string;
  optionsText: string;
  correctAnswer: string;
  marks: number | string;
}

interface CourseOption {
  id: number;
  code: string;
  name: string;
}

interface StudentOption {
  id: number;
  fullName: string;
}

export const ExamFormPage: React.FC = () => {
  const { id } = useParams();
  const examId = id ? Number(id) : null;
  const isEdit = Boolean(examId);
  const navigate = useNavigate();
  const location = useLocation();
  const returnDestination = extractReturnToFromState(location.state) ?? "/exams";

  const { data: coursesData, error: coursesError } = useQuery(COURSES_QUERY, {
    fetchPolicy: "network-only",
  });
  const { data: studentsData, error: studentsError } = useQuery(USERS_QUERY, {
    variables: { role: "student" },
    fetchPolicy: "network-only",
  });
  const { data: examData, error: examError } = useQuery(EXAM_DETAIL_QUERY, {
    variables: { id: examId },
    skip: !isEdit,
    fetchPolicy: "network-only",
  });

  const [createExam] = useMutation(CREATE_EXAM_MUTATION);
  const [updateExam] = useMutation(UPDATE_EXAM_MUTATION);

  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const [error, setError] = useState("");
  useFeedbackToast({ error });

  const nowLocal = new Date().toISOString().slice(0, 16);
  const nextWeekLocal = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16);

  const [form, setForm] = useState({
    courseId: "" as string | number,
    title: "",
    description: "",
    instructions: "",
    durationMinutes: 30 as number | string,
    startAt: nowLocal,
    endAt: nextWeekLocal,
    isPublished: true,
    assignedStudentIds: [] as number[],
  });

  const [questions, setQuestions] = useState<QuestionDraft[]>([
    { questionType: "mcq", prompt: "", optionsText: "", correctAnswer: "", marks: 5 },
  ]);

  const courses: CourseOption[] = coursesData?.courses ?? [];
  const students: StudentOption[] = studentsData?.users ?? [];

  useEffect(() => {
    if (!isEdit && courses.length && !form.courseId) {
      setForm((prev) => ({ ...prev, courseId: courses[0].id }));
    }
  }, [isEdit, courses, form.courseId]);

  useEffect(() => {
    const e = examData?.exam;
    if (!e) return;
    setForm({
      courseId: e.courseId,
      title: e.title || "",
      description: e.description || "",
      instructions: e.instructions || "",
      durationMinutes: e.durationMinutes ?? 30,
      startAt: (e.startAt || "").slice(0, 16),
      endAt: (e.endAt || "").slice(0, 16),
      isPublished: Boolean(e.isPublished),
      assignedStudentIds: e.assignedStudentIds || [],
    });
    if (e.questions?.length) {
      setQuestions(
        e.questions.map(
          (q: {
            questionType: "mcq" | "true_false" | "short_answer";
            prompt: string;
            options: string[];
            correctAnswer?: string | null;
            marks: number;
          }) => ({
            questionType: q.questionType,
            prompt: q.prompt || "",
            optionsText: (q.options || []).join(", "),
            correctAnswer: q.correctAnswer || "",
            marks: q.marks,
          })
        )
      );
    }
  }, [examData]);

  useEffect(() => {
    const firstErr = coursesError || studentsError || examError;
    if (firstErr) {
      setError(firstErr.message || "Could not load exam form.");
    }
  }, [coursesError, studentsError, examError]);

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      { questionType: "mcq", prompt: "", optionsText: "", correctAnswer: "", marks: 5 },
    ]);
  };

  const toggleStudent = (studentId: number) => {
    setForm((prev) => {
      const exists = prev.assignedStudentIds.includes(studentId);
      return {
        ...prev,
        assignedStudentIds: exists
          ? prev.assignedStudentIds.filter((sid) => sid !== studentId)
          : [...prev.assignedStudentIds, studentId],
      };
    });
  };

  const updateQuestion = (idx: number, patch: Partial<QuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const formattedQuestions = questions.map((q) => ({
      questionType: q.questionType,
      prompt: q.prompt,
      options:
        q.questionType === "mcq"
          ? q.optionsText
              .split(",")
              .map((o) => o.trim())
              .filter(Boolean)
          : q.questionType === "true_false"
            ? ["True", "False"]
            : [],
      correctAnswer: q.questionType === "short_answer" ? "" : q.correctAnswer,
      marks: Number(q.marks),
    }));

    try {
      if (isEdit && examId) {
        await updateExam({
          variables: {
            id: examId,
            input: {
              title: form.title,
              description: form.description,
              instructions: form.instructions,
              durationMinutes: Number(form.durationMinutes),
              startAt: form.startAt,
              endAt: form.endAt,
              isPublished: form.isPublished,
              assignedStudentIds: form.assignedStudentIds,
              questions: formattedQuestions,
            },
          },
          refetchQueries: [{ query: EXAMS_QUERY }],
        });
      } else {
        await createExam({
          variables: {
            input: {
              courseId: Number(form.courseId),
              title: form.title,
              description: form.description,
              instructions: form.instructions,
              durationMinutes: Number(form.durationMinutes),
              startAt: form.startAt,
              endAt: form.endAt,
              isPublished: form.isPublished,
              assignedStudentIds: form.assignedStudentIds,
              questions: formattedQuestions,
            },
          },
          refetchQueries: [{ query: EXAMS_QUERY }],
        });
      }
      toast.success(isEdit ? "Examination updated successfully." : "Examination created successfully.");
      navigate(returnDestination);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save examination.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {error && (
        <div className="notice-box danger" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h3>{isEdit ? "Edit Online Examination" : "Create Online Examination"}</h3>
            <p className="card-subtitle">
              Configure exam schedule, assign students, and build MCQ, True/False, or Short-Answer
              questions.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div className="erp-form-grid">
            {!isEdit && (
              <label className="erp-field">
                <span className="erp-field-label">Course *</span>
                <select
                  value={form.courseId}
                  onChange={(e) => setForm({ ...form, courseId: Number(e.target.value) })}
                  className="erp-select"
                  required
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="erp-field">
              <span className="erp-field-label">Examination Title *</span>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="erp-input"
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Duration (Minutes) *</span>
              <input
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
                type="number"
                min="5"
                max="300"
                className="erp-input"
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Publication Status</span>
              <select
                value={form.isPublished ? "true" : "false"}
                onChange={(e) => setForm({ ...form, isPublished: e.target.value === "true" })}
                className="erp-select"
              >
                <option value="true">Published (Visible to Assigned Students)</option>
                <option value="false">Draft (Hidden)</option>
              </select>
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Start Date &amp; Time *</span>
              <input
                value={form.startAt}
                onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                type="datetime-local"
                className="erp-input"
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">End Date &amp; Time *</span>
              <input
                value={form.endAt}
                onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                type="datetime-local"
                className="erp-input"
                required
              />
            </label>
            <label className="erp-field full-span">
              <span className="erp-field-label">Description</span>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="erp-textarea"
              />
            </label>
            <label className="erp-field full-span">
              <span className="erp-field-label">Instructions</span>
              <textarea
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                className="erp-textarea"
              />
            </label>
            <div className="erp-field full-span">
              <span className="erp-field-label">
                Assign Students (leave unchecked to auto-assign enrolled course students)
              </span>
              <div className="toolbar">
                {students.map((s) => (
                  <label key={s.id} className="erp-checkbox-chip">
                    <input
                      type="checkbox"
                      checked={form.assignedStudentIds.includes(s.id)}
                      onChange={() => toggleStudent(s.id)}
                    />
                    <span>{s.fullName}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="card-header erp-section-gap">
            <h3>Examination Questions ({questions.length})</h3>
            <button type="button" className="btn btn-sm" onClick={addQuestion}>
              Add Question
            </button>
          </div>

          {questions.map((q, idx) => (
            <div key={idx} className="card-subtle">
              <div className="card-header">
                <strong>Question {idx + 1}</strong>
                {questions.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-subtle-danger"
                    onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="erp-form-grid">
                <label className="erp-field">
                  <span className="erp-field-label">Question Type</span>
                  <select
                    value={q.questionType}
                    onChange={(e) =>
                      updateQuestion(idx, {
                        questionType: e.target.value as QuestionDraft["questionType"],
                      })
                    }
                    className="erp-select"
                  >
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="true_false">True / False</option>
                    <option value="short_answer">Short Answer</option>
                  </select>
                </label>
                <label className="erp-field">
                  <span className="erp-field-label">Marks *</span>
                  <input
                    value={q.marks}
                    onChange={(e) => updateQuestion(idx, { marks: e.target.value })}
                    type="number"
                    min="1"
                    step="0.5"
                    className="erp-input"
                    required
                  />
                </label>
                <label className="erp-field full-span">
                  <span className="erp-field-label">Question Prompt *</span>
                  <textarea
                    value={q.prompt}
                    onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                    className="erp-textarea erp-textarea-compact"
                    required
                  />
                </label>
                {q.questionType === "mcq" && (
                  <label className="erp-field">
                    <span className="erp-field-label">Options (comma-separated) *</span>
                    <input
                      value={q.optionsText}
                      onChange={(e) => updateQuestion(idx, { optionsText: e.target.value })}
                      className="erp-input"
                      placeholder="Option A, Option B, Option C, Option D"
                      required
                    />
                  </label>
                )}
                {q.questionType !== "short_answer" && (
                  <label className="erp-field">
                    <span className="erp-field-label">Correct Answer *</span>
                    <input
                      value={q.correctAnswer}
                      onChange={(e) => updateQuestion(idx, { correctAnswer: e.target.value })}
                      className="erp-input"
                      placeholder={
                        q.questionType === "true_false" ? "True or False" : "Exact matching option"
                      }
                      required
                    />
                  </label>
                )}
              </div>
            </div>
          ))}

          <div className="erp-form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save Examination" : "Create Examination"}
            </button>
            <Link className="btn" to={returnDestination}>
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
};
