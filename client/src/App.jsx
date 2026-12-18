import React, { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import { API_BASE_URL } from "./api/apiConfig";
import "./App.css";
import { getAuthenticatedSession, logoutUser } from "./api/authAPI";
import Layout from "./components/layout/Layout";
import FeedPage from "./components/question/FeedPage";
import AskQuestion from "./components/question/AskQuestion";
import QuestionDetailPage from "./components/question/QuestionDetailPage";
import TopicIndex from "./components/topic/TopicIndex";
import ComingSoon from "./components/ComingSoon";
import Login from "./components/auth/Login";
import Register from "./components/auth/Register";
import ChatPage from "./components/chat/ChatPage";
import UsersDirectory from "./components/user/UsersDirectory";
import UserProfilePage from "./components/user/UserProfilePage";
import AskWithAI from "./components/ai/AskWithAI";
import AdminDashboard from "./components/admin/AdminDashboard";
import NotificationsPage from "./components/NotificationsPage";
import { LanguageProvider } from "./i18n/LanguageContext";

function readUser() {
    try {
        const savedUser = localStorage.getItem("user");
        if (!savedUser || savedUser === "undefined") return null;
        const parsed = JSON.parse(savedUser);
        const token = parsed?.token || localStorage.getItem("token");
        if (!parsed || !token) return null;
        if (parsed.approvalStatus && parsed.approvalStatus !== "APPROVED") return null;
        return { ...parsed, token };
    } catch (error) {
        console.error("Could not read the saved user session:", error);
        return null;
    }
}

function AppRoutes() {
    const [user, setUser] = useState(readUser);
    const navigate = useNavigate();
    const location = useLocation();

    const handleLoginSuccess = (userData) => {
        setUser(userData);
        localStorage.setItem("user", JSON.stringify(userData));
        navigate(location.state?.from || "/");
    };

    const handleLogout = useCallback((invalidateBackend = true) => {
        if (invalidateBackend && user?.token) {
            logoutUser(user.token).catch((error) => {
                console.error("Could not invalidate the signed-out session:", error);
            });
        }
        localStorage.removeItem("user");
        localStorage.removeItem("token");
        setUser(null);
        navigate("/");
    }, [navigate, user?.token]);

    const handleSessionExpired = useCallback((event) => {
        if (!user?.token) return;
        localStorage.removeItem("user");
        localStorage.removeItem("token");
        setUser(null);
        const detail = event?.detail || {};
        navigate("/login", {
            replace: true,
            state: detail.restricted
                ? { accountStatus: "RESTRICTED", accountMessage: detail.message }
                : { sessionExpired: true }
        });
    }, [navigate, user?.token]);

    useEffect(() => {
        if (!user?.token) return;
        getAuthenticatedSession(user.token).then((session) => {
            if (session.approvalStatus !== "APPROVED") {
                window.dispatchEvent(new CustomEvent("discussion:session-expired", {
                    detail: {
                        restricted: true,
                        message: "Your account is no longer approved for platform access."
                    }
                }));
            }
        }).catch(() => {});
    }, [user?.token]);

    useEffect(() => {
        window.addEventListener("discussion:session-expired", handleSessionExpired);
        return () => window.removeEventListener("discussion:session-expired", handleSessionExpired);
    }, [handleSessionExpired]);

    useEffect(() => {
        if (!user?.token) return undefined;
        const socket = io(API_BASE_URL, {
            auth: { token: user.token },
            transports: ["websocket", "polling"],
            forceNew: true
        });
        socket.on("account:blocked", () => handleLogout(false));
        socket.on("connect_error", (error) => {
            if (/expired|revoked|invalid/i.test(error.message)) {
                window.dispatchEvent(new Event("discussion:session-expired"));
            }
        });
        return () => socket.disconnect();
    }, [user?.token, handleLogout]);

    const requireApproved = (element) => {
        if (!user) {
            return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
        }
        if (user.approvalStatus && user.approvalStatus !== "APPROVED") {
            return <Navigate to="/login" replace state={{
                accountStatus: user.approvalStatus,
                accountMessage: user.approvalStatus === "REJECTED"
                    ? "Your registration request has been rejected. Please contact the administrator."
                    : "Your account is awaiting administrator approval."
            }} />;
        }
        return element;
    };

    return (
        <LanguageProvider user={user}>
        <Routes>
            <Route path="/login" element={user
                ? <Navigate to="/" replace />
                : <Login onLoginSuccess={handleLoginSuccess} />} />
            <Route path="/register" element={user
                ? <Navigate to="/" replace />
                : <Register />} />
            <Route path="/admin/*" element={requireApproved(
                <AdminDashboard user={user} onLogout={handleLogout} />
            )} />
            <Route element={requireApproved(<Layout user={user} onLogout={handleLogout} />)}>
                <Route path="/" element={<FeedPage user={user} />} />
                <Route path="/dashboard" element={<FeedPage user={user} />} />
                <Route path="/topic/:slug" element={<FeedPage user={user} />} />
                <Route path="/topics" element={<TopicIndex />} />
                <Route path="/question/:id" element={<QuestionDetailPage user={user} />} />
                <Route path="/ask" element={<AskQuestion user={user} />} />
                <Route path="/trending" element={<ComingSoon title="Trending" />} />
                <Route path="/saved" element={<ComingSoon title="Saved questions" />} />
                <Route path="/users" element={<UsersDirectory user={user} />} />
                <Route path="/users/:id" element={<UserProfilePage user={user} />} />
                <Route path="/chat" element={<ChatPage user={user} />} />
                <Route path="/notifications" element={<NotificationsPage user={user} />} />
                <Route path="/ai-assistant" element={<AskWithAI user={user} />} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
        </Routes>
        </LanguageProvider>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <AppRoutes />
        </BrowserRouter>
    );
}

