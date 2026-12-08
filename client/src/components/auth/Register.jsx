import React, { useCallback, useEffect, useState } from "react";
import { register } from "../../api/authAPI";
import { getAvailableGroups } from "../../api/groupAPI";
import { Link, useNavigate } from "react-router-dom";
import { useLanguage } from "../../i18n/LanguageContext";

function Register() {
    const { t } = useLanguage();
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [password, setPassword] = useState("");
    const [email, setEmail] = useState("");
    const [groupId, setGroupId] = useState("");
    const [groups, setGroups] = useState([]);
    const [groupsLoading, setGroupsLoading] = useState(true);
    const [groupLoadError, setGroupLoadError] = useState("");
    const [groupLoadFailed, setGroupLoadFailed] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const loadGroups = useCallback(async () => {
        setGroupsLoading(true);
        setGroupLoadError("");
        setGroupLoadFailed(false);
        try {
            const items = await getAvailableGroups();
            setGroups(items);
            if (items.length === 0) {
                setGroupLoadError(t("No groups are currently available. Please contact the administrator."));
            }
        } catch (loadError) {
            console.error("Could not load registration groups:", loadError);
            setGroups([]);
            setGroupId("");
            setGroupLoadError(t("Unable to load groups. Please try again."));
            setGroupLoadFailed(true);
        } finally {
            setGroupsLoading(false);
        }
    }, [t]);

    useEffect(() => { loadGroups(); }, [loadGroups]);

    const handleRegister = async (e) => {
        e.preventDefault();
        setError("");
        setLoading(true);
        try {
            const data = await register({
                first_name: firstName,
                last_name: lastName,
                email,
                group_id: Number(groupId),
                password
            });
            if (data.error) {
                setError(t(typeof data.error === "string" ? data.error : "Registration failed. Please try another email."));
            } else if (data.message) {
                navigate("/login", { state: { registrationMessage: data.message } });
            } else {
                setError(t(data.message || "Registration failed. Please try again."));
            }
        } catch (registerError) {
            console.error("Registration failed:", registerError);
            setError(t("Registration failed. Check the server connection and try again."));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-wrapper">
            <div className="form-container">
                <h2 style={{ textAlign: "center" }}>{t("Create Your Account")}</h2>
                {error && <p className="error-message" role="alert">{error}</p>}
                <form onSubmit={handleRegister}>
                    <label>{t("First Name")} *
                        <input autoComplete="given-name" placeholder={t("First Name")} value={firstName}
                            onChange={(e) => setFirstName(e.target.value)} maxLength={50} required />
                    </label>
                    <label>{t("Last Name")} *
                        <input autoComplete="family-name" placeholder={t("Last Name")} value={lastName}
                            onChange={(e) => setLastName(e.target.value)} maxLength={50} required />
                    </label>
                    <label>{t("Email")} *
                        <input type="email" autoComplete="email" placeholder={t("Email")} value={email}
                            onChange={(e) => setEmail(e.target.value)} required />
                    </label>
                    <label>{t("Group")} *
                        <select
                            value={groupId}
                            onChange={(e) => setGroupId(e.target.value)}
                            required
                            disabled={groupsLoading || !groups.length}
                            aria-busy={groupsLoading}
                        >
                            <option value="">
                                {t(groupsLoading ? "Loading groups..." : groups.length ? "Select a group" : "No groups available")}
                            </option>
                            {groups.map((group) => <option key={group.id} value={group.id}>{t(group.name)}</option>)}
                        </select>
                    </label>
                    {groupLoadError && (
                        <p className="error-message" role="alert">
                            {groupLoadError}{" "}
                            {groupLoadFailed && (
                                <button type="button" className="button button-outline" disabled={groupsLoading} onClick={loadGroups}>
                                    {t("Try Again")}
                                </button>
                            )}
                        </p>
                    )}
                    <label>{t("Password")} *
                        <input type="password" autoComplete="new-password" placeholder={t("Password")} value={password}
                            onChange={(e) => setPassword(e.target.value)} minLength={8} required />
                    </label>
                    <button type="submit" disabled={loading || groupsLoading || groups.length === 0}>
                        {t(loading ? "Creating account..." : "Sign up")}
                    </button>
                </form>
                <p className="auth-link">{t("Already have an account?")} <Link to="/login">{t("Sign in here")}</Link></p>
            </div>
        </div>
    );
}

export default Register;