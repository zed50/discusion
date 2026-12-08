import React from "react";
import { CATEGORY_NAME_BY_SLUG, TOPIC_CATEGORIES } from "../../utils/topicCategories";
import { useLanguage } from "../../i18n/LanguageContext";

export default function TopicSelect({ topics, value, onChange, disabled, errorId }) {
    const { t } = useLanguage();
    const categories = TOPIC_CATEGORIES.map((category) => ({
        ...category,
        topics: topics.filter((topic) => topic.category_slug === category.slug && topic.slug !== "other"),
    })).filter((category) => category.topics.length);
    const otherTopic = topics.find((topic) => topic.slug === "other");
    const unlistedCategories = topics.filter((topic) =>
        topic.slug !== "other" && !CATEGORY_NAME_BY_SLUG[topic.category_slug]
    );

    return (
        <select id="question-topic" name="topic_id" value={value} onChange={onChange} disabled={disabled}
            required aria-describedby={errorId}>
            <option value="">{disabled ? t("Loading topics...") : t("Choose a topic")}</option>
            {otherTopic && <option value={otherTopic.id}>{t(otherTopic.name)}</option>}
            {categories.map((category) => (
                <optgroup key={category.slug} label={t(category.name)}>
                    {category.topics.map((topic) => (
                        <option key={topic.id} value={topic.id}>{t(topic.name)}</option>
                    ))}
                </optgroup>
            ))}
            {unlistedCategories.length > 0 && (
                <optgroup label={t("More topics")}>
                    {unlistedCategories.filter((topic) => topic.slug !== "other").map((topic) => (
                        <option key={topic.id} value={topic.id}>{t(topic.name)}</option>
                    ))}
                </optgroup>
            )}
        </select>
    );
}
