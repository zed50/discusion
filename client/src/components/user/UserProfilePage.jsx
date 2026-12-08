import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getUserProfile, updateUserProfile } from "../../api/userAPI";
import { formatRelativeTime } from "../../utils/helpers";
import Icon from "../layout/Icon";
import TopicChip from "../topic/TopicChip";
import { useLanguage } from "../../i18n/LanguageContext";

export default function UserProfilePage({ user }) {
    const { t, language } = useLanguage();
    const { id } = useParams();
    const [profileData, setProfileData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activeTab, setActiveTab] = useState("questions"); // 'questions' or 'answers'
    
    // Profile editing state (for logged-in user viewing own profile)
    const [isEditing, setIsEditing] = useState(false);
    const [editFirstName, setEditFirstName] = useState("");
    const [editLastName, setEditLastName] = useState("");
    const [editBio, setEditBio] = useState("");
    const [savingProfile, setSavingProfile] = useState(false);
    const [saveMessage, setSaveMessage] = useState("");

    const navigate = useNavigate();

    const loadProfile = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const data = await getUserProfile(id);
            setProfileData(data);
            setEditFirstName(data.user?.first_name || "");
            setEditLastName(data.user?.last_name || "");
            setEditBio(data.user?.bio || "");
        } catch (err) {
            console.error("Failed to load user profile:", err);
            setError(t(err.message || "Failed to load member profile."));
        } finally {
            setLoading(false);
        }
    }, [id, t]);

    useEffect(() => {
        loadProfile();
    }, [loadProfile]);

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        if (!user || !user.token) return;
        setSavingProfile(true);
        setSaveMessage("");
        try {
            await updateUserProfile(user.token, {
                first_name: editFirstName.trim(),
                last_name: editLastName.trim(),
                bio: editBio.trim(),
            });
            setSaveMessage(t("Profile updated successfully!"));
            setIsEditing(false);
            loadProfile();
        } catch (err) {
            setSaveMessage(t(err.message || "Failed to update profile."));
        } finally {
            setSavingProfile(false);
        }
    };

    const handleMessageClick = () => {
        if (!user) {
            navigate("/login", { state: { from: `/chat?userId=${id}` } });
            return;
        }
        navigate(`/chat?userId=${id}`);
    };

    if (loading) {
        return (
            <div className="profile-page page-panel">
                <div className="profile-loading-skeleton">
                    <div className="skeleton-avatar" />
                    <div className="skeleton-line title" />
                    <div className="skeleton-line subtitle" />
                </div>
            </div>
        );
    }

    if (error || !profileData || !profileData.user) {
        return (
            <div className="profile-page page-panel">
                <div className="page-error-banner" role="alert">
                    <p>{t(error || "Member not found.")}</p>
                </div>
            </div>
        );
    }

    const { user: member, questions = [], answers = [] } = profileData;
    const isSelf = user && Number(user.id) === Number(member.id);
    const displayName = [member.first_name, member.last_name].filter(Boolean).join(" ")
        || member.full_name || member.username;
    const questionCount = Number(member.question_count || questions.length || 0);
    const answerCount = Number(member.answer_count || answers.length || 0);

    return (
        <div className="profile-page">
            {/* Profile Header Banner */}
            <header className="profile-header-card">
                <div className="profile-header-main">
                    <div className="profile-avatar-large">
                        {member.avatar_url ? (
                            <img src={member.avatar_url} alt={displayName} />
                        ) : (
                            <span>{displayName.charAt(0)?.toUpperCase() || "U"}</span>
                        )}
                    </div>

                    <div className="profile-header-info">
                        <div className="profile-name-row">
                            <h1>{displayName}</h1>
                            {isSelf && <span className="you-badge">{t("Your Profile")}</span>}
                        </div>
                        <span className="profile-username">{member.group_name || t("Group not assigned")}</span>

                        <p className="profile-bio-text">
                            {member.bio || t("This member has not added a bio yet.")}
                        </p>

                        <div className="profile-meta-row">
                            <span className="profile-meta-item">
                                <Icon name="clock" /> {t("Joined")} {formatRelativeTime(member.created_at, language)}
                            </span>
                            {member.email && <span className="profile-meta-item">{t("Email")}: {member.email}</span>}
                            {member.approval_status && (
                                <span className="profile-meta-item">{t("Account Status")}: {t(member.approval_status)}</span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="profile-header-actions">
                    {isSelf ? (
                        <button
                            type="button"
                            className="button button-outline"
                            onClick={() => setIsEditing(!isEditing)}
                        >
                            {t(isEditing ? "Cancel Editing" : "Edit Profile")}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="button button-primary"
                            onClick={handleMessageClick}
                        >
                            <Icon name="chat" />
                            <span>{t("Send Message")}</span>
                        </button>
                    )}
                </div>
            </header>

            {/* Profile Editing Form */}
            {isEditing && isSelf && (
                <section className="profile-edit-section page-panel">
                    <h2>{t("Edit Your Public Profile")}</h2>
                    {saveMessage && <p className="field-hint">{t(saveMessage)}</p>}
                    <form onSubmit={handleSaveProfile} className="profile-edit-form">
                        <label htmlFor="edit-firstname">{t("First Name")}</label>
                        <input
                            id="edit-firstname"
                            type="text"
                            maxLength={50}
                            value={editFirstName}
                            onChange={(e) => setEditFirstName(e.target.value)}
                            required
                        />

                        <label htmlFor="edit-lastname">{t("Last Name")}</label>
                        <input
                            id="edit-lastname"
                            type="text"
                            maxLength={50}
                            value={editLastName}
                            onChange={(e) => setEditLastName(e.target.value)}
                            required
                        />

                        <label htmlFor="edit-bio">{t("Short Biography")}</label>
                        <textarea
                            id="edit-bio"
                            rows={3}
                            maxLength={300}
                            value={editBio}
                            onChange={(e) => setEditBio(e.target.value)}
                            placeholder={t("Tell the community about your interests or expertise...")}
                        />
                        <span className="field-hint">{t("{count}/300 characters", { count: editBio.length })}</span>

                        <div className="profile-edit-buttons">
                            <button type="submit" disabled={savingProfile} className="button button-primary">
                                {t(savingProfile ? "Saving..." : "Save Profile")}
                            </button>
                            <button
                                type="button"
                                className="button button-outline"
                                onClick={() => setIsEditing(false)}
                            >
                                {t("Cancel")}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {/* Stats Overview */}
            <div className="profile-stats-grid">
                <div className="profile-stat-box">
                    <span className="stat-number">{questionCount}</span>
                    <span className="stat-label">{t("Questions Posted")}</span>
                </div>
                <div className="profile-stat-box">
                    <span className="stat-number">{answerCount}</span>
                    <span className="stat-label">{t("Answers Contributed")}</span>
                </div>
                <div className="profile-stat-box">
                    <span className="stat-number">{questionCount + answerCount}</span>
                    <span className="stat-label">{t("Total Contributions")}</span>
                </div>
            </div>

            {/* Activity Tabs */}
            <div className="profile-activity-section">
                <div className="profile-tabs-header" role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "questions"}
                        className={`profile-tab ${activeTab === "questions" ? "active" : ""}`}
                        onClick={() => setActiveTab("questions")}
                    >
                        {t("Questions")} ({questionCount})
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "answers"}
                        className={`profile-tab ${activeTab === "answers" ? "active" : ""}`}
                        onClick={() => setActiveTab("answers")}
                    >
                        {t("Answers")} ({answerCount})
                    </button>
                </div>

                <div className="profile-tab-content">
                    {activeTab === "questions" ? (
                        questions.length > 0 ? (
                            <div className="profile-questions-list">
                                {questions.map((q) => (
                                    <article key={q.id} className="profile-activity-card">
                                        <div className="activity-card-header">
                                            {q.topic_name && (
                                                <TopicChip topicName={q.topic_name} topicSlug={q.topic_slug} />
                                            )}
                                            <span className="activity-date">
                                                {formatRelativeTime(q.created_at, language)}
                                            </span>
                                        </div>
                                        <Link to={`/question/${q.id}`} className="activity-title-link">
                                            <h3>{q.title}</h3>
                                        </Link>
                                        {q.description && (
                                            <p className="activity-preview">{q.description}</p>
                                        )}
                                        <div className="activity-footer">
                                            <span className="answer-status-pill">
                                                <Icon name="chat" /> {q.answer_count || 0} {t("answers")}
                                            </span>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        ) : (
                            <div className="profile-empty-tab">
                                <p>{t("No questions posted yet by this member.")}</p>
                            </div>
                        )
                    ) : (
                        answers.length > 0 ? (
                            <div className="profile-answers-list">
                                {answers.map((a) => (
                                    <article key={a.id} className="profile-activity-card">
                                        <div className="activity-card-header">
                                            <span className="activity-answered-on">
                                                {t("Answered on:")}{" "}
                                                <Link to={`/question/${a.question_id}`} className="question-parent-link">
                                                    <strong>{a.question_title || `Question #${a.question_id}`}</strong>
                                                </Link>
                                            </span>
                                            <span className="activity-date">
                                                {formatRelativeTime(a.created_at, language)}
                                            </span>
                                        </div>
                                        <p className="activity-answer-text">{a.content}</p>
                                    </article>
                                ))}
                            </div>
                        ) : (
                            <div className="profile-empty-tab">
                                <p>{t("No answers contributed yet by this member.")}</p>
                            </div>
                        )
                    )}
                </div>
            </div>
        </div>
    );
}
