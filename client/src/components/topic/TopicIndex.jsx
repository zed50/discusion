import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { getTopics } from "../../api/questionAPI";
import { SUBGROUPS_BY_CATEGORY, TOPIC_CATEGORIES } from "../../utils/topicCategories";
import TopicCard from "./TopicCard";
import { useLanguage } from "../../i18n/LanguageContext";

export default function TopicIndex() {
    const { t } = useLanguage();
    const [topics, setTopics] = useState(null);
    const [search, setSearch] = useState("");
    const [error, setError] = useState("");
    const location = useLocation();
    const mountedRef = useRef(false);

    const loadTopics = useCallback(async () => {
        if (!mountedRef.current) return;
        setError("");
        setTopics(null);
        try {
            const data = await getTopics();
            if (!Array.isArray(data)) throw new Error("The topics response is invalid.");
            if (!mountedRef.current) return;
            setTopics(data.filter((topic) => topic.slug !== "general"));
        } catch (loadError) {
            console.error("Failed to load topics:", loadError);
            if (!mountedRef.current) return;
            setError(t("We couldn't load topics right now. Check your connection and try again."));
            setTopics([]);
        }
    }, [t]);

    useEffect(() => {
        mountedRef.current = true;
        loadTopics();
        return () => { mountedRef.current = false; };
    }, [loadTopics]);

    useEffect(() => {
        if (!topics || !location.hash) return;
        const sectionId = decodeURIComponent(location.hash.slice(1));
        window.requestAnimationFrame(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth" }));
    }, [topics, location.hash]);

    const filteredCategories = useMemo(() => {
        if (!topics) return [];
        const query = search.trim().toLowerCase();
        const otherTopics = topics.filter((topic) => topic.category_slug === "other" && topic.slug !== "general");
        const orderedCategories = [
            {
                slug: "other",
                name: "Other",
                description: "Ask about a topic that is not already listed.",
                topics: otherTopics.filter((topic) => !query || `${topic.name} ${topic.description || ""}`.toLowerCase().includes(query)),
            },
            ...TOPIC_CATEGORIES.filter((category) => category.slug !== "other").map((category) => ({
                ...category,
                topics: topics.filter((topic) => topic.category_slug === category.slug)
                    .filter((topic) => !query || `${topic.name} ${topic.description || ""}`.toLowerCase().includes(query)),
            }))
        ];
        return orderedCategories.filter((category) => category.topics.length > 0);
    }, [topics, search]);

    return (
        <div className="topics-page">
            <header className="topics-page-header">
                <h1>{t("Explore topics")}</h1>
                <p>{t("Pick a topic to read questions and join the discussion")}</p>
                <label className="topic-search-label" htmlFor="topic-search">{t("Search topics")}</label>
                <input id="topic-search" className="topic-search-input" type="search"
                    placeholder={t("Search by topic or description")} value={search}
                    onChange={(event) => setSearch(event.target.value)} />
            </header>

            {error ? (
                <div className="topics-error" role="alert">
                    <p>{error}</p><button className="button button-outline" type="button" onClick={loadTopics}>{t("Retry")}</button>
                </div>
            ) : !topics ? (
                <p className="topics-loading" role="status">{t("Loading topics...")}</p>
            ) : filteredCategories.length ? (
                <div className="topic-category-list">
                    {filteredCategories.map((category) => {
                        const isGreatMinds = category.slug === "great-minds";
                        const visibleTopics = isGreatMinds
                            ? []
                            : category.topics.filter((topic) => topic.slug !== category.slug);
                        const subgroups = SUBGROUPS_BY_CATEGORY[category.slug] || [];
                        const withoutSubgroup = visibleTopics.filter((topic) => !topic.subgroup);
                        const subgroupTopics = subgroups.map((subgroup) => ({
                            name: subgroup,
                            topics: visibleTopics.filter((topic) => topic.subgroup === subgroup),
                        })).filter((group) => group.topics.length);

                        return (
                            <section key={category.slug} id={category.slug} className="topic-category-section">
                                <header className="topic-category-header">
                                    <div>
                                        <h2>{t(category.name)}</h2>
                                        <p>{isGreatMinds
                                            ? t("Discuss impactful ideas and leaders. Start directly with your question.")
                                            : t(category.description)}</p>
                                    </div>
                                    <Link to={`/ask?category=${encodeURIComponent(category.slug)}`} className="category-jump-link"
                                        aria-label={t("Ask in {category}", { category: t(category.name) })}>{t("Ask a question")}</Link>
                                </header>
                                {withoutSubgroup.length > 0 && (
                                    <div className="topic-explore-grid">
                                        {withoutSubgroup.map((topic) => <TopicCard key={topic.id} topic={topic} />)}
                                    </div>
                                )}
                                {subgroupTopics.map((group) => (
                                    <div key={group.name} className="topic-subgroup">
                                        <h3>{t(group.name)}</h3>
                                        <div className="topic-explore-grid">
                                            {group.topics.map((topic) => <TopicCard key={topic.id} topic={topic} />)}
                                        </div>
                                    </div>
                                ))}
                            </section>
                        );
                    })}
                </div>
            ) : (
                <section className="empty-card topics-empty">
                    <h2>{t(search ? "No topics match your search" : "No topics are available")}</h2>
                    <p>{t(search ? "Try a different topic name or description." : "Please try again later.")}</p>
                </section>
            )}
        </div>
    );
}
