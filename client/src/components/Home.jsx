import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";

function Home() {
    const { t } = useLanguage();
    return (
        <div className="home-container">
            <div className="home-hero">
                <h2>{t("Welcome to")} <span className="brand">{t("Discussion Platform")}</span></h2>
                <p>{t("Share knowledge, ask questions, and collaborate on open-source projects. Your next breakthrough starts here.")}</p>
                <div className="home-actions">
                    <Link to="/login" className="home-button">{t("Sign In")}</Link>
                    <Link to="/register" className="home-button">{t("Create Account")}</Link>
                </div>
            </div>
        </div>
    );
}

export default Home;
