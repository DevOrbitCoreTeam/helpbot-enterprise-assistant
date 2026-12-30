import { useFeedbackToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ExamEvaluateSkeleton } from "../components/Skeletons";
import { useMutation, useQuery } from "@apollo/client";
import {
  EVALUATE_EXAM_ATTEMPT_MUTATION,
  EXAM_DETAIL_QUERY,
  PUBLISH_EXAM_RESULTS_MUTATION,
} from "../graphql/operations";

interface ExamQuestion {
  id: number;
  questionType: string;
  prompt: string;
  marks: number;
}

interface AttemptAnswer {
  id: number;
  questionId: number;
  answerText: string;
  marksAwarded?: number | null;
  feedback?: string | null;
}

interface ExamAttempt {
  id: number;
  studentName: string;
  studentCode: string;
  status: string;
  totalScore?: number | null;
  maxScore: number;
  answers: AttemptAnswer[];
}

type EvalDraftMap = Record<number, Record<number, { marksAwarded: number | string; feedback: string }>>;

export const ExamEvaluatePage: React.FC = () => {
  const { id } = useParams();
  const examId = Number(id);

  const { data, loading, error: loadError, refetch } = useQuery(EXAM_DETAIL_QUERY, {
    variables: { id: examId },
    skip: !examId,
    fetchPolicy: "network-only",
  });

  const [evaluateAttempt] = useMutation(EVALUATE_EXAM_ATTEMPT_MUTATION);
  const [publishResultsMutation] = useMutation(PUBLISH_EXAM_RESULTS_MUTATION);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [evalDrafts, setEvalDrafts] = useState<EvalDraftMap>({});

  const exam = data?.exam;
  const questions: ExamQuestion[] = exam?.questions ?? [];
  const attempts: ExamAttempt[] = exam?.attempts ?? [];
  const activeError = error || loadError?.message || "";

  const getAns = (att: ExamAttempt, qid: number) =>
    (att.answers || []).find((a) => a.questionId === qid);

  useEffect(() => {
    if (!exam) return;
    const nextDrafts: EvalDraftMap = {};
    for (const att of exam.attempts || []) {
      nextDrafts[att.id] = {};
      for (const q of exam.questions || []) {
        const a = (att.answers || []).find((ans: AttemptAnswer) => ans.questionId === q.id);
        nextDrafts[att.id][q.id] = {
          marksAwarded: a?.marksAwarded ?? 0,
          feedback: a?.feedback || "",
        };
      }
    }
    setEvalDrafts(nextDrafts);
  }, [exam]);

  const updateDraft = (
    attemptId: number,
    questionId: number,
    patch: Partial<{ marksAwarded: number | string; feedback: string }>
  ) => {
    setEvalDrafts((prev) => ({
      ...prev,
      [attemptId]: {
        ...(prev[attemptId] || {}),
        [questionId]: {
          marksAwarded: prev[attemptId]?.[questionId]?.marksAwarded ?? 0,
          feedback: prev[attemptId]?.[questionId]?.feedback ?? "",
          ...patch,
        },
      },
    }));
  };

  const saveEvaluation = async (attemptId: number) => {
    setError("");
    setSuccessMsg("");
    const evaluations = Object.entries(evalDrafts[attemptId] || {}).map(([qid, vals]) => ({
      questionId: Number(qid),
      marksAwarded: Number(vals.marksAwarded),
      feedback: vals.feedback || "",
    }));
    try {
      await evaluateAttempt({ variables: { attemptId, evaluations } });
      setSuccessMsg("Attempt evaluation saved.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    }
  };

  const publishResults = async () => {
    setError("");
    setSuccessMsg("");
    try {
      await publishResultsMutation({ variables: { examId } });
      setSuccessMsg("Examination results published to students.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish results.");
    }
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
        <ExamEvaluateSkeleton />
      ) : exam ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Evaluate: {exam.title}</h3>
              <p className="card-subtitle">
                {exam.courseCode} · Results Status:{" "}
                <strong>
                  {exam.resultsPublished ? "Published to Students" : "Not Yet Published"}
                </strong>
              </p>
            </div>
            <div className="toolbar">
              <Link className="btn btn-sm" to="/exams">
                Back to Exams
              </Link>
              {!exam.resultsPublished && (
                <button type="button" className="btn btn-sm btn-primary" onClick={publishResults}>
                  Publish Results
                </button>
              )}
            </div>
          </div>

          {!attempts.length && (
            <div className="empty-state">No student attempts recorded yet.</div>
          )}

          {attempts.map((att) => (
            <div key={att.id} className="card-subtle">
              <div className="card-header">
                <div>
                  <strong>{att.studentName}</strong>
                  <span className="muted text-xs erp-inline-meta">{att.studentCode}</span>
                </div>
                <div className="toolbar">
                  <span className="erp-badge erp-badge-info">{att.status}</span>
                  <span className="erp-badge erp-badge-success">
                    Total: {att.totalScore ?? 0} / {att.maxScore}
                  </span>
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Question</th>
                      <th>Type</th>
                      <th>Student Answer</th>
                      <th>Marks Awarded</th>
                      <th>Feedback</th>
                    </tr>
                  </thead>
                  <tbody>
                    {questions.map((q) => {
                      const draft = evalDrafts[att.id]?.[q.id] || {
                        marksAwarded: getAns(att, q.id)?.marksAwarded ?? 0,
                        feedback: getAns(att, q.id)?.feedback || "",
                      };
                      return (
                        <tr key={q.id}>
                          <td>{q.prompt}</td>
                          <td className="cell-nowrap">{q.questionType}</td>
                          <td>{getAns(att, q.id)?.answerText || "—"}</td>
                          <td className="cell-nowrap">
                            <input
                              value={draft.marksAwarded}
                              onChange={(e) =>
                                updateDraft(att.id, q.id, { marksAwarded: e.target.value })
                              }
                              type="number"
                              min="0"
                              max={q.marks}
                              step="0.5"
                              className="erp-input erp-input-marks"
                              aria-label="Marks awarded"
                            />
                            <span className="muted text-xs erp-inline-meta-tight">
                              / {q.marks}
                            </span>
                          </td>
                          <td>
                            <input
                              value={draft.feedback}
                              onChange={(e) =>
                                updateDraft(att.id, q.id, { feedback: e.target.value })
                              }
                              className="erp-input erp-input-feedback"
                              aria-label="Question feedback"
                              placeholder="Optional feedback"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="erp-form-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => saveEvaluation(att.id)}
                >
                  Save Attempt Evaluation
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
};
