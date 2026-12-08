import React, { useState } from "react";
import { useLanguage } from "../i18n/LanguageContext";

export default function ReportButton({ itemType }) {
    const { t } = useLanguage();
    const [message, setMessage] = useState("");

    return (
        <span className="report-control">
            <button type="button" className="report-button" onClick={() => setMessage(t("Reporting will be available soon."))}>
                {t(`Report ${itemType}`)}
            </button>
            {message && <span className="report-message" role="status">{t(message)}</span>}
            {/* TODO: Connect this control to POST /api/reports when report storage is available. */}
        </span>
    );
}
