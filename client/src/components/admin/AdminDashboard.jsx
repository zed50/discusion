import React, { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Navigate, useLocation, useNavigate } from "react-router-dom";
import Icon from "../layout/Icon";
import LanguageSelector from "../layout/LanguageSelector";
import { useLanguage } from "../../i18n/LanguageContext";
import { getAvailableGroups } from "../../api/groupAPI";
import {
    getAdminStats, getAdminUsers, setUserStatus, permanentlyBlockUser, deleteRejectedUser, getAdmins, createAdmin,
    updateAdmin, deleteAdmin, getActivity, deleteActivityLog, getGroupStats, assignAccountGroup,
    getAdminReports
} from "../../api/adminAPI";

function StatusBadge({ status, t }) {
    return <span className={`status-badge status-${String(status).toLowerCase()}`}>{t(status)}</span>;
}

function translateActivityDescription(description, t) {
    if (typeof description !== "string") return description;
    let match = description.match(/^Permanently blocked user ID (\d+); administrator role ([A-Z_]+)\.$/);
    if (match) {
        return t("Permanently blocked user ID {id}; administrator role {role}.", {
            id: match[1],
            role: t(match[2]),
        });
    }

    match = description.match(/^(.+) changed to (PENDING|APPROVED|REJECTED|SUSPENDED)$/);
    if (match) {
        return t("User {username} changed to {status}.", {
            username: match[1],
            status: t(match[2]),
        });
    }

    match = description.match(/^Deleted rejected user account (.+)$/);
    if (match) return t("Deleted rejected user account {username}.", { username: match[1] });

    match = description.match(/^Created admin account (.+)$/);
    if (match) return t("Created admin account {username}.", { username: match[1] });

    match = description.match(/^Updated admin account (.+)$/);
    if (match) return t("Updated admin account {id}.", { id: match[1] });

    match = description.match(/^Deleted admin account (.+)$/);
    if (match) return t("Deleted admin account {username}.", { username: match[1] });

    return t(description);
}

