import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createQuestion, getTopics, improveQuestion } from "../../api/questionAPI";
import TopicSelect from "../topic/TopicSelect";
import { CATEGORY_NAME_BY_SLUG } from "../../utils/topicCategories";
import { useLanguage } from "../../i18n/LanguageContext";

const buildQuestionTitle = (value) => {
    const text = String(value || "").trim().replace(/\s+/g, " ");
    if (!text) return "Question";
    const firstSentence = text.split(/(?<=[.!?])\s+|\n+/)[0].trim();
    return firstSentence.length > 255 ? `${firstSentence.slice(0, 252).trim()}...` : firstSentence;
};

export default function AskQuestion({ user }) {
    const { t } = useLanguage();
    const [topics, setTopics] = useState(null);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [topicId, setTopicId] = useState("");
    const [customTopic, setCustomTopic] = useState("");
    const [loading, setLoading] = useState(false);
    const [topicError, setTopicError] = useState("");
    const [error, setError] = useState("");
    const [aiError, setAiError] = useState("");
    const [improving, setImproving] = useState(false);
    const [improved, setImproved] = useState(false);
    const [fieldErrors, setFieldErrors] = useState({});
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const requestedTopic = searchParams.get("topic");
    const requestedCategory = searchParams.get("category");
    const selectedTopic = topics?.find((topic) => String(topic.id) === topicId);
    const isOtherTopic = selectedTopic?.slug === "other";
    const categoryName = CATEGORY_NAME_BY_SLUG[requestedCategory];

    const loadTopics = useCallback(async () => {
        setTopicError("");
        setTopics(null);
        try {
            const data = await getTopics();
            if (!Array.isArray(data)) throw new Error("The topics response is invalid.");
            setTopics(data.filter((topic) => topic.slug !== "general"));
        } catch (loadError) {
            console.error("Failed to load topics for a new question:", loadError);
            setTopicError(t("We couldn't load topics. Check your connection and try again."));
        }
    }, [t]);

    useEffect(() => { loadTopics(); }, [loadTopics]);

    useEffect(() => {
        if (!topics || !requestedTopic) return;
        const requested = topics.find((topic) => topic.slug === requestedTopic);
        if (requested) setTopicId(String(requested.id));
    }, [topics, requestedTopic]);

    useEffect(() => {
        if (!topics || requestedTopic || !requestedCategory) return;
        const categoryTopic = topics.find((topic) => topic.slug === requestedCategory)
            || topics.find((topic) => topic.category_slug === requestedCategory);
        if (categoryTopic) setTopicId(String(categoryTopic.id));
    }, [topics, requestedTopic, requestedCategory]);

    const validate = () => {
        const nextErrors = {};
        if (!description.trim()) nextErrors.description = "Ask a clear question so the community can help.";
        if (!topicId) nextErrors.topic = "Choose a topic.";
        if (isOtherTopic) {
            const trimmedTopic = customTopic.trim();
            if (trimmedTopic.length < 3 || trimmedTopic.length > 60) {
                nextErrors.customTopic = "Your topic must be between 3 and 60 characters.";
            }
        }
        setFieldErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        if (!validate()) return;
        setLoading(true);
        try {
            const payloadTitle = title.trim() || buildQuestionTitle(description);
            const result = await createQuestion({
                title: payloadTitle,
                description: description.trim(),
                topic_id: Number(topicId),
                custom_topic: isOtherTopic ? customTopic.trim() : null,
            }, user.token);
            navigate(`/question/${result.questionId}`);
        } catch (submitError) {
            console.error("Failed to create question:", submitError);
            setError(t(submitError.message || "Your question couldn't be posted. Please try again."));
        } finally {
            setLoading(false);
        }
    };

    const clearFieldError = (field) => {
        setFieldErrors((current) => ({ ...current, [field]: "" }));
    };

    const handleImprove = async () => {
        setAiError("");
        setImproved(false);
        const roughQuestion = description.trim();
        if (!roughQuestion) {
            setAiError(t("Add your question first, then ask AI to improve it."));
            return;
        }
        setImproving(true);
        try {
            const result = await improveQuestion({
                title: title.trim() || buildQuestionTitle(description),
                description: description.trim(),
                token: user?.token,
            });
            setTitle(result.title || buildQuestionTitle(result.description || description));
            setDescription(result.description || description);
            setFieldErrors((current) => ({ ...current, description: "" }));
            setImproved(true);
        } catch (improveError) {
            console.error("Failed to improve question:", improveError);
            setAiError(t(improveError.message || "We couldn't improve your question. Please try again."));
        } finally {
            setImproving(false);
        }
    };

    return (
        <section className="page-panel ask-page">
            <Link to="/" className="back-link">← {t("Back to questions")}</Link>
            {error && <p className="error-message" role="alert">{t(error)}</p>}
            <form onSubmit={handleSubmit} className="page-form" noValidate>
                <label htmlFor="question-topic">{t("Topic")} <span>*</span></label>
                <TopicSelect topics={topics || []} value={topicId}
                    onChange={(event) => {
                        setTopicId(event.target.value);
                        clearFieldError("topic");
                        clearFieldError("customTopic");
                        setCustomTopic("");
                    }}
                    disabled={!topics}
                    errorId={fieldErrors.topic ? "topic-error" : undefined}
                />
                {topics === null && !topicError && <p className="field-hint" role="status">{t("Loading topics...")}</p>}
                {topicError && (
                    <div className="topics-error" role="alert">
                        <p>{t(topicError)}</p><button type="button" className="button button-outline" onClick={loadTopics}>{t("Retry")}</button>
                    </div>
                )}
                {fieldErrors.topic && <p className="field-error" id="topic-error">{t(fieldErrors.topic)}</p>}
                {categoryName && <p className="field-hint">{t("Your question will be posted in the {category} community.", { category: t(categoryName) })}</p>}

                {isOtherTopic && (
                    <div className="custom-topic-field">
                        <label htmlFor="custom-topic">{t("Your topic")} <span>*</span></label>
                        <input id="custom-topic" value={customTopic} minLength={3} maxLength={60}
                            onChange={(event) => { setCustomTopic(event.target.value); clearFieldError("customTopic"); }}
                            placeholder={t("Example: Solar pumps for small farms")} required
                            aria-describedby="custom-topic-hint custom-topic-count custom-topic-error" />
                        <p id="custom-topic-hint" className="field-hint">{t("Example: Solar pumps for small farms")}</p>
                        <p id="custom-topic-count" className="character-count">{t("{count}/60 characters", { count: customTopic.length })}</p>
                        {fieldErrors.customTopic && <p className="field-error" id="custom-topic-error">{t(fieldErrors.customTopic)}</p>}
                    </div>
                )}

                <label htmlFor="question-body">{t("Ask")} <span>*</span></label>
                <textarea id="question-body" value={description} rows={7} maxLength={5000}
                    onChange={(event) => { setDescription(event.target.value); clearFieldError("description"); setImproved(false); }}
                    placeholder={t("What would you like to ask the community?")}
                    aria-describedby={fieldErrors.description ? "description-error" : "question-body-hint"} />
                {fieldErrors.description
                    ? <p className="field-error" id="description-error">{t(fieldErrors.description)}</p>
                    : <p className="field-hint" id="question-body-hint">{t("Share the context, what you've tried, and what answer would help most.")}</p>}
                <div className="ai-assist-row">
                    <button type="button" className="button button-outline ai-assist-button"
                        onClick={handleImprove} disabled={improving || loading}>
                        {t(improving ? "Improving..." : "✦ Improve with AI")}
                    </button>
                    <Link to="/ai-assistant" className="button button-outline" style={{ borderStyle: "dashed" }}>
                        ✨ {t("Open Dedicated AI Assistant")}
                    </Link>
                    <span className="field-hint">{t("Your draft stays yours to review and edit.")}</span>
                </div>
                {aiError && <p className="field-error" role="alert">{t(aiError)}</p>}
                {improved && <p className="ai-success" role="status">{t("Question improved. Review your draft before posting.")}</p>}

                <button type="submit" disabled={loading || !topics} className="button button-primary">
                    {t(loading ? "Posting..." : "Post question")}
                </button>
            </form>
        </section>
    );
}
