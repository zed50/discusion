import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getUsers } from "../../api/userAPI";
import { formatRelativeTime } from "../../utils/helpers";
import Icon from "../layout/Icon";
import { useLanguage } from "../../i18n/LanguageContext";

export default function UsersDirectory({ user }) {
    const { t, language } = useLanguage();
    const [users, setUsers] = useState(null);
    const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 12, totalPages: 1 });
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [filter, setFilter] = useState("all"); // 'all', 'askers', 'answerers'
    const [sort, setSort] = useState("most_active"); // 'most_active', 'newest', 'most_questions', 'most_answers'
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const navigate = useNavigate();

    // Debounce search input
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search);
            setPage(1); // Reset to page 1 on new search
        }, 300);
        return () => clearTimeout(timer);
    }, [search]);

    const loadUsers = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const data = await getUsers({
                search: debouncedSearch,
                filter,
                sort,
                page,
                limit: 12,
            });
            setUsers(data.users || []);
            setPagination(data.pagination || { total: 0, page: 1, limit: 12, totalPages: 1 });
        } catch (err) {
            console.error("Failed to load community users:", err);
            setError(t(err.message || "Failed to load community members. Please try again."));
            setUsers([]);
        } finally {
            setLoading(false);
        }
    }, [debouncedSearch, filter, sort, page, t]);

    useEffect(() => {
        loadUsers();
    }, [loadUsers]);

    const handleFilterChange = (nextFilter) => {
        setFilter(nextFilter);
        setPage(1);
    };

    const handleSortChange = (event) => {
        setSort(event.target.value);
        setPage(1);
    };

    const handleMessageClick = (targetUser) => {
        if (!user) {
            navigate("/login", { state: { from: `/chat?userId=${targetUser.id}` } });
            return;
        }
        navigate(`/chat?userId=${targetUser.id}`);
    };

    return (
        <div className="users-page">
            {/* Controls Bar: Search, Filters, and Sorting */}
            <div className="users-controls-bar">
                <div className="users-search-container">
                    <input
                        type="search"
                        placeholder={t("Search members by name...")}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label={t("Search members")}
                    />
                    {search && (
                        <button
                            type="button"
                            className="clear-search-btn"
                            onClick={() => setSearch("")}
                            aria-label={t("Clear search")}
                        >
                            <Icon name="close" />
                        </button>
                    )}
                </div>

                <div className="users-filters-row">
                    <div className="users-filter-pills" role="tablist" aria-label={t("Filter members")}>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={filter === "all"}
                            aria-label={t("All Members")}
                            className={`filter-pill ${filter === "all" ? "active" : ""}`}
                            onClick={() => handleFilterChange("all")}
                        >
                            <span className="filter-label-full">{t("All Members")}</span>
                            <span className="filter-label-short">{t("All")}</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={filter === "askers"}
                            aria-label={t("Question Askers")}
                            className={`filter-pill ${filter === "askers" ? "active" : ""}`}
                            onClick={() => handleFilterChange("askers")}
                        >
                            <span className="filter-label-full">{t("Question Askers")}</span>
                            <span className="filter-label-short">{t("Askers")}</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={filter === "answerers"}
                            aria-label={t("Answer Contributors")}
                            className={`filter-pill ${filter === "answerers" ? "active" : ""}`}
                            onClick={() => handleFilterChange("answerers")}
                        >
                            <span className="filter-label-full">{t("Answer Contributors")}</span>
                            <span className="filter-label-short">{t("Answerers")}</span>
                        </button>
                    </div>

                    <div className="users-sort-wrapper">
                        <label htmlFor="users-sort-select">{t("Sort by:")}</label>
                        <select
                            id="users-sort-select"
                            value={sort}
                            onChange={handleSortChange}
                            className="users-sort-select"
                        >
                            <option value="most_active">{t("Most Active")}</option>
                            <option value="newest">{t("Newest Members")}</option>
                            <option value="most_questions">{t("Most Questions")}</option>
                            <option value="most_answers">{t("Most Answers")}</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Status and Error handling */}
            {error && (
                <div className="page-error-banner" role="alert">
                    <p>{t(error)}</p>
                    <button type="button" className="button button-outline" onClick={loadUsers}>
                        {t("Retry")}
                    </button>
                </div>
            )}

            {loading ? (
                <div className="users-loading-grid">
                    {[...Array(6)].map((_, i) => (
                        <div key={i} className="user-card-skeleton" />
                    ))}
                </div>
            ) : users && users.length > 0 ? (
                <>
                    <div className="users-directory-grid">
                        {users.map((member) => {
                            const isCurrentUser = user && Number(user.id) === Number(member.id);
                            const displayName = [member.first_name, member.last_name].filter(Boolean).join(" ")
                                || member.full_name || member.username;
                            const questionsCount = Number(member.question_count || 0);
                            const answersCount = Number(member.answer_count || 0);

                            return (
                                <article key={member.id} className="user-profile-card">
                                    <div className="user-card-top">
                                        <div className="user-card-avatar">
                                            {member.avatar_url ? (
                                                <img src={member.avatar_url} alt={displayName} />
                                            ) : (
                                                <span>{displayName.charAt(0)?.toUpperCase() || "U"}</span>
                                            )}
                                        </div>
                                        <div className="user-card-names">
                                            <Link to={`/users/${member.id}`} className="user-card-title">
                                                <h3>{displayName}</h3>
                                            </Link>
                                            <span className="user-card-handle">{member.group_name || ""}</span>
                                            {isCurrentUser && <span className="you-badge">{t("You")}</span>}
                                        </div>
                                    </div>

                                    <p className="user-card-bio">
                                        {member.bio ? member.bio : t("Community member exploring discussions and ideas.")}
                                    </p>

                                    <div className="user-card-stats">
                                        <div className="user-stat-item">
                                            <strong>{questionsCount}</strong>
                                            <span>{t(questionsCount === 1 ? "Question" : "Questions")}</span>
                                        </div>
                                        <div className="user-stat-divider" />
                                        <div className="user-stat-item">
                                            <strong>{answersCount}</strong>
                                            <span>{t(answersCount === 1 ? "Answer" : "Answers")}</span>
                                        </div>
                                    </div>

                                    <div className="user-card-meta">
                                        <Icon name="clock" />
                                        <span>{t("Joined")} {formatRelativeTime(member.created_at, language)}</span>
                                    </div>

                                    <div className="user-card-actions">
                                        <Link to={`/users/${member.id}`} className="button button-outline user-action-btn">
                                            {t("View Profile")}
                                        </Link>
                                        {!isCurrentUser && (
                                            <button
                                                type="button"
                                                className="button button-primary user-action-btn"
                                                onClick={() => handleMessageClick(member)}
                                                title={t("Message {username}", { username: displayName })}
                                            >
                                                <Icon name="chat" />
                                                <span>{t("Message")}</span>
                                            </button>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {/* Pagination Bar */}
                    {pagination.totalPages > 1 && (
                        <nav className="users-pagination-nav" aria-label={t("Users pagination")}>
                            <button
                                type="button"
                                className="button button-outline pagination-btn"
                                disabled={pagination.page <= 1}
                                onClick={() => setPage((p) => Math.max(1, p - 1))}
                            >
                                ← {t("Previous")}
                            </button>
                            <span className="pagination-info">
                                {t("Page")} <strong>{pagination.page}</strong> {t("of")} <strong>{pagination.totalPages}</strong>
                                <span className="pagination-total">({t("{total} total members", { total: pagination.total })})</span>
                            </span>
                            <button
                                type="button"
                                className="button button-outline pagination-btn"
                                disabled={pagination.page >= pagination.totalPages}
                                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                            >
                                {t("Next")} →
                            </button>
                        </nav>
                    )}
                </>
            ) : (
                <div className="users-empty-state">
                    <Icon name="users" />
                    <h2>{t("No community members found")}</h2>
                    <p>
                        {debouncedSearch
                            ? t("No members matched \"{query}\". Try clearing your search or filters.", { query: debouncedSearch })
                            : t("No members match the selected filter.")}
                    </p>
                    {(debouncedSearch || filter !== "all") && (
                        <button
                            type="button"
                            className="button button-outline"
                            onClick={() => {
                                setSearch("");
                                setFilter("all");
                            }}
                        >
                            {t("Reset filters")}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
