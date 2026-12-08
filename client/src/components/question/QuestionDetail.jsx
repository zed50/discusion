import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchAnswers } from "../../api/answerAPI";
import { createComment, getQuestionComments } from "../../api/commentAPI";
import { formatRelativeTime } from "../../utils/helpers";
import AnswerList from "../answer/AnswerList";
import NewAnswer from "../answer/NewAnswer";
import TopicChip from "../topic/TopicChip";
import ReportButton from "../ReportButton";
import { useLanguage } from "../../i18n/LanguageContext";

export default function QuestionDetail({ question, currentUser }) {
    const { t, language } = useLanguage();
    const [answers, setAnswers] = useState(null);
    const [error, setError] = useState("");
    const [comments, setComments] = useState(null);
    const [commentText, setCommentText] = useState("");
    const [commentError, setCommentError] = useState("");
    const [postingComment, setPostingComment] = useState(false);

    const loadAnswers = useCallback(async () => {
        try {
            const data = await fetchAnswers(question.id);
            setAnswers(data);
            setError("");
        } catch (loadError) {
            console.error("Failed to load answers:", loadError);
            setError(t("We couldn't load answers right now. Please try again."));
        }
    }, [question.id, t]);

    useEffect(() => { loadAnswers(); }, [loadAnswers]);

    const loadComments = useCallback(async () => {
        try {
            setComments(await getQuestionComments(question.id));
            setCommentError("");
        } catch (loadError) {
            console.error("Failed to load discussion comments:", loadError);
            setCommentError(t(loadError.message || "Could not load comments."));
        }
    }, [question.id, t]);

    useEffect(() => { loadComments(); }, [loadComments]);

    const submitComment = async (event) => {
        event.preventDefault();
        if (!currentUser?.token || !commentText.trim() || postingComment) return;
        setPostingComment(true);
        setCommentError("");
        try {
            const created = await createComment({
                questionId: question.id,
                content: commentText.trim()
            }, currentUser.token);
            setComments((current) => [...(current || []), created]);
            setCommentText("");
        } catch (postError) {
            console.error("Failed to post comment:", postError);
            setCommentError(t(postError.message || "Could not post your comment."));
        } finally {
            setPostingComment(false);
        }
    };

    return (
        <article className="detail-page">
            <Link to="/" className="back-link">← {t("Back to questions")}</Link>
            <section className="detail-question">
                {question.topic_name && <TopicChip topicName={question.topic_name} topicSlug={question.topic_slug}
                    customTopic={question.custom_topic} />}
                <h1>{question.title}</h1>
                <div className="detail-author">
                    {question.user_id ? (
                        <Link to={`/users/${question.user_id}`} className="detail-author-link">
                            <span className="author-avatar">{question.author?.charAt(0)?.toUpperCase() || "?"}</span>
                            <strong>{question.author || t("Community member")}</strong>
                        </Link>
                    ) : (
                        <>
                            <span className="author-avatar">{question.author?.charAt(0)?.toUpperCase() || "?"}</span>
                            <strong>{question.author || t("Community member")}</strong>
                        </>
                    )}
                    <span>{t("asked")} {formatRelativeTime(question.created_at, language)}</span>
                </div>
                <div className="detail-report"><ReportButton itemType="question" /></div>
                {question.description && question.description.trim() !== question.title.trim() && (
                    <p className="detail-description">{question.description}</p>
                )}
            </section>
            <section className="answers-section">
                <h2>{answers ? `${answers.length} ${t(answers.length === 1 ? "answer" : "answers")}` : t("Answers")}</h2>
                {error ? <p className="error-message">{error}</p> : answers === null ? <p>{t("Loading answers...")}</p> : <AnswerList answers={answers} />}
                <div className="answer-compose">
                    <h3>{t("Your answer")}</h3>
                    {currentUser?.token ? (
                        <NewAnswer questionId={question.id} currentUser={currentUser} onAnswerPosted={loadAnswers} />
                    ) : (
                        <p className="login-prompt-text">{t("Please")} <Link to="/login" state={{ from: `/question/${question.id}` }}>{t("log in")}</Link> {t("to post an answer.")}</p>
                    )}
                </div>
            </section>
            <section className="answers-section comments-section">
                <h2>{t("Comments")}</h2>
                {commentError && <p className="error-message" role="alert">{commentError}</p>}
                {comments === null
                    ? <p>{t("Loading comments...")}</p>
                    : comments.length
                        ? <ol className="discussion-comments">
                            {comments.map((comment) => (
                                <li key={comment.id}>
                                    <strong>{comment.author || t("Community member")}</strong>
                                    <p>{comment.content}</p>
                                    <small>{formatRelativeTime(comment.created_at, language)}</small>
                                </li>
                            ))}
                        </ol>
                        : <p className="empty-state">{t("No comments yet.")}</p>}
                {currentUser?.token && (
                    <form className="new-answer-form" onSubmit={submitComment}>
                        <textarea
                            value={commentText}
                            onChange={(event) => setCommentText(event.target.value)}
                            placeholder={t("Write a comment...")}
                            maxLength={2000}
                            required
                        />
                        <button className="button button-primary" type="submit" disabled={postingComment || !commentText.trim()}>
                            {t(postingComment ? "Posting..." : "Post Comment")}
                        </button>
                    </form>
                )}
            </section>
        </article>
    );
}
