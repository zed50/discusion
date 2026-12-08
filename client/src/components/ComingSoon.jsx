import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";

export default function ComingSoon({ title }) {
    const { t } = useLanguage();
    return (
        <section className="page-panel coming-soon">
            <span className="coming-soon-icon">✦</span>
            <h1>{t(title)}</h1>
            <p>{t("Coming soon. In the meantime, explore community questions.")}</p>
            <Link className="button button-primary" to="/">{t("Back to questions")}</Link>
        </section>
    );
}
