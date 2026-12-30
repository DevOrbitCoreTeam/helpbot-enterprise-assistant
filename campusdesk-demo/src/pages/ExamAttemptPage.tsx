import { useFeedbackToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ExamAttemptSkeleton } from "../components/Skeletons";
import {
  EXAM_DETAIL_QUERY,
  NOTIFICATIONS_QUERY,
  SAVE_EXAM_PROGRESS_MUTATION,
  START_EXAM_ATTEMPT_MUTATION,
  SUBMIT_EXAM_ATTEMPT_MUTATION,
} from "../graphql/operations";

interface ExamQuestion {
  id: number;
  questionType: string;
  prompt: string;
  options: string[];
  marks: number;
}

interface ExamAnswer {
  id: number;
  questionId: number;
  answerText: string;
  marksAwarded?: number | null;
  feedback?: string | null;
}

export const ExamAttemptPage: React.FC = () => {
  const { id } = useParams();
  const examId = Number(id);

  const { data, loading, error: loadError, refetch } = useQuery(EXAM_DETAIL_QUERY, {
    variables: { id: examId },
    skip: !examId,
    fetchPolicy: "network-only",
  });

  const [startAttemptMutation] = useMutation(START_EXAM_ATTEMPT_MUTATION);
  const [saveProgressMutation] = useMutation(SAVE_EXAM_PROGRESS_MUTATION);
  const [submitAttemptMutation] = useMutation(SUBMIT_EXAM_ATTEMPT_MUTATION);

  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});

  const exam = data?.exam;
  const questions: ExamQuestion[] = exam?.questions ?? [];
  const currentQuestion = questions[activeIndex] || null;
  const activeError = error || loadError?.message || "";

  useEffect(() => {
    if (!exam) return;
    const nextAnswers: Record<number, string> = {};
    for (const q of exam.questions || []) {
      const saved = (exam.myAttempt?.answers || []).find(
        (a: ExamAnswer) => a.questionId === q.id
      );
      nextAnswers[q.id] = saved ? saved.answerText : "";
    }
    setAnswers(nextAnswers);
  }, [exam]);

  const findAnswer = (qid: number): ExamAnswer | undefined =>
    (exam?.myAttempt?.answers || []).find((a: ExamAnswer) => a.questionId === qid);

  const toAnswerInputs = () =>
    questions.map((q) => ({
      questionId: q.id,
      answerText: answers[q.id] || "",
    }));

  const startAttempt = async () => {
    setStarting(true);
    setError("");
    try {
      await startAttemptMutation({ variables: { examId } });
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start examination.");
    } finally {
      setStarting(false);
    }
  };

  const saveProgress = async () => {
    setSaving(true);
    setError("");
    setSuccessMsg("");
    try {
      await saveProgressMutation({
        variables: { examId, answers: toAnswerInputs() },
      });
      setSuccessMsg("Examination progress saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save progress.");
    } finally {
      setSaving(false);
    }
  };

  const submitExam = async () => {
    if (submitting) return;
    setSubmitting(true);
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      await submitAttemptMutation({
        variables: { examId, answers: toAnswerInputs() },
        refetchQueries: [{ query: NOTIFICATIONS_QUERY }],
      });
      setSuccessMsg("Examination submitted successfully.");
      setSubmitDialogOpen(false);
      await refetch();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Submission failed.";
      setError(message);
      setDialogError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const closeSubmitDialog = () => {
    if (submitting) return;
    setSubmitDialogOpen(false);
    setDialogError("");
  };

  return (
    <div>
      {activeError && (
        <div className="notice-box danger" role="alert">
          {activeError}
        </div>
      )}
      {successMsg && (
        <div className="notice-box success" role="status">
          {successMsg}
        </div>
      )}
      {loading && !exam ? (
        <ExamAttemptSkeleton />
      ) : exam ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>
                <span className="erp-code-pill">{exam.courseCode}</span> {exam.title}
              </h3>
              <p className="card-subtitle">
                Duration: {exam.durationMinutes} min · {questions.length} Questions
              </p>
            </div>
            <Link className="btn btn-sm" to="/exams">
              Back to Exams
            </Link>
          </div>

          {exam.instructions && <p className="notice-box">{exam.instructions}</p>}

          {!exam.myAttempt ? (
            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={starting}
                onClick={startAttempt}
              >
                {starting ? "Starting..." : "Start Examination Attempt"}
              </button>
            </div>
          ) : exam.myAttempt.status !== "InProgress" ? (
            <div>
              <div className="notice-box success" role="status">
                <strong>Attempt Submitted:</strong> Status is{" "}
                <strong>{exam.myAttempt.status}</strong>.{" "}
                {exam.resultsPublished ? (
                  <>
                    Final Score:{" "}
                    <strong>
                      {exam.myAttempt.totalScore} / {exam.myAttempt.maxScore}
                    </strong>
                    .
                  </>
                ) : (
                  <>Results will appear here once released by your professor.</>
                )}
              </div>

              {exam.resultsPublished && (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Question</th>
                        <th>Your Answer</th>
                        <th className="col-numeric">Marks</th>
                        <th>Feedback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {questions.map((q) => {
                        const ans = findAnswer(q.id);
                        return (
                          <tr key={q.id}>
                            <td>{q.prompt}</td>
                            <td>{ans?.answerText || "—"}</td>
                            <td className="col-numeric">
                              {ans?.marksAwarded ?? 0} / {q.marks}
                            </td>
                            <td>{ans?.feedback || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="toolbar erp-q-nav" role="navigation" aria-label="Question navigator">
                {questions.map((q, idx) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`btn btn-sm ${idx === activeIndex ? "btn-primary" : ""}`}
                    onClick={() => setActiveIndex(idx)}
                  >
                    Q{idx + 1} {answers[q.id] ? "✓" : ""}
                  </button>
                ))}
              </div>

              {currentQuestion && (
                <div className="card-subtle">
                  <div className="card-header">
                    <strong>
                      Question {activeIndex + 1} of {questions.length}
                    </strong>
                    <span className="erp-badge erp-badge-info">
                      {currentQuestion.marks} Marks
                    </span>
                  </div>
                  <p className="erp-question-prompt">{currentQuestion.prompt}</p>

                  {currentQuestion.questionType === "mcq" ||
                  currentQuestion.questionType === "true_false" ? (
                    <div>
                      {(currentQuestion.options?.length
                        ? currentQuestion.options
                        : ["True", "False"]
                      ).map((opt) => (
                        <label
                          key={opt}
                          className={`exam-option-card ${
                            answers[currentQuestion.id] === opt ? "is-selected" : ""
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${currentQuestion.id}`}
                            value={opt}
                            checked={answers[currentQuestion.id] === opt}
                            onChange={() =>
                              setAnswers((prev) => ({ ...prev, [currentQuestion.id]: opt }))
                            }
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <textarea
                        value={answers[currentQuestion.id] || ""}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [currentQuestion.id]: e.target.value,
                          }))
                        }
                        className="erp-textarea"
                        placeholder="Write your short answer here..."
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="erp-form-actions erp-form-actions-between">
                <div className="toolbar">
                  <button
                    type="button"
                    className="btn"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={activeIndex >= questions.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(questions.length - 1, i + 1))}
                  >
                    Next
                  </button>
                  <button type="button" className="btn" disabled={saving} onClick={saveProgress}>
                    {saving ? "Saving..." : "Save Progress"}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting}
                  onClick={() => setSubmitDialogOpen(true)}
                >
                  Submit Final Examination
                </button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <ConfirmDialog
        open={submitDialogOpen}
        title="Submit final examination?"
        description="Your answers will be submitted and cannot be modified afterward."
        confirmLabel="Submit"
        loadingText="Submitting..."
        busy={submitting}
        errorMessage={dialogError}
        danger
        onConfirm={submitExam}
        onCancel={closeSubmitDialog}
      />
    </div>
  );
};
