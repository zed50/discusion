import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getQuestionById } from "../../api/questionAPI";
import QuestionDetail from "./QuestionDetail";
import { useLanguage } from "../../i18n/LanguageContext";

export default function QuestionDetailPage({ user }) {
    const { t } = useLanguage();
    const { id } = useParams();
    const [question, setQuestion] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        setQuestion(null);
        getQuestionById(id).then((data) => {
            if (active) setQuestion(data);
        }).catch((loadError) => {
            console.error("Failed to load question:", loadError);
            if (active) setError(t(loadError.message || "We couldn't load this question."));
        });
        return () => { active = false; };
    }, [id, t]);

    if (error) return <section className="page-panel"><p className="error-message">{error}</p><Link to="/">{t("Back to questions")}</Link></section>;
    if (!question) return <section className="page-panel"><p>{t("Loading question...")}</p></section>;

    return <QuestionDetail question={question} currentUser={user} />;
}
