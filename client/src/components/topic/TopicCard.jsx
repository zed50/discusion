import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";

export default function TopicCard({ topic }) {
    const { t } = useLanguage();
    return (
        <Link className="topic-explore-card" to={`/topic/${topic.slug}`}>
            <span className="topic-card-name">{t(topic.name)}</span>
            <span className="topic-card-description">{t(topic.description || "Explore questions and join the discussion.")}</span>
            <span className="topic-card-count">{Number(topic.question_count || 0)} {t("questions")}</span>
        </Link>
    );
}
