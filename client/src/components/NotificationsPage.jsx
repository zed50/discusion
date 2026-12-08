import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getNotifications, markNotificationRead } from "../api/notificationAPI";
import { useLanguage } from "../i18n/LanguageContext";

export default function NotificationsPage({ user }) {
    const { t, language } = useLanguage();
    const [notifications, setNotifications] = useState([]);
    const [error, setError] = useState("");

    const loadNotifications = useCallback(async () => {
        try {
            const data = await getNotifications({ allGroups: user?.role === "SUPER_ADMIN" });
            setNotifications(data.notifications || []);
            setError("");
        } catch (loadError) {
            console.error("Could not load notifications:", loadError);
            setError(t(loadError.message || "Could not load notifications."));
        }
    }, [t, user?.role]);

    useEffect(() => { loadNotifications(); }, [loadNotifications]);

    const markRead = async (notification) => {
        if (notification.is_read || user?.role === "SUPER_ADMIN") return;
        try {
            await markNotificationRead(notification.id, user?.token);
            setNotifications((current) => current.map((item) => item.id === notification.id
                ? { ...item, is_read: 1 }
                : item));
        } catch (markError) {
            console.error("Could not mark notification as read:", markError);
            setError(t(markError.message || "Could not update the notification."));
        }
    };

    return (
        <section className="page-panel notifications-page">
            <header><h1>{t("Notifications")}</h1></header>
            {error && <p className="error-message" role="alert">{error}</p>}
            {!notifications.length && !error && <p className="empty-state">{t("No notifications yet.")}</p>}
            <ol className="notifications-list">
                {notifications.map((notification) => (
                    <li key={notification.id} className={Number(notification.is_read) ? "read" : "unread"}>
                        <div>
                            <strong>{t(notification.type)}</strong>
                            <p>{t(notification.message)}</p>
                            {user?.role === "SUPER_ADMIN" && <small>{t(notification.group_name)}</small>}
                            <time>{new Date(notification.created_at).toLocaleString(language === "am" ? "am-ET" : "en-US")}</time>
                        </div>
                        {notification.question_id && (
                            <Link to={`/question/${notification.question_id}`} onClick={() => markRead(notification)}>
                                {t("View discussion")}
                            </Link>
                        )}
                        {!notification.question_id && !Number(notification.is_read) && user?.role !== "SUPER_ADMIN" && (
                            <button type="button" className="button button-outline" onClick={() => markRead(notification)}>
                                {t("Mark as read")}
                            </button>
                        )}
                    </li>
                ))}
            </ol>
        </section>
    );
}
