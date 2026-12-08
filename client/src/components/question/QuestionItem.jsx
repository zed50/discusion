import React, { useState } from "react";
import { Link } from "react-router-dom";
import { formatRelativeTime } from "../../utils/helpers";
import TopicChip from "../topic/TopicChip";
import ReportButton from "../ReportButton";
import { useLanguage } from "../../i18n/LanguageContext";

export default function QuestionItem({ question }) {
    const { t, language } = useLanguage();
    const [vote, setVote] = useState(0);
    const answerCount = Number(question.answer_count || 0);

    const setVoteValue = (nextVote) => setVote((current) => current === nextVote ? 0 : nextVote);

    return (
        <article className="question-card">
            <div className="vote-column" aria-label={t("Question votes")}>
                <button type="button" aria-label={t("Upvote")} aria-pressed={vote === 1}
                    className={vote === 1 ? "vote-button voted" : "vote-button"} onClick={() => setVoteValue(1)}>▲</button>
                <span>{Number(question.vote_count || 0) + vote}</span>
                <button type="button" aria-label={t("Downvote")} aria-pressed={vote === -1}
                    className={vote === -1 ? "vote-button voted" : "vote-button"} onClick={() => setVoteValue(-1)}>▼</button>
            </div>
            <div className="question-content">
                {question.topic_name && <TopicChip topicName={question.topic_name} topicSlug={question.topic_slug}
                    customTopic={question.custom_topic} />}
                <Link to={`/question/${question.id}`} className="question-title-link">
                    <h2>{question.title}</h2>
                </Link>
                {question.description && question.description.trim() !== question.title.trim() && (
                    <p className="question-preview">{question.description}</p>
                )}
                <div className="question-footer">
                    {question.user_id ? (
                        <Link to={`/users/${question.user_id}`} className="question-author-group">
                            <span className="author-avatar">{question.author?.charAt(0)?.toUpperCase() || "?"}</span>
                            <span className="question-author">{question.author || t("Community member")}</span>
                        </Link>
                    ) : (
                        <>
                            <span className="author-avatar">{question.author?.charAt(0)?.toUpperCase() || "?"}</span>
                            <span className="question-author">{question.author || t("Community member")}</span>
                        </>
                    )}
                    <span className="meta-dot">·</span>
                    <time dateTime={question.created_at}>{formatRelativeTime(question.created_at, language)}</time>
                    <ReportButton itemType="question" />
                    <span className={answerCount ? "answer-status answered" : "answer-status unanswered"}>
                        {answerCount ? <><span aria-hidden="true">✓</span> {answerCount} {t(answerCount === 1 ? "answer" : "answers")}</> : t("No answers yet")}
                    </span>
                </div>
            </div>
        </article>
    );
}
