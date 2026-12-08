import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { getQuestions, getTopics } from "../../api/questionAPI";
import { CATEGORY_NAME_BY_SLUG } from "../../utils/topicCategories";
import QuestionItem from "./QuestionItem";
import { useLanguage } from "../../i18n/LanguageContext";

const sortOptions = [
    { label: "All Questions", value: "all" },
    { label: "Answered", value: "answered" },
    { label: "Newest", value: "newest" },
    { label: "Unanswered", value: "unanswered" },
];

export default function FeedPage({ user }) {
    const { t } = useLanguage();
    const { slug } = useParams();
    const { searchQuery = "", onAsk } = useOutletContext();
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedSort = searchParams.get("sort") || "all";
    const sort = sortOptions.some((option) => option.value === requestedSort) ? requestedSort : "all";
    const [questions, setQuestions] = useState(null);
    const [topics, setTopics] = useState(null);
    const [error, setError] = useState("");
    const [topicsError, setTopicsError] = useState("");
    const requestSequence = useRef(0);
    const topic = topics?.find((item) => item.slug === slug);

    const loadTopicList = useCallback(async () => {
        try {
            const data = await getTopics();
            if (!Array.isArray(data)) throw new Error("The topics response is invalid.");
            setTopics(data);
            setTopicsError("");
        } catch (loadError) {
            console.error("Failed to load topic details:", loadError);
            setTopicsError(t("We couldn't load this topic. Please try again."));
        }
    }, [t]);

    useEffect(() => {
        loadTopicList();
    }, [loadTopicList]);

    useEffect(() => {
        let active = true;
        const requestId = ++requestSequence.current;
        setQuestions(null);
        setError("");
        getQuestions(slug, sort, undefined, searchQuery.trim()).then((data) => {
            if (active && requestId === requestSequence.current) {
                if (!Array.isArray(data)) throw new Error("The questions response is invalid.");
                setQuestions(data);
                setError("");
            }
        }).catch((loadError) => {
            console.error("Failed to load questions:", loadError);
            if (active && requestId === requestSequence.current) {
                setQuestions([]);
                setError(t("Unable to load questions. Please try again."));
            }
        });
        return () => { active = false; };
    }, [slug, sort, searchQuery, t]);

    const retryQuestions = () => {
        const requestId = ++requestSequence.current;
        setQuestions(null);
        setError("");
        getQuestions(slug, sort, undefined, searchQuery.trim()).then((data) => {
            if (requestId === requestSequence.current) {
                setQuestions(Array.isArray(data) ? data : []);
            }
        }).catch((loadError) => {
            console.error("Failed to retry questions:", loadError);
            if (requestId === requestSequence.current) {
                setQuestions([]);
                setError(t("Unable to load questions. Please try again."));
            }
        });
    };

    const filteredQuestions = questions || [];

    const changeSort = (value) => {
        const next = new URLSearchParams(searchParams);
        if (value === "all") next.delete("sort");
        else if (value === "newest") next.set("sort", value);
        else next.set("sort", value);
        setSearchParams(next);
    };

    if (slug && topicsError) {
        return <section className="page-panel" role="alert"><p>{topicsError}</p><button type="button" className="button button-outline" onClick={loadTopicList}>{t("Retry")}</button></section>;
    }
    if (slug && !topics) {
        return <section className="page-panel"><p>{t("Loading topic...")}</p></section>;
    }
    if (slug && !topic) {
        return <section className="page-panel"><h1>{t("Topic not found")}</h1><p>{t("We couldn't find that topic.")}</p><Link to="/topics">{t("Browse topics")}</Link></section>;
    }

    const topicCategoryName = topic
        ? t(topic.category || CATEGORY_NAME_BY_SLUG[topic.category_slug] || topic.category_slug)
        : "";
    const reminder = topic && (
        topic.category_slug === "great-minds" ||
        topic.category_slug === "war-peace" ||
        topic.slug === "human-rights"
    );
    const askTopicPath = topic ? `/ask?topic=${encodeURIComponent(topic.slug)}` : "/ask";

    return (
        <div className="feed-page">
            {slug && topic && (
                <>
                    <nav className="topic-breadcrumb" aria-label={t("Breadcrumb")}>
                        <Link to="/topics">{t("Topics")}</Link><span aria-hidden="true">›</span>
                        <Link to={`/topics#${topic.category_slug}`}>{topicCategoryName}</Link><span aria-hidden="true">›</span>
                        <span aria-current="page">{t(topic.name)}</span>
                    </nav>
                    <section className="topic-detail-header">
                        <div className="topic-detail-copy">
                            <span className="topic-category-chip">{topicCategoryName}</span>
                            <h1>{t(topic.name)}</h1>
                            <p>{t(topic.description || "Read questions and join the discussion.")}</p>
                            <span className="topic-count">{Number(topic.question_count || 0)} {t("questions")}</span>
                        </div>
                        <Link to={askTopicPath} className="button button-primary">{t("Ask in this topic")}</Link>
                    </section>
                </>
            )}
            <section className="ask-prompt">
                <span className="user-avatar">{user?.username?.charAt(0)?.toUpperCase() || "D"}</span>
                <button type="button" className="ask-fake-input" onClick={onAsk} aria-label={t("Ask the community")}>
                    <span className="ask-prompt-copy">{t("What do you want to ask the community?")}</span>
                </button>
                <button type="button" onClick={onAsk} className="button button-primary ask-button">{t("Ask question")}</button>
            </section>

            <div className="feed-toolbar">
                <div className="sort-pills" role="tablist" aria-label={t("Sort questions")}>
                    {sortOptions.map((option) => (
                        <button key={option.value} type="button" role="tab" aria-selected={sort === option.value}
                            className={`sort-pill${sort === option.value ? " selected" : ""}`} onClick={() => changeSort(option.value)}>
                            {t(option.label)}
                        </button>
                    ))}
                </div>
                {searchQuery && <p className="search-summary">{t("Search results for “{query}”", { query: searchQuery })}</p>}
            </div>

            {reminder && (
                <p className="topic-safety-note" role="note">
                    {t("Discuss their ideas, work and impact. Be respectful and share sources.")}
                </p>
            )}

            {error ? (
                <section className="empty-card" role="alert">
                    <p className="error-message">{error}</p>
                    <button type="button" className="button button-outline" onClick={retryQuestions}>{t("Try Again")}</button>
                </section>
            ) : !questions ? (
                <div className="question-skeleton" aria-label={t("Loading questions...")}><span /><span /><span /></div>
            ) : filteredQuestions.length ? (
                <div className="question-feed">
                    {filteredQuestions.map((question) => <QuestionItem key={question.id} question={question} />)}
                </div>
            ) : (
                <section className="empty-card">
                    <h2>{t(searchQuery
                        ? "No matching questions"
                        : sort === "answered"
                            ? "No answered questions found."
                            : sort === "unanswered"
                                ? "No unanswered questions found."
                                : "No questions available in your group yet.")}</h2>
                    <p>{t(searchQuery ? "Try another search term." : slug ? "No questions in this topic yet. Be the first to ask!" : "Be the first to ask the community a question.")}</p>
                    {!searchQuery && (topic
                        ? <Link to={askTopicPath} className="button button-primary">{t("Ask in this topic")}</Link>
                        : <button type="button" className="button button-primary" onClick={onAsk}>{t("Ask a question")}</button>)}
                </section>
            )}
        </div>
    );
}
