import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";

const popularTopics = [
    { name: "Other", to: "/ask?category=other" },
    { name: "Climate Change", to: "/topic/climate-change" },
    { name: "AI", to: "/topic/ai" },
    { name: "War & Peace", to: "/topic/war-and-peace" },
    { name: "Technology", to: "/topic/technology" },
    { name: "Economy & Jobs", to: "/topic/economy-and-jobs" },
    { name: "Natural Resources", to: "/topics#natural-resources" },
    { name: "Great Minds", to: "/ask?category=great-minds" },
];

export default function PopularTopics() {
    const { t } = useLanguage();
    return (
        <section className="sidebar-card popular-card">
            <h2>{t("Popular topics")}</h2>
            <div className="topic-chip-list">
                {popularTopics.map((topic) => (
                    <Link key={topic.name} className="topic-chip" to={topic.to}>{t(topic.name)}</Link>
                ))}
            </div>
            <Link className="see-all-topics" to="/topics">{t("See all topics")} <span aria-hidden="true">→</span></Link>
        </section>
    );
}
