import React, { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { API_BASE_URL } from "../../api/apiConfig";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Icon from "./Icon";
import PopularTopics from "../topic/PopularTopics";
import LanguageSelector from "./LanguageSelector";
import { useLanguage } from "../../i18n/LanguageContext";
import { getUnreadCount } from "../../api/chatAPI";
import { getNotifications, markNotificationRead } from "../../api/notificationAPI";

function formatNotificationTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString();
}

function ThemeToggle({ theme, onToggle, className = "" }) {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const { t } = useLanguage();

    return (
        <button
            type="button"
            className={`theme-toggle ${className}`.trim()}
            aria-label={t(`Switch to ${nextTheme} mode`)}
            title={t(`Switch to ${nextTheme} mode`)}
            onClick={onToggle}
        >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
    );
}

function MobileHomeBar() {
    const { t } = useLanguage();

    return (
        <nav className="mobile-bottom-nav" aria-label={t("Mobile navigation")}>
            <NavLink to="/" end className={({ isActive }) => `mobile-bottom-home${isActive ? " active" : ""}`}>
                <Icon name="home" />
                <span>{t("Home")}</span>
            </NavLink>
        </nav>
    );
}

const navItems = [
    { label: "Home", to: "/", icon: "home", active: (path, sort) => path === "/" && !sort },
    { label: "Newest", to: "/?sort=newest", icon: "newest", active: (path, sort) => path === "/" && sort === "newest" },
    { label: "Trending", to: "/trending", icon: "trending" },
    { label: "Unanswered", to: "/?sort=unanswered", icon: "unanswered", active: (path, sort) => path === "/" && sort === "unanswered" },
    { label: "Topics", to: "/topics", icon: "topics", active: (path) => path === "/topics" || path.startsWith("/topic/") },
    { label: "Saved", to: "/saved", icon: "saved" },
    { label: "Notifications", to: "/notifications", icon: "clock" },
];

function NavItems({ closeMenu, unreadCount, user }) {
    const location = useLocation();
    const { t } = useLanguage();
    const sort = new URLSearchParams(location.search).get("sort") || "";

    return (
        <>
            {navItems.map((item) => (
                <NavLink key={item.label} to={item.to} end={item.label === "Home"}
                    onClick={closeMenu}
                    className={({ isActive }) => {
                        const active = item.active ? item.active(location.pathname, sort) : isActive;
                        const homeClass = item.label === "Home" ? " nav-item-home" : "";
                        return `nav-item${homeClass}${active ? " active" : ""}`;
                    }}>
                    <Icon name={item.icon} />
                    <span>{t(item.label)}</span>
                </NavLink>
            ))}
            <div className="nav-divider" />
            <NavLink to="/users" onClick={closeMenu} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
                <Icon name="users" />
                <span>{t("Users")}</span>
            </NavLink>
            <NavLink to="/chat" onClick={closeMenu} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
                <Icon name="chat" />
                <span>{t("Chat")}</span>
                {unreadCount > 0 && (
                    <span className="chat-unread-badge" style={{ marginLeft: "auto" }}>
                        {unreadCount}
                    </span>
                )}
            </NavLink>
            <NavLink to="/ai-assistant" onClick={closeMenu} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
                <Icon name="sparkle" />
                <span>{t("Ask with AI")}</span>
            </NavLink>
            {(user?.role === "ADMIN" || user?.role === "SUPER_ADMIN") && (
                <NavLink to="/admin/dashboard" onClick={closeMenu}
                    className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
                    <Icon name="shield" />
                    <span>{t("Admin")}</span>
                </NavLink>
            )}
        </>
    );
}