export default function AdminDashboard({ user, onLogout }) {
    const { t, theme, toggleTheme, language } = useLanguage();
    const isSuperAdmin = user?.role === "SUPER_ADMIN";
    const canDeleteActivityLogs = isSuperAdmin;
    const homePath = "/";
    const homeLabel = t("Home - Platform Homepage");
    const navigate = useNavigate();
    const location = useLocation();
    const section = location.pathname.split("/").filter(Boolean)[1] || "dashboard";
    const [selectedGroupId, setSelectedGroupId] = useState(new URLSearchParams(location.search).get("group") || "");
    const [groups, setGroups] = useState([]);
    const [groupStats, setGroupStats] = useState([]);
    const [report, setReport] = useState(null);
    const [stats, setStats] = useState(null);
    const [trend, setTrend] = useState([]);
    const [users, setUsers] = useState([]);
    const [blockingUserIds, setBlockingUserIds] = useState(() => new Set());
    const [deletingRejectedUserIds, setDeletingRejectedUserIds] = useState(() => new Set());
    const [admins, setAdmins] = useState([]);
    const [logs, setLogs] = useState([]);
    const [selectedActivityLog, setSelectedActivityLog] = useState(null);
    const [isDeletingActivityLog, setIsDeletingActivityLog] = useState(false);
    const [deleteActivityError, setDeleteActivityError] = useState("");
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState(section === "pending" ? "PENDING"
        : section === "approved" ? "APPROVED"
        : section === "rejected" ? "REJECTED" : "");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [adminForm, setAdminForm] = useState({
        first_name: "", last_name: "", email: "", password: "", group_id: ""
    });
    const activityDeleteDialogRef = useRef(null);

    useEffect(() => {
        window.scrollTo(0, 0);
        const dialog = activityDeleteDialogRef.current;
        if (dialog?.open) dialog.close();
        setSelectedActivityLog(null);
        setDeleteActivityError("");
    }, [location.pathname]);

    useEffect(() => {
        const dialog = activityDeleteDialogRef.current;
        if (selectedActivityLog && dialog && !dialog.open) dialog.showModal();
    }, [selectedActivityLog]);

    useEffect(() => {
        setSelectedGroupId(new URLSearchParams(location.search).get("group") || "");
    }, [location.search]);

    useEffect(() => {
        if (!user?.token) return;
        getAdminStats(user.token, selectedGroupId).then((data) => {
            setStats(data.stats);
            setTrend(data.trend || []);
        }).catch((e) => setError(t(e.message)));
    }, [user?.token, selectedGroupId, t]);

    useEffect(() => {
        if (!user?.token || !isSuperAdmin) return;
        Promise.all([getAvailableGroups(), getGroupStats(user.token)]).then(([availableGroups, summary]) => {
            setGroups(availableGroups);
            setGroupStats(summary.groups || []);
        }).catch((groupError) => setError(t(groupError.message)));
    }, [user?.token, isSuperAdmin, t]);

    useEffect(() => {
        if (!user?.token) return;
        const nextStatus = section === "pending" ? "PENDING"
            : section === "approved" ? "APPROVED"
            : section === "rejected" ? "REJECTED" : "";
        setStatus(nextStatus);
    }, [section, location.pathname]);

    useEffect(() => {
        if (!user?.token || !["users", "pending", "approved", "rejected"].includes(section)) return;
        const timer = setTimeout(() => {
            const groupFilter = selectedGroupId ? `&group_id=${encodeURIComponent(selectedGroupId)}` : "";
            getAdminUsers(user.token, `?search=${encodeURIComponent(search)}&status=${status}&limit=100${groupFilter}`)
                .then((data) => setUsers(data.users))
                .catch((e) => setError(t(e.message)));
        }, 200);
        return () => clearTimeout(timer);
    }, [search, status, section, user?.token, isSuperAdmin, selectedGroupId, t]);

    useEffect(() => {
        if (!user?.token) return;
        if (section === "admins" && isSuperAdmin) {
            getAdmins(user.token, selectedGroupId).then((data) => setAdmins(data.admins)).catch((e) => setError(t(e.message)));
        }
        if (section === "activity") {
            getActivity(user.token, selectedGroupId).then((data) => setLogs(data.logs)).catch((e) => setError(t(e.message)));
        }
        if (section === "reports") {
            getAdminReports(user.token, selectedGroupId).then(setReport).catch((e) => setError(t(e.message)));
        }
    }, [section, isSuperAdmin, user?.token, selectedGroupId, t]);

    if (user?.role !== "ADMIN" && user?.role !== "SUPER_ADMIN") {
        return <Navigate to="/" replace />;
    }

    const roleItems = isSuperAdmin
        ? [
            ["dashboard", "Dashboard", "home"], ["admins", "Manage Admins", "users"],
            ["users", "Manage Users", "users"], ["pending", "Pending Approvals", "clock"],
            ["groups", "Group Management", "users"],
            ["activity", "Activity Logs", "clock"], ["reports", "Reports", "chart"]
        ]
        : [
            ["dashboard", "Dashboard", "home"], ["pending", "Pending Approvals", "clock"],
            ["approved", "Approved Users", "check"], ["rejected", "Rejected Users", "close"],
            ["users", "Manage Users", "users"],
            ["activity", "Activity Logs", "clock"], ["reports", "Reports", "chart"], ["profile", "Profile", "user"]
        ];

    if (!isSuperAdmin && (section === "admins" || section === "groups")) {
        return <Navigate to="/admin/dashboard" replace />;
    }
    if (section === "discussions" || section === "notifications") {
        return <Navigate to="/admin/dashboard" replace />;
    }

    const actOnUser = async (id, nextStatus) => {
        const confirmation = nextStatus === "APPROVED" ? t("Approve this user's access?")
            : t("Change this user's status to {status}?", { status: t(nextStatus) });
        if (!window.confirm(confirmation)) return;
        try {
            await setUserStatus(user.token, id, nextStatus);
            setNotice(nextStatus === "APPROVED" ? t("User access approved.")
                : t("User status changed to {status}.", { status: t(nextStatus.toLowerCase()) }));
            setError("");
            const groupFilter = selectedGroupId ? `&group_id=${encodeURIComponent(selectedGroupId)}` : "";
            const data = await getAdminUsers(user.token, `?search=${encodeURIComponent(search)}&status=${status}&limit=100${groupFilter}`);
            setUsers(data.users);
        } catch (e) {
            setError(t(e.message));
        }
    };

    const permanentlyBlockUserAccount = async (member) => {
        if (!window.confirm(
            t("Are you sure you want to permanently block this user? This action cannot be undone. The user will lose access to the platform permanently.")
        )) return;
        const userId = String(member.id);
        setBlockingUserIds((current) => new Set(current).add(userId));
        try {
            await permanentlyBlockUser(user.token, member.id);
            setUsers((current) => current.filter((item) => String(item.id) !== userId));
            const statusKey = `${String(member.approval_status).toLowerCase()}_users`;
            setStats((current) => current ? {
                ...current,
                total_users: Math.max(0, (Number(current.total_users) || 0) - 1),
                [statusKey]: Math.max(0, (Number(current[statusKey]) || 0) - 1)
            } : current);
            setNotice(t("User permanently blocked and removed successfully."));
            setError("");
        } catch (blockError) {
            setError(t(blockError.message || "Could not permanently block this user. Please try again."));
        } finally {
            setBlockingUserIds((current) => {
                const next = new Set(current);
                next.delete(userId);
                return next;
            });
        }
    };

    const removeRejectedUser = async (member) => {
        const username = member.full_name || member.username;
        if (!window.confirm(
            t("Permanently delete {username}'s rejected account? This also deletes their questions and answers. This action cannot be undone.", { username })
        )) return;
        setDeletingRejectedUserIds((current) => new Set(current).add(String(member.id)));
        try {
            await deleteRejectedUser(user.token, member.id);
            setUsers((current) => current.filter((item) => String(item.id) !== String(member.id)));
            setStats((current) => current ? {
                ...current,
                total_users: Math.max(0, (Number(current.total_users) || 0) - 1),
                rejected_users: Math.max(0, (Number(current.rejected_users) || 0) - 1)
            } : current);
            setNotice(t("{username}'s rejected account and related records were permanently deleted.", { username }));
            setError("");
        } catch (deleteError) {
            setError(t(deleteError.message || "Could not delete the rejected user. Please try again."));
        } finally {
            setDeletingRejectedUserIds((current) => {
                const next = new Set(current);
                next.delete(String(member.id));
                return next;
            });
        }
    };

    const submitAdmin = async (event) => {
        event.preventDefault();
        try {
            await createAdmin(user.token, adminForm);
            setNotice(t("Admin account created successfully."));
            setAdminForm({ first_name: "", last_name: "", email: "", password: "", group_id: "" });
            setAdmins((await getAdmins(user.token)).admins);
        } catch (e) {
            setError(t(e.message));
        }
    };

    const toggleAdmin = async (admin) => {
        const nextStatus = admin.approval_status === "SUSPENDED" ? "APPROVED" : "SUSPENDED";
        if (!window.confirm(t("{action} {username}?", {
            action: t(nextStatus === "APPROVED" ? "Activate" : "Suspend"),
            username: admin.username
        }))) return;
        try {
            await updateAdmin(user.token, admin.id, { approval_status: nextStatus });
            setNotice(t("Admin {status} successfully.", {
                status: t(nextStatus === "APPROVED" ? "activated" : "suspended")
            }));
            setAdmins((await getAdmins(user.token)).admins);
        } catch (e) {
            setError(t(e.message));
        }
    };

    const removeAdmin = async (admin) => {
        if (!window.confirm(t("Delete admin {username}? This cannot be undone.", { username: admin.username }))) return;
        try {
            await deleteAdmin(user.token, admin.id);
            setNotice(t("Admin account deleted successfully."));
            setAdmins((await getAdmins(user.token)).admins);
        } catch (e) {
            setError(t(e.message));
        }
    };

    const confirmActivityLogDelete = async () => {
        if (!selectedActivityLog || isDeletingActivityLog) return;
        setIsDeletingActivityLog(true);
        setDeleteActivityError("");
        try {
            await deleteActivityLog(user.token, selectedActivityLog.id);
            setLogs((currentLogs) => currentLogs.filter(
                (log) => String(log.id) !== String(selectedActivityLog.id)
            ));
            setNotice(t("Activity log #{id} deleted.", { id: selectedActivityLog.id }));
            setError("");
            const dialog = activityDeleteDialogRef.current;
            if (dialog?.open) dialog.close();
            setSelectedActivityLog(null);
        } catch (deleteError) {
            setDeleteActivityError(t(deleteError.message || "Could not delete the activity log. Please try again."));
        } finally {
            setIsDeletingActivityLog(false);
        }
    };

    const cancelActivityLogDelete = () => {
        if (isDeletingActivityLog) return;
        const dialog = activityDeleteDialogRef.current;
        if (dialog?.open) dialog.close();
        setSelectedActivityLog(null);
        setDeleteActivityError("");
    };

    const editAdmin = async (admin) => {
        const firstName = window.prompt(t("First Name"), admin.first_name || "");
        if (firstName === null) return;
        const lastName = window.prompt(t("Last Name"), admin.last_name || "");
        if (lastName === null) return;
        const email = window.prompt(t("Email"), admin.email);
        if (email === null) return;
        try {
            await updateAdmin(user.token, admin.id, {
                first_name: firstName.trim(), last_name: lastName.trim(), email: email.trim()
            });
            setNotice(t("Admin account updated successfully."));
            setAdmins((await getAdmins(user.token)).admins);
        } catch (e) {
            setError(t(e.message));
        }
    };

    const changeAdminGroup = async (adminId, groupId) => {
        try {
            await updateAdmin(user.token, adminId, { group_id: Number(groupId) });
            setAdmins((await getAdmins(user.token, selectedGroupId)).admins);
        } catch (groupError) {
            setError(t(groupError.message));
        }
    };

    const assignLegacyGroup = async (memberId, groupId) => {
        try {
            await assignAccountGroup(user.token, memberId, Number(groupId));
            const group = groups.find((item) => Number(item.id) === Number(groupId));
            setUsers((current) => current.map((member) => Number(member.id) === Number(memberId)
                ? { ...member, group_id: Number(groupId), group_name: group?.name }
                : member));
            setGroupStats((await getGroupStats(user.token)).groups || []);
        } catch (groupError) {
            setError(t(groupError.message));
        }
    };

    const cards = useMemo(() => {
        if (!stats) return [];
        return [
            ["Total Users", stats.total_users, "users"],
            ...(isSuperAdmin ? [["Total Admins", stats.total_admins, "shield"]] : []),
            ["Pending", stats.pending_users, "clock"],
            ["Approved", stats.approved_users, "check"],
            ["Rejected", stats.rejected_users, "close"],
            ["Suspended", stats.suspended_users, "close"]
        ];
    }, [stats, isSuperAdmin]);

    const renderNavItem = ([key, label, icon]) => (
        <NavLink
            key={key}
            to={`/admin/${key}`}
            className={({ isActive }) => `admin-nav-item admin-nav-item-${key}${isActive ? " active" : ""}`}
        >
            <Icon name={icon} /><span>{t(label)}</span>
        </NavLink>
    );

    return (
        <div className={`admin-shell${isSuperAdmin ? " super-admin-shell" : ""}`}>
            <aside className="admin-sidebar">
                <div className="admin-brand"><span className="brand-mark"><Icon name="shield" /></span><strong>{t("Admin Center")}</strong></div>
                <nav aria-label={t("Admin navigation")}>
                    {roleItems.map(renderNavItem)}
                </nav>
                <button className="admin-logout" onClick={() => { onLogout(); navigate("/"); }}><Icon name="logout" />{t("Sign Out")}</button>
            </aside>
            <NavLink
                to={homePath}
                end
                aria-label={homeLabel}
                className={({ isActive }) => `mobile-bottom-home admin-mobile-home${isActive ? " active" : ""}`}
            >
                <Icon name="home" /><span>{t("Home")}</span>
            </NavLink>
            <main className="admin-main">
                <header className="admin-header">
                    <div>
                        <p>{t(isSuperAdmin ? "Super Admin" : "Administrator")}</p>
                        <h1>{t(roleItems.find(([key]) => key === section)?.[1] || "Dashboard")}</h1>
                    </div>
                    <div className="admin-header-actions">
                        {isSuperAdmin && (
                            <select
                                aria-label={t("Filter by group")}
                                value={selectedGroupId}
                                onChange={(event) => {
                                    const nextGroupId = event.target.value;
                                    setSelectedGroupId(nextGroupId);
                                    navigate({
                                        pathname: location.pathname,
                                        search: nextGroupId ? `?group=${encodeURIComponent(nextGroupId)}` : ""
                                    }, { replace: true });
                                }}
                            >
                                <option value="">{t("All Groups")}</option>
                                {groups.map((group) => (
                                    <option key={group.id} value={group.id}>{t(group.name)}</option>
                                ))}
                            </select>
                        )}
                        <button type="button" className="theme-toggle"
                            aria-label={t(`Switch to ${theme === "dark" ? "light" : "dark"} mode`)}
                            title={t(`Switch to ${theme === "dark" ? "light" : "dark"} mode`)}
                            onClick={toggleTheme}>
                            <Icon name={theme === "dark" ? "sun" : "moon"} />
                        </button>
                        <LanguageSelector />
                        <button className="button button-outline" onClick={() => navigate("/")}>{t("Back to platform")}</button>
                    </div>
                </header>
                {notice && <div className="admin-notice success" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
                {error && <div className="admin-notice error" role="alert">{error}<button onClick={() => setError("")}>×</button></div>}

                {section === "dashboard" && (
                    <>
                        <section className="stat-grid">
                            {cards.map(([label, value, icon]) => (
                                <article className="stat-card" key={label}><div className="stat-icon"><Icon name={icon} /></div><div><p>{t(label)}</p><strong>{value ?? 0}</strong></div></article>
                            ))}
                        </section>
                        <section className="admin-card trend-card">
                            <h2>{t("Registration activity (30 days)")}</h2>
                            <div className="trend-bars" aria-label={t("Registration trend")}>
                                {trend.length ? trend.map((item) => {
                                    const height = Math.max(8, Math.min(100, Number(item.registrations) * 20));
                                    return (
                                        <div className="trend-column" key={item.date} title={t("{date}: {registrations} registrations, {approved} approved", {
                                            date: item.date,
                                            registrations: item.registrations,
                                            approved: item.approved
                                        })}>
                                            <span style={{ height: `${height}%` }} />
                                            <small>{new Date(item.date).toLocaleDateString(language === "am" ? "am-ET" : "en-US", { month: "short", day: "numeric" })}</small>
                                        </div>
                                    );
                                }) : <p className="empty-table">{t("No recent registration activity.")}</p>}
                            </div>
                        </section>
                    </>
                )}

                {section === "groups" && isSuperAdmin && (
                    <section className="group-management">
                        <div className="group-management-grid">
                            {groupStats.map((group) => (
                                <button
                                    type="button"
                                    key={group.id}
                                    className={`admin-card group-management-card${Number(selectedGroupId) === Number(group.id) ? " selected" : ""}`}
                                    onClick={() => navigate(`/admin/groups?group=${group.id}`)}
                                >
                                    <h2>{t(group.name)}</h2>
                                    <span>{t("Registered Users")}: {group.registered_users}</span>
                                    <span>{t("Approved")}: {group.approved_users}</span>
                                    <span>{t("Pending")}: {group.pending_users}</span>
                                    <span>{t("Rejected")}: {group.rejected_users}</span>
                                    <span>{t("Questions")}: {group.questions}</span>
                                    <span>{t("Answers")}: {group.answers}</span>
                                    <span>{t("Comments")}: {group.comments}</span>
                                    <span>{t("Assigned Admins")}: {group.assigned_admins}</span>
                                </button>
                            ))}
                        </div>
                        {selectedGroupId && (
                            <div className="admin-card table-card group-detail-card">
                                <h2>{t(groups.find((group) => Number(group.id) === Number(selectedGroupId))?.name || "Group")}</h2>
                                <p>{t("Selected group summary")}</p>
                                <NavLink className="button button-outline" to={`/admin/users?group=${selectedGroupId}`}>
                                    {t("Manage Group Users")}
                                </NavLink>
                                <NavLink className="button button-outline" to={`/admin/activity?group=${selectedGroupId}`}>
                                    {t("View Group Activity")}
                                </NavLink>
                            </div>
                        )}
                    </section>
                )}

                {section === "admins" && isSuperAdmin && (
                    <section className="admin-content-grid">
                        <form className="admin-card admin-create-form" onSubmit={submitAdmin}>
                            <h2>{t("Create Admin")}</h2>
                            {["first_name", "last_name", "email", "password"].map((field) => (
                                <label key={field}>{t({
                                    first_name: "First Name", last_name: "Last Name", email: "Email", password: "Password"
                                }[field])} *
                                    <input type={field === "password" ? "password" : field === "email" ? "email" : "text"}
                                        value={adminForm[field]} required
                                        onChange={(e) => setAdminForm({ ...adminForm, [field]: e.target.value })} />
                                </label>
                            ))}
                            <label>{t("Assign Group")} *
                                <select value={adminForm.group_id} required
                                    onChange={(event) => setAdminForm({ ...adminForm, group_id: event.target.value })}>
                                    <option value="">{t("Select a group")}</option>
                                    {groups.map((group) => <option key={group.id} value={group.id}>{t(group.name)}</option>)}
                                </select>
                            </label>
                            <button className="button button-primary" type="submit">{t("Create Admin")}</button>
                        </form>
                        <div className="admin-card table-card">
                            <h2>{t("Admin Accounts")}</h2>
                            <div className="table-scroll">
                                <table><thead><tr><th>{t("Name")}</th><th>{t("Email")}</th><th>{t("Group")}</th><th>{t("Role")}</th><th>{t("Status")}</th><th>{t("Actions")}</th></tr></thead>
                                    <tbody>{admins.filter((item) => item.role === "ADMIN").map((admin) => (
                                        <tr key={admin.id}><td>{admin.full_name || [admin.first_name, admin.last_name].filter(Boolean).join(" ")}</td><td>{admin.email}</td>
                                            <td><select value={admin.group_id || ""} aria-label={t("Assign Group")}
                                                onChange={(event) => changeAdminGroup(admin.id, event.target.value)}>
                                                <option value="" disabled>{t("Group not assigned")}</option>
                                                {groups.map((group) => <option key={group.id} value={group.id}>{t(group.name)}</option>)}
                                            </select></td>
                                            <td>{t(admin.role)}</td><td><StatusBadge status={admin.approval_status} t={t} /></td>
                                            <td className="table-actions"><button onClick={() => editAdmin(admin)}>{t("Edit")}</button><button onClick={() => toggleAdmin(admin)}>{t(admin.approval_status === "SUSPENDED" ? "Activate" : "Suspend")}</button><button className="danger" onClick={() => removeAdmin(admin)}>{t("Delete")}</button></td>
                                        </tr>
                                    ))}</tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                )}

                {!["dashboard", "admins", "activity", "reports", "profile"].includes(section) && (
                    <section className="admin-card table-card">
                        <div className="table-toolbar">
                            <input type="search" placeholder={t("Search name or email")} value={search} onChange={(e) => setSearch(e.target.value)} />
                            <select value={status} onChange={(e) => setStatus(e.target.value)}>
                                <option value="">{t("All statuses")}</option><option value="PENDING">{t("Pending")}</option><option value="APPROVED">{t("Approved")}</option>
                                <option value="REJECTED">{t("Rejected")}</option><option value="SUSPENDED">{t("Suspended")}</option>
                            </select>
                        </div>
                        <div className="table-scroll">
                            <table className={section === "rejected" ? "rejected-users-table" : undefined}>
                                <thead>
                                    <tr>
                                        <th scope="col">{t("Name")}</th><th scope="col">{t("Email")}</th><th scope="col">{t("Group")}</th><th scope="col">{t("Registered")}</th>
                                        <th scope="col">{t("Status")}</th><th scope="col">{t("Actions")}</th><th scope="col">{t("Block")}</th>
                                        {section === "rejected" && <th scope="col">{t("Delete")}</th>}
                                    </tr>
                                </thead>
                                <tbody>{users.map((member) => (
                                    <tr key={member.id}>
                                        <td><strong>{[member.first_name, member.last_name].filter(Boolean).join(" ") || member.full_name || member.username}</strong></td>
                                        <td>{member.email}</td>
                                        <td>{member.group_id
                                            ? t(member.group_name || groups.find((group) => Number(group.id) === Number(member.group_id))?.name || "Group")
                                            : isSuperAdmin
                                                ? <select aria-label={t("Assign Group")} defaultValue=""
                                                    onChange={(event) => assignLegacyGroup(member.id, event.target.value)}>
                                                    <option value="" disabled>{t("Select a group")}</option>
                                                    {groups.map((group) => <option key={group.id} value={group.id}>{t(group.name)}</option>)}
                                                </select>
                                                : t("Group not assigned")}
                                        </td>
                                        <td>{member.created_at ? new Date(member.created_at).toLocaleDateString(language === "am" ? "am-ET" : "en-US") : "-"}</td><td><StatusBadge status={member.approval_status} t={t} /></td>
                                        <td className="table-actions">
                                            {["PENDING", "REJECTED"].includes(member.approval_status) && <button onClick={() => actOnUser(member.id, "APPROVED")}>{t("Approve")}</button>}
                                            {member.approval_status !== "REJECTED" && <button className="danger" onClick={() => actOnUser(member.id, "REJECTED")}>{t("Reject")}</button>}
                                        </td>
                                        <td className="table-actions">
                                            <button
                                                className="danger"
                                                disabled={blockingUserIds.has(String(member.id))}
                                                onClick={() => permanentlyBlockUserAccount(member)}
                                            >
                                                {t(blockingUserIds.has(String(member.id)) ? "Blocking..." : "Block")}
                                            </button>
                                        </td>
                                        {section === "rejected" && (
                                            <td>
                                                <button
                                                    type="button"
                                                    className="rejected-user-delete-button"
                                                    aria-label={t("Delete rejected user {username}", { username: member.username })}
                                                    title={t("Permanently delete this rejected user")}
                                                    disabled={deletingRejectedUserIds.has(String(member.id))}
                                                    onClick={() => removeRejectedUser(member)}
                                                >
                                                    <Icon name="trash" />
                                                    <span>{t(deletingRejectedUserIds.has(String(member.id)) ? "Deleting..." : "Delete")}</span>
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}</tbody>
                            </table>
                            {!users.length && <p className="empty-table">{t("No users found.")}</p>}
                        </div>
                    </section>
                )}

                {section === "reports" && report && (
                    <section className="stat-grid report-stat-grid">
                        {[
                            ["Registered Users", report.registered_users],
                            ["Approved", report.approved_users],
                            ["Pending", report.pending_users],
                            ["Rejected", report.rejected_users],
                            ["Permanently Blocked", report.permanently_blocked_users],
                            ["Questions", report.questions],
                            ["Answers", report.answers],
                            ["Comments", report.comments]
                        ].map(([label, value]) => (
                            <article className="stat-card" key={label}>
                                <div><p>{t(label)}</p><strong>{value || 0}</strong></div>
                            </article>
                        ))}
                    </section>
                )}

                {section === "activity" && (
                    <section className="admin-card table-card">
                        <h2>{t("Activity Logs")}</h2>
                        <div className={`table-scroll${canDeleteActivityLogs ? " activity-logs-scroll" : ""}`}>
                            <table className={canDeleteActivityLogs ? "activity-logs-table" : undefined}>
                                {canDeleteActivityLogs && (
                                    <colgroup>
                                        <col className="activity-col-action" />
                                        <col className="activity-col-actor" />
                                        <col className="activity-col-target" />
                                        <col className="activity-col-description" />
                                        <col className="activity-col-time" />
                                        <col className="activity-col-delete" />
                                    </colgroup>
                                )}
                                <thead>
                                    <tr>
                                        <th scope="col">{t("Action")}</th><th scope="col">{t("Actor")}</th><th scope="col">{t("Target")}</th>
                                        <th scope="col">{t("Description")}</th><th scope="col">{t("Time")}</th>
                                        {canDeleteActivityLogs && <th scope="col">{t("Delete")}</th>}
                                    </tr>
                                </thead>
                                <tbody>{logs.map((log) => (
                                    <tr key={log.id}>
                                        <td>{canDeleteActivityLogs
                                            ? <span className="activity-action-badge" title={t(log.action)}>{t(log.action)}</span>
                                            : t(log.action)}
                                        </td>
                                        <td>{log.actor_name || "-"}</td><td>{log.target_name || (log.target_user_id ? t("User #{id}", { id: log.target_user_id }) : "-")}</td>
                                        <td className="activity-description-cell">{translateActivityDescription(log.description, t)}</td>
                                        <td className="activity-time-cell">{new Date(log.created_at).toLocaleString(language === "am" ? "am-ET" : "en-US")}</td>
                                        {canDeleteActivityLogs && (
                                            <td>
                                                <button
                                                    type="button"
                                                    className="activity-delete-button"
                                                    aria-label={t("Delete activity log {id}", { id: log.id })}
                                                    title={t("Delete activity log {id}", { id: log.id })}
                                                    onClick={() => {
                                                        setDeleteActivityError("");
                                                        setSelectedActivityLog(log);
                                                    }}
                                                >
                                                    <Icon name="trash" /><span>{t("Delete")}</span>
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}</tbody>
                            </table>
                        </div>
                    </section>
                )}

                {selectedActivityLog && (
                    <dialog
                        ref={activityDeleteDialogRef}
                        className="activity-delete-dialog"
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="activity-delete-title"
                        aria-describedby="activity-delete-description"
                        onCancel={(event) => {
                            event.preventDefault();
                            cancelActivityLogDelete();
                        }}
                    >
                        <h2 id="activity-delete-title">{t("Delete activity log?")}</h2>
                        <p id="activity-delete-description">
                            {t("Permanently delete activity log #{id}: {description}", {
                                id: selectedActivityLog.id,
                                description: t(selectedActivityLog.description)
                            })}{" "}{t("This action cannot be undone.")}
                        </p>
                        {deleteActivityError && <p className="activity-delete-error" role="alert">{deleteActivityError}</p>}
                        <div className="activity-delete-actions">
                            <button type="button" className="button button-outline" autoFocus disabled={isDeletingActivityLog} onClick={cancelActivityLogDelete}>
                                {t("Cancel")}
                            </button>
                            <button type="button" className="button activity-delete-confirm" disabled={isDeletingActivityLog} onClick={confirmActivityLogDelete}>
                                {t(isDeletingActivityLog ? "Deleting..." : "Confirm Delete")}
                            </button>
                        </div>
                    </dialog>
                )}

                {section === "profile" && <section className="admin-card profile-card"><h2>{t("Admin Profile")}</h2><p>{t("Signed in as")} <strong>{user.username}</strong></p><p>{t("Role:")} <StatusBadge status={user.role} t={t} /></p></section>}
            </main>
        </div>
    );
}
