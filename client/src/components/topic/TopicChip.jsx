import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";

export default function TopicChip({ topicName, topicSlug, customTopic }) {
    const { t } = useLanguage();
    if (topicSlug === "other") {
        return <span className="topic-chip">{customTopic || t("Other")}</span>;
    }
    if (topicSlug === "general") {
        return <span className="topic-chip">{t("General")}</span>;
    }
    return <Link to={`/topic/${topicSlug}`} className="topic-chip">{t(topicName)}</Link>;
}