export default function Layout({ children, user, onLogout }) {
    const { t, theme, toggleTheme } = useLanguage();
    const [search, setSearch] = useState("");
    const [menuOpen, setMenuOpen] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [notifications, setNotifications] = useState([]);
    const [notificationOpen, setNotificationOpen] = useState(false);
    const [notificationLoading, setNotificationLoading] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const isDedicatedPage = location.pathname === "/chat"
        || location.pathname === "/users"
        || location.pathname.startsWith("/users/");

    useEffect(() => {
        if (!user?.token) {
            setUnreadCount(0);
            return;
        }

        const updateUnread = async () => {
            try {
                const res = await getUnreadCount(user.token);
                setUnreadCount(res.unread_count || 0);
            } catch (e) {
                // Ignore transient errors
            }
        };

        updateUnread();
        const timer = setInterval(updateUnread, 15000);
        return () => clearInterval(timer);
    }, [user?.token]);

    useEffect(() => {
        if (!user?.token) return undefined;
        const socket = io(API_BASE_URL, {
            auth: { token: user.token },
            transports: ["websocket", "polling"]
        });
        socket.on("new_message", () => {
            getUnreadCount(user.token)
                .then((result) => setUnreadCount(result.unread_count || 0))
                .catch(() => {});
        });
        socket.on("conversation_updated", () => {
            getUnreadCount(user.token)
                .then((result) => setUnreadCount(result.unread_count || 0))
                .catch(() => {});
        });
        socket.on("messages_read", () => {
            getUnreadCount(user.token)
                .then((result) => setUnreadCount(result.unread_count || 0))
                .catch(() => {});
        });
        return () => socket.disconnect();
    }, [user?.token]);

    const loadNotifications = async () => {
        if (!user?.token) return;
        setNotificationLoading(true);
        try {
            const data = await getNotifications();
            setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        } catch (error) {
            console.error("Could not load notification bell items:", error);
            setNotifications([]);
        } finally {
            setNotificationLoading(false);
        }
    };

    const openNotificationBell = () => {
        const nextOpen = !notificationOpen;
        setNotificationOpen(nextOpen);
        if (nextOpen) loadNotifications();
    };

    const openNotification = async (notification) => {
        setNotificationOpen(false);
        if (!notification.is_read) {
            try {
                await markNotificationRead(notification.id, user.token);
            } catch (error) {
                console.error("Could not mark notification as read:", error);
            }
        }
        if (notification.sender_id) {
            navigate(`/chat?userId=${encodeURIComponent(notification.sender_id)}`);
        } else if (notification.question_id) {
            navigate(`/question/${encodeURIComponent(notification.question_id)}`);
        }
    };

    const openAsk = () => navigate(user ? "/ask" : "/login", user ? undefined : { state: { from: "/ask" } });

    if (isDedicatedPage) {
        return (
            <div className="site-shell dedicated-shell">
                <header className="dedicated-topbar">
                    <Link to="/" className="back-home-link">
                        <Icon name="home" />
                        <span>{t("Back to Home")}</span>
                    </Link>
                    {user && (
                        <div className="notification-bell-wrap">
                            <button type="button" className="notification-bell-button" aria-label={t("Notifications")}
                                aria-expanded={notificationOpen} onClick={openNotificationBell}>
                                <Icon name="bell" />
                                {unreadCount > 0 && <span className="notification-badge">{unreadCount}</span>}
                            </button>
                            {notificationOpen && (
                                <div className="notification-dropdown">
                                    {notificationLoading ? <p>{t("Loading notifications...")}</p> :
                                        notifications.length ? notifications.map((notification) => (
                                            <button type="button" key={notification.id}
                                                className={`notification-item${notification.is_read ? "" : " unread"}`}
                                                onClick={() => openNotification(notification)}>
                                                <strong>{notification.sender_name || t("Notification")}</strong>
                                                <span>{notification.message}</span>
                                                <small>{formatNotificationTime(notification.created_at)}</small>
                                            </button>
                                        )) : <p>{t("No notifications yet.")}</p>}
                                </div>
                            )}
                        </div>
                    )}
                    {user
                        ? <button className="button button-outline logout-button" onClick={() => onLogout()}>{t("Sign Out")}</button>
                        : <Link className="button button-outline" to="/login">{t("Sign In")}</Link>}
                    <ThemeToggle theme={theme} onToggle={toggleTheme} />
                    <LanguageSelector />
                    <button
                        type="button"
                        className="mobile-menu-button dedicated-menu-button"
                        aria-label={t("Toggle navigation")}
                        aria-expanded={menuOpen}
                        onClick={() => setMenuOpen((current) => !current)}
                    >
                        <Icon name="moreVertical" />
                    </button>
                    {menuOpen && (
                        <nav className="dedicated-menu" aria-label={t("Main navigation")}>
                            <Link to="/" onClick={() => setMenuOpen(false)}>{t("Home")}</Link>
                            <Link to="/users" onClick={() => setMenuOpen(false)}>{t("Users")}</Link>
                            <Link to="/chat" onClick={() => setMenuOpen(false)}>{t("Chat")}</Link>
                            <Link to="/topics" onClick={() => setMenuOpen(false)}>{t("Topics")}</Link>
                        </nav>
                    )}
                </header>
                <main className="dedicated-page-content">
                    <Outlet context={{ searchQuery: search, onAsk: openAsk }} />
                </main>
                <MobileHomeBar />
            </div>
        );
    }

    return (
        <div className="site-shell">
            <header className="topbar">
                <Link to="/" className="brand-lockup"><span className="brand-mark"><Icon name="chat" /></span><span>Discuss</span></Link>
                <label className="search-box">
                    <input type="search" placeholder={t("Search questions, topics, people")} value={search}
                        onChange={(event) => setSearch(event.target.value)} />
                </label>
                <div className="account-actions">
                    {user ? (
                        <>
                            <div className="notification-bell-wrap">
                                <button type="button" className="notification-bell-button" aria-label={t("Notifications")}
                                    aria-expanded={notificationOpen} onClick={openNotificationBell}>
                                    <Icon name="bell" />
                                    {unreadCount > 0 && <span className="notification-badge">{unreadCount}</span>}
                                </button>
                                {notificationOpen && (
                                    <div className="notification-dropdown">
                                        {notificationLoading ? <p>{t("Loading notifications...")}</p> :
                                            notifications.length ? notifications.map((notification) => (
                                                <button type="button" key={notification.id}
                                                    className={`notification-item${notification.is_read ? "" : " unread"}`}
                                                    onClick={() => openNotification(notification)}>
                                                    <strong>{notification.sender_name || t("Notification")}</strong>
                                                    <span>{notification.message}</span>
                                                    <small>{formatNotificationTime(notification.created_at)}</small>
                                                </button>
                                            )) : <p>{t("No notifications yet.")}</p>}
                                    </div>
                                )}
                            </div>
                            <button className="button button-outline logout-button" onClick={() => onLogout()}>{t("Sign Out")}</button>
                        </>
                    ) : (
                        <Link className="button button-outline" to="/login">{t("Sign In")}</Link>
                    )}
                    <ThemeToggle theme={theme} onToggle={toggleTheme} />
                    <LanguageSelector />
                    <button className="mobile-menu-button" aria-label={t("Toggle navigation")} aria-expanded={menuOpen}
                        aria-controls="primary-navigation" onClick={() => setMenuOpen(!menuOpen)}>
                        <Icon name="moreVertical" />
                    </button>
                </div>
            </header>

            <div className="page-grid">
                <aside className={`left-sidebar${menuOpen ? " mobile-open" : ""}`}>
                    <nav id="primary-navigation" className="primary-nav" aria-label={t("Main navigation")}>
                        <label className="mobile-search-box">
                            <Icon name="search" />
                            <input type="search" placeholder={t("Search questions, topics, people")} value={search}
                                onChange={(event) => setSearch(event.target.value)} />
                        </label>
                        <NavItems closeMenu={() => setMenuOpen(false)} unreadCount={unreadCount} user={user} />
                    </nav>
                </aside>
                <main className="feed-column"><Outlet context={{ searchQuery: search, onAsk: openAsk }} /></main>
                <aside className="right-sidebar">
                    <PopularTopics />
                    <section className="sidebar-card rules-card">
                        <h2>{t("Community rules")}</h2>
                        <ol>
                            <li>{t("Be kind and respectful")}</li>
                            <li>{t("Search before you ask")}</li>
                            <li>{t("Give details and code")}</li>
                            <li>{t("Mark the best answer")}</li>
                        </ol>
                    </section>
                </aside>
            </div>
            <MobileHomeBar />
        </div>
    );
}

