import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getTopics, createQuestion } from "../../api/questionAPI";
import { getAIAssistance } from "../../api/aiAPI";
import TopicSelect from "../topic/TopicSelect";
import Icon from "../layout/Icon";
import { useLanguage } from "../../i18n/LanguageContext";

export default function AskWithAI({ user }) {
    const { t } = useLanguage();
    const [topics, setTopics] = useState(null);
    const [topicId, setTopicId] = useState("");
    const [customTopic, setCustomTopic] = useState("");
    const [topicError, setTopicError] = useState("");

    // Original Draft
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");

    // AI Analysis Result
    const [aiResult, setAiResult] = useState(null);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiError, setAiError] = useState("");
    const [aiInstructions, setAiInstructions] = useState("");

    // Active working draft (can be original or edited improved version)
    const [activeDraftMode, setActiveDraftMode] = useState("improved"); // 'original' | 'improved'
    const [editableImprovedTitle, setEditableImprovedTitle] = useState("");
    const [editableImprovedDescription, setEditableImprovedDescription] = useState("");

    // Preview & Publishing state
    const [showPreview, setShowPreview] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [publishError, setPublishError] = useState("");
    const [fieldErrors, setFieldErrors] = useState({});

    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const requestedTopic = searchParams.get("topic");

    const loadTopics = useCallback(async () => {
        setTopicError("");
        try {
            const data = await getTopics();
            if (Array.isArray(data)) {
                setTopics(data.filter((t) => t.slug !== "general"));
            }
        } catch (err) {
            console.error("Failed to load topics:", err);
            setTopicError(t("Could not load topics. Please check your connection."));
        }
    }, [t]);

    useEffect(() => {
        loadTopics();
    }, [loadTopics]);

    useEffect(() => {
        if (!topics || !requestedTopic) return;
        const found = topics.find((t) => t.slug === requestedTopic);
        if (found) setTopicId(String(found.id));
    }, [topics, requestedTopic]);

    const selectedTopic = topics?.find((t) => String(t.id) === topicId);
    const isOtherTopic = selectedTopic?.slug === "other";

    // Trigger AI Analysis
    const handleRequestAIAssistance = async () => {
        setAiError("");
        setAiInstructions("");

        const trimmedTitle = title.trim();
        const trimmedDesc = description.trim();

        if (!trimmedTitle && !trimmedDesc) {
            setAiError(t("Please type a rough question title or description first before asking AI to assist."));
            return;
        }

        setAiLoading(true);
        try {
            const response = await getAIAssistance({
                title: trimmedTitle,
                description: trimmedDesc,
                token: user?.token,
            });

            setAiResult(response);
            setEditableImprovedTitle(response.improved_title || trimmedTitle);
            setEditableImprovedDescription(response.improved_description || trimmedDesc);
            setActiveDraftMode("improved");

            // Auto-suggest topic if user hasn't chosen one and suggested topic matches
            if (!topicId && response.suggested_topics?.length && topics) {
                const suggested = response.suggested_topics[0].toLowerCase();
                const match = topics.find(
                    (t) => t.name.toLowerCase().includes(suggested) || suggested.includes(t.name.toLowerCase())
                );
                if (match) {
                    setTopicId(String(match.id));
                }
            }
        } catch (err) {
            console.error("AI Assistance Request Failed:", err);
            setAiError(t(err.message || "The AI assistant could not process your request."));
            if (err.instructions) {
                setAiInstructions(err.instructions);
            }
        } finally {
            setAiLoading(false);
        }
    };

    // Validation
    const validate = () => {
        const errors = {};
        const currentTitle = activeDraftMode === "improved" ? editableImprovedTitle : title;
        const currentDesc = activeDraftMode === "improved" ? editableImprovedDescription : description;

        if (!currentTitle.trim()) errors.title = "Question title is required.";
        if (!currentDesc.trim()) errors.description = "Question description is required.";
        if (!topicId) errors.topic = "Please select a community topic.";
        if (isOtherTopic) {
            const custom = customTopic.trim();
            if (custom.length < 3 || custom.length > 60) {
                errors.customTopic = "Your custom topic must be between 3 and 60 characters.";
            }
        }

        setFieldErrors(errors);
        return Object.keys(errors).length === 0;
    };

    // Final Publish Question
    const handlePublish = async (e) => {
        if (e) e.preventDefault();
        setPublishError("");

        if (!validate()) {
            setShowPreview(false);
            return;
        }

        const finalTitle = (activeDraftMode === "improved" ? editableImprovedTitle : title).trim();
        const finalDescription = (activeDraftMode === "improved" ? editableImprovedDescription : description).trim();

        setPublishing(true);
        try {
            const result = await createQuestion({
                title: finalTitle,
                description: finalDescription,
                topic_id: Number(topicId),
                custom_topic: isOtherTopic ? customTopic.trim() : null,
            }, user.token);

            navigate(`/question/${result.questionId}`);
        } catch (err) {
            console.error("Failed to publish question:", err);
            setPublishError(t(err.message || "Failed to publish question. Please try again."));
            setPublishing(false);
        }
    };

    return (
        <div className="ask-ai-page page-panel">
            <header className="ask-ai-header">
                <Link to="/" className="back-link">
                    <Icon name="arrowLeft" /> {t("Back to questions")}
                </Link>
                <div className="ask-ai-badge">
                    <Icon name="sparkle" />
                    <span>{t("AI Question Assistant")}</span>
                </div>
                <h1>{t("Ask with AI Assistant")}</h1>
                <p>
                    {t("Write your question your own way. Our AI will analyze your concept, polish grammar and clarity, suggest missing technical details, and explain difficult concepts—while giving you full control to review, edit, or keep your original before posting.")}
                </p>
            </header>

            {publishError && (
                <div className="page-error-banner" role="alert">
                    <p>{t(publishError)}</p>
                </div>
            )}

            {/* Main Editor Form */}
            <form onSubmit={(e) => { e.preventDefault(); setShowPreview(true); }} className="ask-ai-form">
                {/* 1. Topic Selection */}
                <div className="form-group">
                    <label htmlFor="question-topic">
                        {t("Topic / Category")} <span className="required-star">*</span>
                    </label>
                    <TopicSelect
                        topics={topics || []}
                        value={topicId}
                        onChange={(e) => {
                            setTopicId(e.target.value);
                            setFieldErrors((prev) => ({ ...prev, topic: "" }));
                        }}
                        disabled={!topics}
                        errorId={fieldErrors.topic ? "topic-error" : undefined}
                    />
                    {topicError && <p className="field-error">{t(topicError)}</p>}
                    {fieldErrors.topic && <p className="field-error">{t(fieldErrors.topic)}</p>}
                </div>

                {isOtherTopic && (
                    <div className="form-group">
                        <label htmlFor="custom-topic">
                            {t("Custom Topic Name")} <span className="required-star">*</span>
                        </label>
                        <input
                            id="custom-topic"
                            type="text"
                            value={customTopic}
                            minLength={3}
                            maxLength={60}
                            onChange={(e) => {
                                setCustomTopic(e.target.value);
                                setFieldErrors((prev) => ({ ...prev, customTopic: "" }));
                            }}
                            placeholder={t("e.g. Distributed Consensus in Raft")}
                        />
                        {fieldErrors.customTopic && <p className="field-error">{t(fieldErrors.customTopic)}</p>}
                    </div>
                )}

                {/* 2. Original Question Title */}
                <div className="form-group">
                    <label htmlFor="question-title">
                        {t("Question Title")} <span className="required-star">*</span>
                    </label>
                    <input
                        id="question-title"
                        type="text"
                        maxLength={250}
                        value={title}
                        onChange={(e) => {
                            setTitle(e.target.value);
                            setFieldErrors((prev) => ({ ...prev, title: "" }));
                        }}
                        placeholder={t("e.g. What causes race conditions in Go channels and how to prevent them?")}
                    />
                    {fieldErrors.title && <p className="field-error">{t(fieldErrors.title)}</p>}
                </div>

                {/* 3. Original Question Details */}
                <div className="form-group">
                    <label htmlFor="question-description">
                        {t("Detailed Question Description")} <span className="required-star">*</span>
                    </label>
                    <textarea
                        id="question-description"
                        rows={6}
                        maxLength={5000}
                        value={description}
                        onChange={(e) => {
                            setDescription(e.target.value);
                            setFieldErrors((prev) => ({ ...prev, description: "" }));
                        }}
                        placeholder={t("Explain the background, what you have observed or tried, and the specific question or problem you want help resolving...")}
                    />
                    {fieldErrors.description && <p className="field-error">{t(fieldErrors.description)}</p>}
                </div>

                {/* 4. AI Action Button */}
                <div className="ai-trigger-card">
                    <div className="ai-trigger-info">
                        <strong>{t("Analyze & Improve with AI")}</strong>
                        <span>
                            {t("AI examines concepts, fixes spelling/grammar, suggests missing details, and drafts an improved version.")}
                        </span>
                    </div>
                    <button
                        type="button"
                        className="button button-primary ai-assist-large-btn"
                        onClick={handleRequestAIAssistance}
                        disabled={aiLoading || (!title.trim() && !description.trim())}
                    >
                        <Icon name="sparkle" />
                        <span>{t(aiLoading ? "Analyzing Concept & Grammar..." : "Analyze with AI")}</span>
                    </button>
                </div>

                {aiError && (
                    <div className="ai-error-banner" role="alert">
                        <strong>{t("AI Assistant Notice:")}</strong>
                        <p>{t(aiError)}</p>
                        {aiInstructions && (
                            <p className="ai-instructions-note">
                                💡 {t("Setup instructions:")} <code>{aiInstructions}</code>
                            </p>
                        )}
                    </div>
                )}

                {/* 5. AI Intelligent Results & Comparison Section */}
                {aiResult && (
                    <section className="ai-results-panel">
                        <header className="ai-results-header">
                            <span className="ai-badge-success">
                                <Icon name="check" /> {t("AI Analysis Complete")}
                            </span>
                            <h2>{t("Intelligent Question Insights")}</h2>
                        </header>

                        {/* Concept Explanation Card */}
                        {aiResult.concept_explanation && (
                            <div className="ai-insight-box concept-box">
                                <div className="insight-title">
                                    <Icon name="lightbulb" />
                                    <h3>{t("Core Concept Understanding")}</h3>
                                </div>
                                <p>{aiResult.concept_explanation}</p>
                            </div>
                        )}

                        {/* Suggestions for Missing Details */}
                        {aiResult.missing_details_suggestions?.length > 0 && (
                            <div className="ai-insight-box details-box">
                                <div className="insight-title">
                                    <Icon name="sparkle" />
                                    <h3>{t("Recommended Details to Add")}</h3>
                                </div>
                                <ul className="ai-suggestions-list">
                                    {aiResult.missing_details_suggestions.map((item, idx) => (
                                        <li key={idx}>{item}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Grammar & Spelling Notes */}
                        {aiResult.spelling_grammar_notes?.length > 0 && (
                            <div className="ai-insight-box grammar-box">
                                <div className="insight-title">
                                    <Icon name="check" />
                                    <h3>{t("Grammar & Clarity Improvements Made")}</h3>
                                </div>
                                <ul className="ai-suggestions-list">
                                    {aiResult.spelling_grammar_notes.map((note, idx) => (
                                        <li key={idx}>{note}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Suggested Tags / Topics */}
                        {aiResult.suggested_tags?.length > 0 && (
                            <div className="ai-tags-row">
                                <span className="ai-tags-label">{t("Suggested Keywords:")}</span>
                                <div className="ai-tags-pills">
                                    {aiResult.suggested_tags.map((tag, idx) => (
                                        <span key={idx} className="ai-tag-chip">
                                            #{tag}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Version Selection Tabs: Original vs Improved */}
                        <div className="version-selector-section">
                            <div className="version-tabs-nav" role="tablist">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeDraftMode === "improved"}
                                    className={`version-tab ${activeDraftMode === "improved" ? "active" : ""}`}
                                    onClick={() => setActiveDraftMode("improved")}
                                >
                                    ✨ {t("AI Improved Version (Recommended)")}
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeDraftMode === "original"}
                                    className={`version-tab ${activeDraftMode === "original" ? "active" : ""}`}
                                    onClick={() => setActiveDraftMode("original")}
                                >
                                    {t("Original Draft")}
                                </button>
                            </div>

                            {activeDraftMode === "improved" ? (
                                <div className="improved-editor-box">
                                    <div className="improved-notice">
                                        <p>
                                            {t("You can edit the AI-suggested title and description below before publishing:")}
                                        </p>
                                    </div>

                                    <div className="form-group">
                                        <label htmlFor="improved-title-input">{t("Improved Title")}</label>
                                        <input
                                            id="improved-title-input"
                                            type="text"
                                            value={editableImprovedTitle}
                                            maxLength={250}
                                            onChange={(e) => setEditableImprovedTitle(e.target.value)}
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label htmlFor="improved-desc-input">{t("Improved Description")}</label>
                                        <textarea
                                            id="improved-desc-input"
                                            rows={8}
                                            maxLength={5000}
                                            value={editableImprovedDescription}
                                            onChange={(e) => setEditableImprovedDescription(e.target.value)}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="original-preview-box">
                                    <div className="original-notice">
                                        <p>{t("Using your original draft without AI modifications:")}</p>
                                    </div>
                                    <h4>{title || t("Untitled question")}</h4>
                                    <p className="original-desc-text">{description || t("No description provided.")}</p>
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {/* Bottom Action Bar */}
                <div className="ask-ai-bottom-actions">
                    <button
                        type="button"
                        className="button button-outline"
                        onClick={() => {
                            if (validate()) setShowPreview(true);
                        }}
                    >
                        {t("Preview Question")}
                    </button>
                    <button
                        type="button"
                        className="button button-primary"
                        onClick={handlePublish}
                        disabled={publishing}
                    >
                        {t(publishing ? "Publishing Question..." : "Publish Question")}
                    </button>
                </div>
            </form>

            {/* Preview Modal before Publishing */}
            {showPreview && (
                <div className="preview-modal-backdrop" onClick={() => setShowPreview(false)}>
                    <div className="preview-modal-card" onClick={(e) => e.stopPropagation()}>
                        <header className="preview-modal-header">
                            <h2>{t("Question Preview")}</h2>
                            <button
                                type="button"
                                className="close-modal-btn"
                                onClick={() => setShowPreview(false)}
                                aria-label={t("Close preview")}
                            >
                                <Icon name="close" />
                            </button>
                        </header>

                        <div className="preview-modal-content">
                            <div className="preview-topic-chip">
                                <span>{t(selectedTopic?.name || "General")}</span>
                            </div>
                            <h3>{activeDraftMode === "improved" ? editableImprovedTitle : title}</h3>
                            <div className="preview-author-bar">
                                <span className="user-avatar">{(user.fullName || user.username)?.charAt(0)?.toUpperCase() || "U"}</span>
                                <strong>{user.fullName || user.username}</strong>
                                <span>{t("Preview · Just now")}</span>
                            </div>
                            <div className="preview-body-rendered">
                                <p>{activeDraftMode === "improved" ? editableImprovedDescription : description}</p>
                            </div>
                        </div>

                        <footer className="preview-modal-footer">
                            <button
                                type="button"
                                className="button button-outline"
                                onClick={() => setShowPreview(false)}
                            >
                                {t("Continue Editing")}
                            </button>
                            <button
                                type="button"
                                className="button button-primary"
                                onClick={handlePublish}
                                disabled={publishing}
                            >
                                {t(publishing ? "Publishing..." : "Confirm & Post")}
                            </button>
                        </footer>
                    </div>
                </div>
            )}
        </div>
    );
}
