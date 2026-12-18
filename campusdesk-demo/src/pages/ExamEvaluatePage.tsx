import React, { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  EVALUATE_EXAM_ATTEMPT_MUTATION,
  EXAM_DETAIL_QUERY,
  PUBLISH_EXAM_RESULTS_MUTATION,
} from "../graphql/operations";
import { StatusChip } from "../components/StatusChip";

export const ExamEvaluatePage: React.FC = () => {
  const { id } = useParams();
  const examId = Number(id);
  const navigate = useNavigate();

  const { data, loading, error, refetch } = useQuery(EXAM_DETAIL_QUERY, {
    variables: { id: examId },
    skip: !examId,
  });

  const [evaluateAttempt] = useMutation(EVALUATE_EXAM_ATTEMPT_MUTATION);
  const [publishResults] = useMutation(PUBLISH_EXAM_RESULTS_MUTATION);
  const [scores, setScores] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const exam = data?.exam;

  const handleEvaluate = async (attempt: {
    id: number;
    answers: Array<{ questionId: number; marksAwarded?: number | null; feedback: string }>;
  }) => {
    const evaluations = attempt.answers.map((ans) => {
      const key = `${attempt.id}:${ans.questionId}`;
      const entry = scores[key];
      return {
        questionId: ans.questionId,
        marksAwarded: Number(entry?.marks ?? ans.marksAwarded ?? 0),
        feedback: entry?.feedback ?? ans.feedback ?? "",
      };
    });
    await evaluateAttempt({ variables: { attemptId: attempt.id, evaluations } });
    await refetch();
    setNotice("Attempt evaluated.");
  };

  const handlePublish = async () => {
    await publishResults({ variables: { examId } });
    await refetch();
    setNotice("Exam results published to students.");
  };

  if (loading && !exam) {
    return (
      <div className="cd-page">
        <div className="cd-card">Loading exam attempts...</div>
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

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Evaluate — {exam.title}</h1>
          <p className="cd-page-subtitle">
            {exam.courseCode} · {exam.attempts.length} attempt(s)
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {!exam.resultsPublished && (
            <button type="button" className="cd-btn cd-btn-primary" onClick={handlePublish}>
              Publish Results
            </button>
          )}
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/exams")}
          >
            Back to Exams
          </button>
        </div>
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      {exam.attempts.length === 0 ? (
        <div className="cd-card">No student attempts submitted yet.</div>
      ) : (
        <div style={{ display: "grid", gap: "1rem" }}>
          {exam.attempts.map(
            (att: {
              id: number;
              studentName: string;
              status: string;
              totalScore?: number | null;
              maxScore: number;
              answers: Array<{
                id: number;
                questionId: number;
                answerText: string;
                marksAwarded?: number | null;
                feedback: string;
              }>;
            }) => (
              <div key={att.id} className="cd-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong>{att.studentName}</strong> · <StatusChip status={att.status} />
                  </div>
                  <div>
                    Score: {att.totalScore ?? "—"} / {att.maxScore}
                  </div>
                </div>
                <div style={{ marginTop: "0.75rem", display: "grid", gap: "0.5rem" }}>
                  {att.answers.map((ans) => {
                    const q = exam.questions.find(
                      (qq: { id: number; prompt: string; marks: number }) =>
                        qq.id === ans.questionId
                    );
                    const key = `${att.id}:${ans.questionId}`;
                    return (
                      <div key={ans.id} className="cd-sub-card">
                        <div style={{ fontWeight: 600 }}>
                          {q?.prompt || `Question #${ans.questionId}`} ({q?.marks ?? 0} marks)
                        </div>
                        <p style={{ margin: "0.3rem 0" }}>Answer: {ans.answerText || "(blank)"}</p>
                        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                          <input
                            type="number"
                            step="0.5"
                            placeholder="Marks"
                            style={{ width: "90px" }}
                            value={scores[key]?.marks ?? String(ans.marksAwarded ?? 0)}
                            onChange={(e) =>
                              setScores({
                                ...scores,
                                [key]: {
                                  marks: e.target.value,
                                  feedback: scores[key]?.feedback ?? ans.feedback,
                                },
                              })
                            }
                          />
                          <input
                            type="text"
                            placeholder="Feedback"
                            style={{ flex: 1, minWidth: "160px" }}
                            value={scores[key]?.feedback ?? ans.feedback}
                            onChange={(e) =>
                              setScores({
                                ...scores,
                                [key]: {
                                  marks: scores[key]?.marks ?? String(ans.marksAwarded ?? 0),
                                  feedback: e.target.value,
                                },
                              })
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginTop: "0.75rem" }}>
                  <button
                    type="button"
                    className="cd-btn cd-btn-primary cd-btn-sm"
                    onClick={() => handleEvaluate(att)}
                  >
                    Save Evaluation
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
