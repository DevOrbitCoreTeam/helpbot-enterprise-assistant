import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  COURSES_QUERY,
  CREATE_EXAM_MUTATION,
  EXAM_DETAIL_QUERY,
  UPDATE_EXAM_MUTATION,
} from "../graphql/operations";

interface QuestionDraft {
  questionType: "mcq" | "true_false" | "short_answer";
  prompt: string;
  optionsText: string;
  correctAnswer: string;
  marks: string;
}

export const ExamFormPage: React.FC = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data: coursesData } = useQuery(COURSES_QUERY);
  const { data: examData } = useQuery(EXAM_DETAIL_QUERY, {
    variables: { id: Number(id) },
    skip: !isEdit,
  });

  const [createExam, { loading: creating }] = useMutation(CREATE_EXAM_MUTATION);
  const [updateExam, { loading: updating }] = useMutation(UPDATE_EXAM_MUTATION);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    courseId: "",
    title: "",
    description: "",
    instructions: "Answer all questions before submitting.",
    durationMinutes: "60",
    startAt: "2026-01-01T09:00:00Z",
    endAt: "2027-12-31T23:59:00Z",
    isPublished: true,
  });

  const [questions, setQuestions] = useState<QuestionDraft[]>([
    {
      questionType: "mcq",
      prompt: "",
      optionsText: "Option A\nOption B\nOption C",
      correctAnswer: "Option A",
      marks: "5",
    },
  ]);

  useEffect(() => {
    const ex = examData?.exam;
    if (!ex) return;
    setForm({
      courseId: String(ex.courseId),
      title: ex.title,
      description: ex.description || "",
      instructions: ex.instructions || "",
      durationMinutes: String(ex.durationMinutes),
      startAt: ex.startAt,
      endAt: ex.endAt,
      isPublished: ex.isPublished,
    });
    if (ex.questions?.length) {
      setQuestions(
        ex.questions.map(
          (q: {
            questionType: "mcq" | "true_false" | "short_answer";
            prompt: string;
            options: string[];
            correctAnswer?: string | null;
            marks: number;
          }) => ({
            questionType: q.questionType,
            prompt: q.prompt,
            optionsText: (q.options || []).join("\n"),
            correctAnswer: q.correctAnswer || "",
            marks: String(q.marks),
          })
        )
      );
    }
  }, [examData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const formattedQuestions = questions.map((q) => ({
        questionType: q.questionType,
        prompt: q.prompt.trim(),
        options:
          q.questionType === "mcq"
            ? q.optionsText
                .split("\n")
                .map((o) => o.trim())
                .filter(Boolean)
            : q.questionType === "true_false"
              ? ["True", "False"]
              : [],
        correctAnswer: q.questionType === "short_answer" ? "" : q.correctAnswer.trim(),
        marks: Number(q.marks) || 5,
      }));

      if (isEdit) {
        await updateExam({
          variables: {
            id: Number(id),
            input: {
              title: form.title,
              description: form.description,
              instructions: form.instructions,
              durationMinutes: Number(form.durationMinutes) || 60,
              startAt: form.startAt,
              endAt: form.endAt,
              isPublished: form.isPublished,
              questions: formattedQuestions,
            },
          },
        });
      } else {
        await createExam({
          variables: {
            input: {
              courseId: Number(form.courseId),
              title: form.title,
              description: form.description,
              instructions: form.instructions,
              durationMinutes: Number(form.durationMinutes) || 60,
              startAt: form.startAt,
              endAt: form.endAt,
              isPublished: form.isPublished,
              questions: formattedQuestions,
            },
          },
        });
      }
      navigate("/exams");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save exam.");
    }
  };

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>{isEdit ? "Edit Examination" : "Create Examination"}</h1>
          <p className="cd-page-subtitle">Configure exam timing, publication, and questions</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/exams")}
        >
          Back to Exams
        </button>
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}

      <form onSubmit={handleSubmit} className="cd-card cd-form">
        <div className="cd-form-grid">
          {!isEdit && (
            <div className="cd-field">
              <label htmlFor="ex-course">Course</label>
              <select
                id="ex-course"
                required
                value={form.courseId}
                onChange={(e) => setForm({ ...form, courseId: e.target.value })}
              >
                <option value="">Select course</option>
                {(coursesData?.courses ?? []).map((c: { id: number; code: string; name: string }) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="cd-field">
            <label htmlFor="ex-title">Exam Title</label>
            <input
              id="ex-title"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="ex-dur">Duration (minutes)</label>
            <input
              id="ex-dur"
              type="number"
              min={5}
              required
              value={form.durationMinutes}
              onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="ex-start">Start At (ISO)</label>
            <input
              id="ex-start"
              required
              value={form.startAt}
              onChange={(e) => setForm({ ...form, startAt: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="ex-end">End At (ISO)</label>
            <input
              id="ex-end"
              required
              value={form.endAt}
              onChange={(e) => setForm({ ...form, endAt: e.target.value })}
            />
          </div>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <input
            type="checkbox"
            checked={form.isPublished}
            onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
          />
          <span>Published to assigned students</span>
        </label>

        <h2 style={{ fontSize: "1rem", margin: "0.75rem 0 0.25rem" }}>Questions</h2>
        {questions.map((q, idx) => (
          <div key={idx} className="cd-sub-card cd-form">
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>Question {idx + 1}</strong>
              {questions.length > 1 && (
                <button
                  type="button"
                  className="cd-btn cd-btn-danger cd-btn-sm"
                  onClick={() => setQuestions(questions.filter((_, i) => i !== idx))}
                >
                  Remove
                </button>
              )}
            </div>
            <div className="cd-form-grid">
              <div className="cd-field">
                <label>Type</label>
                <select
                  value={q.questionType}
                  onChange={(e) => {
                    const next = [...questions];
                    next[idx] = {
                      ...q,
                      questionType: e.target.value as QuestionDraft["questionType"],
                    };
                    setQuestions(next);
                  }}
                >
                  <option value="mcq">Multiple Choice (MCQ)</option>
                  <option value="true_false">True / False</option>
                  <option value="short_answer">Short Answer (Subjective)</option>
                </select>
              </div>
              <div className="cd-field">
                <label>Marks</label>
                <input
                  type="number"
                  min={1}
                  value={q.marks}
                  onChange={(e) => {
                    const next = [...questions];
                    next[idx] = { ...q, marks: e.target.value };
                    setQuestions(next);
                  }}
                />
              </div>
            </div>
            <div className="cd-field">
              <label>Prompt</label>
              <input
                required
                value={q.prompt}
                onChange={(e) => {
                  const next = [...questions];
                  next[idx] = { ...q, prompt: e.target.value };
                  setQuestions(next);
                }}
              />
            </div>
            {q.questionType === "mcq" && (
              <div className="cd-field">
                <label>Options (one per line)</label>
                <textarea
                  rows={3}
                  value={q.optionsText}
                  onChange={(e) => {
                    const next = [...questions];
                    next[idx] = { ...q, optionsText: e.target.value };
                    setQuestions(next);
                  }}
                />
              </div>
            )}
            {q.questionType !== "short_answer" && (
              <div className="cd-field">
                <label>Correct Answer</label>
                <input
                  value={q.correctAnswer}
                  onChange={(e) => {
                    const next = [...questions];
                    next[idx] = { ...q, correctAnswer: e.target.value };
                    setQuestions(next);
                  }}
                />
              </div>
            )}
          </div>
        ))}

        <div>
          <button
            type="button"
            className="cd-btn cd-btn-secondary cd-btn-sm"
            onClick={() =>
              setQuestions([
                ...questions,
                {
                  questionType: "short_answer",
                  prompt: "",
                  optionsText: "",
                  correctAnswer: "",
                  marks: "5",
                },
              ])
            }
          >
            + Add Question
          </button>
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            disabled={creating || updating}
          >
            {creating || updating ? "Saving..." : isEdit ? "Update Exam" : "Create Exam"}
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/exams")}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
