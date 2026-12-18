import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  EXAM_DETAIL_QUERY,
  SAVE_EXAM_PROGRESS_MUTATION,
  START_EXAM_ATTEMPT_MUTATION,
  SUBMIT_EXAM_ATTEMPT_MUTATION,
} from "../graphql/operations";
import { StatusChip } from "../components/StatusChip";

export const ExamAttemptPage: React.FC = () => {
  const { id } = useParams();
  const examId = Number(id);
  const navigate = useNavigate();

  const { data, loading, error, refetch } = useQuery(EXAM_DETAIL_QUERY, {
    variables: { id: examId },
    skip: !examId,
  });

  const [startAttempt, { loading: starting }] = useMutation(START_EXAM_ATTEMPT_MUTATION);
  const [saveProgress, { loading: saving }] = useMutation(SAVE_EXAM_PROGRESS_MUTATION);
  const [submitAttempt, { loading: submitting }] = useMutation(SUBMIT_EXAM_ATTEMPT_MUTATION);

  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const exam = data?.exam;
  const attempt = exam?.myAttempt;

  useEffect(() => {
    if (!attempt?.answers) return;
    const map: Record<number, string> = {};
    for (const a of attempt.answers) {
      map[a.questionId] = a.answerText || "";
    }
    setAnswers(map);
  }, [attempt]);

  const toAnswerInputs = () =>
    (exam?.questions ?? []).map((q: { id: number }) => ({
      questionId: q.id,
      answerText: answers[q.id] || "",
    }));

  const handleStart = async () => {
    setNotice(null);
    await startAttempt({ variables: { examId } });
    await refetch();
  };

  const handleSave = async () => {
    setNotice(null);
    await saveProgress({ variables: { examId, answers: toAnswerInputs() } });
    setNotice("Progress saved.");
  };

  const handleSubmit = async () => {
    setNotice(null);
    await submitAttempt({ variables: { examId, answers: toAnswerInputs() } });
    await refetch();
    setNotice("Exam submitted.");
  };

  if (loading && !exam) {
    return (
      <div className="cd-page">
        <div className="cd-card">Loading exam...</div>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="cd-page">
        <div className="cd-alert cd-alert-danger">{error?.message || "Exam not found."}</div>
      </div>
    );
  }

  const isLocked = attempt?.status === "Submitted" || attempt?.status === "Evaluated";

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>{exam.title}</h1>
          <p className="cd-page-subtitle">
            {exam.courseCode} — {exam.courseName} · {exam.durationMinutes} minutes
          </p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/exams")}
        >
          Back to Exams
        </button>
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      {!attempt ? (
        <div className="cd-card">
          <p>{exam.instructions || "Click Start Exam when you are ready."}</p>
          <button
            type="button"
            className="cd-btn cd-btn-primary"
            onClick={handleStart}
            disabled={starting}
          >
            {starting ? "Starting..." : "Start Exam Attempt"}
          </button>
        </div>
      ) : (
        <div className="cd-card cd-form">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <strong>Attempt Status:</strong> <StatusChip status={attempt.status} />
            </div>
            {exam.resultsPublished && attempt.totalScore !== null && (
              <div>
                <strong>
                  Published Score: {attempt.totalScore} / {attempt.maxScore}
                </strong>
              </div>
            )}
          </div>

          {exam.questions.map(
            (
              q: {
                id: number;
                questionType: string;
                prompt: string;
                options: string[];
                marks: number;
              },
              idx: number
            ) => (
              <div key={q.id} className="cd-sub-card">
                <div style={{ fontWeight: 600, marginBottom: "0.45rem" }}>
                  Q{idx + 1}. {q.prompt} ({q.marks} marks)
                </div>
                {q.questionType === "mcq" || q.questionType === "true_false" ? (
                  <div style={{ display: "grid", gap: "0.35rem" }}>
                    {(q.options.length ? q.options : ["True", "False"]).map((opt) => (
                      <label key={opt} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={opt}
                          disabled={isLocked}
                          checked={(answers[q.id] || "") === opt}
                          onChange={() => setAnswers({ ...answers, [q.id]: opt })}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    disabled={isLocked}
                    value={answers[q.id] || ""}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="Write your answer..."
                  />
                )}
              </div>
            )
          )}

          {!isLocked && (
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                className="cd-btn cd-btn-secondary"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? "Saving..." : "Save Progress"}
              </button>
              <button
                type="button"
                className="cd-btn cd-btn-primary"
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting ? "Submitting..." : "Submit Exam"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
