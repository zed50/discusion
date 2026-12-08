import React, { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { useLanguage } from "../../i18n/LanguageContext";

const languageOptions = [
    { code: "en", label: "ENG", name: "English" },
    { code: "am", label: "አማ", name: "Amharic" },
];

export default function LanguageSelector({ className = "" }) {
    const { language, setLanguage, t, preferenceSyncError } = useLanguage();
    const [open, setOpen] = useState(false);
    const containerRef = useRef(null);
    const triggerRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const closeOnOutsideClick = (event) => {
            if (!containerRef.current?.contains(event.target)) setOpen(false);
        };
        const closeOnEscape = (event) => {
            if (event.key === "Escape") {
                setOpen(false);
                triggerRef.current?.focus();
            }
        };
        document.addEventListener("pointerdown", closeOnOutsideClick);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("pointerdown", closeOnOutsideClick);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [open]);

    const selectLanguage = (code) => {
        setLanguage(code);
        setOpen(false);
    };

    return (
        <div className={`language-selector ${className}`.trim()} ref={containerRef}>
            <button
                type="button"
                className="language-toggle"
                aria-label={t("Select language")}
                aria-haspopup="menu"
                aria-expanded={open}
                title={t("Select language")}
                onClick={() => setOpen((current) => !current)}
                ref={triggerRef}
            >
                <Icon name="language" />
                <span>{language === "am" ? "አማ" : "ENG"}</span>
            </button>
            {open && (
                <div className="language-menu" role="menu" aria-label={t("Select language")}>
                    {languageOptions.map((option) => (
                        <button
                            key={option.code}
                            type="button"
                            role="menuitemradio"
                            aria-checked={language === option.code}
                            className={`language-option${language === option.code ? " active" : ""}`}
                            onClick={() => selectLanguage(option.code)}
                        >
                            <span className="language-option-code">{option.label}</span>
                            <span className="language-option-name" lang={option.code}>
                                {t(option.name)}
                            </span>
                            {language === option.code && <Icon name="check" />}
                        </button>
                    ))}
                    {preferenceSyncError && (
                        <p className="language-sync-error" role="status">{preferenceSyncError}</p>
                    )}
                </div>
            )}
        </div>
    );
}
