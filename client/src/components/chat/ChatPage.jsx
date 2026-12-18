import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { io } from "socket.io-client";
import { API_BASE_URL } from "../../api/apiConfig";
import { getConversations, getChatMembers, getMessages, sendMessage } from "../../api/chatAPI";
import { getUserProfile } from "../../api/userAPI";
import { formatRelativeTime } from "../../utils/helpers";
import Icon from "../layout/Icon";
import { useLanguage } from "../../i18n/LanguageContext";

const SOCKET_SERVER_URL = API_BASE_URL;

function formatMessageTime(value, language) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString(language === "am" ? "am-ET" : "en-US", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatPage({ user }) {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const queryUserId = searchParams.get("userId");

    // Resolve token from user prop or fallback localStorage
    const authToken = user?.token || localStorage.getItem("token") || "";

    // Sidebar state
    const [sidebarTab, setSidebarTab] = useState("conversations"); // 'conversations' | 'members'
    const [conversations, setConversations] = useState(null);
    const [members, setMembers] = useState(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [loadingMembers, setLoadingMembers] = useState(true);
    const [membersError, setMembersError] = useState("");
    const [sidebarError, setSidebarError] = useState("");

    // Active conversation state
    const [selectedPartner, setSelectedPartner] = useState(null);
    const [messages, setMessages] = useState(null);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    const [chatError, setChatError] = useState("");

    // Mobile view toggle ('sidebar' | 'chat')
    const [mobileView, setMobileView] = useState(queryUserId ? "chat" : "sidebar");

    // Refs for cursor polling and socket listeners
    const socketRef = useRef(null);
    const activePartnerId = useRef(null);
    const lastMessageId = useRef(0);
    const messagesEndRef = useRef(null);

    // =========================================================================
    // 1. DATA LOADERS
    // =========================================================================

    // Fetch recent conversations
    const loadConversations = useCallback(async () => {
        if (!authToken) {
            setLoadingConversations(false);
            return;
        }
        try {
            setSidebarError("");
            const data = await getConversations(authToken);
            setConversations(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error("Failed to load conversations:", err);
            setSidebarError(err.message || "Failed to load recent conversations.");
            setConversations([]);
        } finally {
            setLoadingConversations(false);
        }
    }, [authToken, t]);

    // Fetch community members
    const loadMembers = useCallback(async (search = "") => {
        if (!authToken) {
            setLoadingMembers(false);
            return;
        }
        setLoadingMembers(true);
        setMembersError("");
        try {
            const data = await getChatMembers(authToken, search);
            setMembers(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error("Failed to load community members:", err);
            setMembersError(err.message || "Failed to load community members. Please check backend connection.");
            setMembers([]);
        } finally {
            setLoadingMembers(false);
        }
    }, [authToken, t]);

    // Refresh button handler
    const handleRefreshMembers = () => {
        loadMembers(searchQuery);
    };

    // Initial load on mount
    useEffect(() => {
        loadConversations();
        loadMembers();
    }, [loadConversations, loadMembers]);

    // Search input debouncer
    useEffect(() => {
        if (sidebarTab === "members") {
            const timer = setTimeout(() => {
                loadMembers(searchQuery);
            }, 300);
            return () => clearTimeout(timer);
        }
    }, [searchQuery, sidebarTab, loadMembers]);

    // =========================================================================
    // 2. SOCKET.IO REAL-TIME MESSAGING
    // =========================================================================
    useEffect(() => {
        if (!authToken) return;

        // Initialize Socket.IO connection
        const socket = io(SOCKET_SERVER_URL, {
            auth: { token: authToken },
            transports: ["websocket", "polling"],
            reconnectionAttempts: 10,
            reconnectionDelay: 2000,
        });
        socketRef.current = socket;

        socket.on("connect", () => {
            console.log("[Socket.IO] Connected to real-time chat server");
        });

        socket.on("connect_error", (err) => {
            console.warn("[Socket.IO] Connection error (falling back to adaptive polling):", err.message);
        });

        // Incoming message event from another member
        socket.on("new_message", (incomingMsg) => {
            console.log("[Socket.IO] Received new_message:", incomingMsg);
            const currentSelected = activePartnerId.current;

            // If the message is part of currently open conversation
            if (
                currentSelected &&
                (Number(incomingMsg.sender_id) === Number(currentSelected) ||
                 Number(incomingMsg.recipient_id) === Number(currentSelected))
            ) {
                setMessages((prev) => {
                    const existing = prev || [];
                    if (existing.some((m) => m.id === incomingMsg.id)) return existing;
                    return [...existing, incomingMsg];
                });
                lastMessageId.current = Math.max(lastMessageId.current, incomingMsg.id);
            }

            // Always refresh conversation list to update snippet and unread badges
            loadConversations();
        });

        // Conversation list update broadcast
        socket.on("conversation_updated", () => {
            loadConversations();
        });

        // Read receipt update
        socket.on("messages_read", (payload) => {
            const currentSelected = activePartnerId.current;
            if (currentSelected && Number(payload.reader_id) === Number(currentSelected)) {
                setMessages((prev) =>
                    (prev || []).map((m) =>
                        Number(m.sender_id) === Number(user?.id) ? { ...m, is_read: 1 } : m
                    )
                );
            }
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [authToken, loadConversations, user?.id]);

    // =========================================================================
    // 3. MEMBER SELECTION & CONVERSATION SYNC
    // =========================================================================

    // Handle deep link via ?userId=123
    useEffect(() => {
        if (!queryUserId || !user) return;
        const targetId = Number(queryUserId);
        if (targetId === Number(user.id)) return;

        // Search in existing conversations
        if (conversations && conversations.length > 0) {
            const match = conversations.find((c) => Number(c.partner_id) === targetId);
            if (match) {
                setSelectedPartner({
                    id: match.partner_id,
                    username: match.username,
                    full_name: match.full_name || match.username,
                    avatar_url: match.avatar_url,
                });
                setMobileView("chat");
                return;
            }
        }

        // Search in members list
        if (members && members.length > 0) {
            const matchMember = members.find((m) => Number(m.id) === targetId);
            if (matchMember) {
                setSelectedPartner({
                    id: matchMember.id,
                    username: matchMember.username,
                    full_name: matchMember.full_name || matchMember.username,
                    avatar_url: matchMember.avatar_url,
                });
                setMobileView("chat");
                return;
            }
        }

        // Otherwise fetch user profile directly from API
        getUserProfile(targetId)
            .then((res) => {
                if (res?.user) {
                    setSelectedPartner({
                        id: res.user.id,
                        username: res.user.username,
                        full_name: res.user.full_name || res.user.username,
                        avatar_url: res.user.avatar_url,
                    });
                    setMobileView("chat");
                }
            })
            .catch(() => {
                if (!selectedPartner || selectedPartner.id !== targetId) {
                    setSelectedPartner({ id: targetId, username: `Member #${targetId}` });
                    setMobileView("chat");
                }
            });
    }, [queryUserId, conversations, members, user]);

    // Select partner click handler
    const handleSelectPartner = (partner) => {
        setSelectedPartner({
            id: partner.id,
            username: partner.username,
            full_name: partner.full_name || partner.username,
            avatar_url: partner.avatar_url,
        });
        setSearchParams({ userId: partner.id });
        setMobileView("chat");
    };

    // Load message history when partner is selected
    useEffect(() => {
        if (!selectedPartner || !authToken) return;

        let active = true;
        const partnerId = selectedPartner.id;
        activePartnerId.current = partnerId;
        lastMessageId.current = 0;
        setMessages(null);
        setLoadingMessages(true);
        setChatError("");

        const fetchFullHistory = async () => {
            try {
                const history = await getMessages(authToken, partnerId, 0);
                if (!active || activePartnerId.current !== partnerId) return;

                const msgList = Array.isArray(history) ? history : [];
                setMessages(msgList);
                if (msgList.length > 0) {
                    lastMessageId.current = msgList[msgList.length - 1].id;
                }
            } catch (err) {
                console.error("Failed to load message history:", err);
                if (active && activePartnerId.current === partnerId) {
                    setChatError(err.message || "Failed to load conversation history.");
                    setMessages([]);
                }
            } finally {
                if (active) setLoadingMessages(false);
            }
        };

        fetchFullHistory();

        // Polling safety net every 4 seconds in case websocket drops
        const pollTimer = setInterval(async () => {
            if (!active || activePartnerId.current !== partnerId) return;
            try {
                const newMsgs = await getMessages(authToken, partnerId, lastMessageId.current);
                if (!active || activePartnerId.current !== partnerId) return;

                if (Array.isArray(newMsgs) && newMsgs.length > 0) {
                    lastMessageId.current = newMsgs[newMsgs.length - 1].id;
                    setMessages((prev) => {
                        const existing = prev || [];
                        const existingIds = new Set(existing.map((m) => m.id));
                        const unique = newMsgs.filter((m) => !existingIds.has(m.id));
                        return unique.length ? [...existing, ...unique] : existing;
                    });
                }
            } catch (e) {
                // Ignore transient polling errors
            }
        }, 4000);

        return () => {
            active = false;
            clearInterval(pollTimer);
        };
    }, [selectedPartner, authToken]);

    // Auto-scroll to bottom whenever messages update
    useEffect(() => {
        if (messages && messages.length > 0) {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }
    }, [messages]);

    // =========================================================================
    // 4. SEND MESSAGE HANDLER
    // =========================================================================
    const handleSendMessage = async (e) => {
        e.preventDefault();
        const content = draft.trim();
        if (!content || !selectedPartner || sending || !authToken) return;

        const recipientId = selectedPartner.id;
        setSending(true);
        setChatError("");

        try {
            const sent = await sendMessage(authToken, recipientId, content);

            // Append sent message to local view
            if (activePartnerId.current === recipientId) {
                setMessages((prev) => [...(prev || []), sent]);
                lastMessageId.current = Math.max(lastMessageId.current, sent.id);
            }
            setDraft("");

            // Update conversation sidebar
            loadConversations();
        } catch (err) {
            console.error("Failed to send message:", err);
            setChatError(err.message || "Failed to send message. Check server connection.");
        } finally {
            setSending(false);
        }
    };

    // Filter conversations by search input
    const filteredConversations = (conversations || []).filter((c) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
            c.username?.toLowerCase().includes(q) ||
            c.full_name?.toLowerCase().includes(q) ||
            c.last_message_content?.toLowerCase().includes(q)
        );
    });

    // If user has no valid session or auth token
    if (!authToken) {
        return (
            <div className="chat-container">
                <div className="page-error-banner" style={{ marginTop: "30px" }}>
                    <h2>{t("Please Log In")}</h2>
                    <p>{t("You must be signed in to access Community Chat and message members.")}</p>
                    <button
                        type="button"
                        className="button button-primary"
                        onClick={() => navigate("/login", { state: { from: "/chat" } })}
                    >
                        {t("Go to Log In")}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="chat-container">
            <div className={`chat-card-layout ${mobileView === "chat" ? "show-chat-mobile" : "show-sidebar-mobile"}`}>
                {/* ========================================================= */}
                {/* SECTION A: SIDEBAR (Recent Chats & All Members)           */}
                {/* ========================================================= */}
                <aside className="chat-sidebar-panel" aria-label={t("Messages navigation")}>
                    {/* Navigation Tabs */}
                    <div className="chat-sidebar-tabs">
                        <button
                            type="button"
                            className={`chat-tab-btn ${sidebarTab === "conversations" ? "active" : ""}`}
                            onClick={() => {
                                setSidebarTab("conversations");
                                setSearchQuery("");
                                loadConversations();
                            }}
                        >
                            <Icon name="chat" />
                            <span>{t("Recent Chats")}</span>
                        </button>
                        <button
                            type="button"
                            className={`chat-tab-btn ${sidebarTab === "members" ? "active" : ""}`}
                            onClick={() => {
                                setSidebarTab("members");
                                setSearchQuery("");
                                loadMembers("");
                            }}
                        >
                            <Icon name="users" />
                            <span>{t("All Members")}</span>
                        </button>
                    </div>

                    {/* Search Field */}
                    <div className="chat-search-input-box">
                        <input
                            type="search"
                            placeholder={t(sidebarTab === "conversations" ? "Search conversations..." : "Search members...")}
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            aria-label={t("Filter chats or members")}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                className="clear-search-btn"
                                onClick={() => setSearchQuery("")}
                                aria-label={t("Clear search")}
                            >
                                <Icon name="close" />
                            </button>
                        )}
                    </div>

                    {/* Recent Chats Tab Content */}
                    {sidebarTab === "conversations" && (
                        <div className="chat-items-scroll">
                            <div className="chat-tab-action-bar">
                                <span className="chat-tab-summary">
                                    {loadingConversations ? t("Updating...") : t(filteredConversations.length === 1 ? "{count} conversation" : "{count} conversations", { count: filteredConversations.length })}
                                </span>
                                <button
                                    type="button"
                                    className="chat-tab-action-btn"
                                    onClick={loadConversations}
                                    disabled={loadingConversations}
                                    title={t("Refresh recent chats")}
                                    aria-label={t("Refresh recent chats")}
                                >
                                    <Icon name="refresh" className={loadingConversations ? "spinning" : ""} />
                                    <span>{t(loadingConversations ? "Refreshing..." : "Refresh")}</span>
                                </button>
                            </div>

                            {sidebarError && (
                                <div className="chat-sidebar-alert" role="alert">
                                    <p>{t(sidebarError)}</p>
                                    <button type="button" onClick={loadConversations}>{t("Retry")}</button>
                                </div>
                            )}

                            {loadingConversations ? (
                                <p className="chat-status-text">{t("Loading conversations...")}</p>
                            ) : filteredConversations.length > 0 ? (
                                filteredConversations.map((conv) => {
                                    const isSelected = selectedPartner?.id === conv.partner_id;
                                    const hasUnread = Number(conv.unread_count) > 0;
                                    const isOwnLast = Number(conv.last_message_sender_id) === Number(user?.id);

                                    return (
                                        <button
                                            type="button"
                                            key={conv.partner_id}
                                            className={`chat-conversation-item ${isSelected ? "selected" : ""} ${hasUnread ? "unread" : ""}`}
                                            onClick={() =>
                                                handleSelectPartner({
                                                    id: conv.partner_id,
                                                    username: conv.username,
                                                    full_name: conv.full_name || conv.username,
                                                    avatar_url: conv.avatar_url,
                                                })
                                            }
                                        >
                                            <div className="chat-item-avatar">
                                                {conv.avatar_url ? (
                                                    <img src={conv.avatar_url} alt={conv.username} />
                                                ) : (
                                                    <span>{conv.username?.charAt(0)?.toUpperCase() || "U"}</span>
                                                )}
                                            </div>
                                            <div className="chat-item-details">
                                                <div className="chat-item-header">
                                                    <strong className="chat-item-name">
                                                        {conv.full_name || conv.username}
                                                    </strong>
                                                    <span className="chat-item-time">
                                                        {formatRelativeTime(conv.last_message_time, language)}
                                                    </span>
                                                </div>
                                                <div className="chat-item-preview-row">
                                                    <p className="chat-item-snippet">
                                                        {isOwnLast && <span className="own-prefix">{t("You")}: </span>}
                                                        {conv.last_message_content}
                                                    </p>
                                                    {hasUnread && (
                                                        <span className="chat-unread-badge" aria-label={t("{count} unread", { count: conv.unread_count })}>
                                                            {conv.unread_count}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })
                            ) : (
                                <div className="chat-empty-sidebar">
                                    <Icon name="chat" />
                                    <p>{t("No recent conversations yet.")}</p>
                                    <button
                                        type="button"
                                        className="button button-outline"
                                        onClick={() => {
                                            setSidebarTab("members");
                                            loadMembers("");
                                        }}
                                    >
                                        {t("Browse Members")}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* All Members Tab Content */}
                    {sidebarTab === "members" && (
                        <div className="chat-items-scroll">
                            <div className="chat-tab-action-bar">
                                <span className="chat-tab-summary">
                                    {loadingMembers ? t("Updating...") : t((members || []).length === 1 ? "{count} registered member" : "{count} registered members", { count: (members || []).length })}
                                </span>
                                <button
                                    type="button"
                                    className="chat-tab-action-btn"
                                    onClick={handleRefreshMembers}
                                    disabled={loadingMembers}
                                    title={t("Refresh members list")}
                                    aria-label={t("Refresh members")}
                                >
                                    <Icon name="refresh" className={loadingMembers ? "spinning" : ""} />
                                    <span>{t(loadingMembers ? "Refreshing..." : "Refresh Members")}</span>
                                </button>
                            </div>

                            {membersError && (
                                <div className="chat-sidebar-alert" role="alert">
                                    <p>{t(membersError)}</p>
                                    <button type="button" onClick={() => loadMembers(searchQuery)}>{t("Retry")}</button>
                                </div>
                            )}

                            {loadingMembers ? (
                                <p className="chat-status-text">{t("Loading community members...")}</p>
                            ) : members && members.length > 0 ? (
                                members.map((member) => (
                                    <button
                                        type="button"
                                        key={member.id}
                                        className={`chat-conversation-item ${selectedPartner?.id === member.id ? "selected" : ""}`}
                                        onClick={() => handleSelectPartner(member)}
                                    >
                                        <div className="chat-item-avatar">
                                            {member.avatar_url ? (
                                                <img src={member.avatar_url} alt={member.username} />
                                            ) : (
                                                <span>{member.username?.charAt(0)?.toUpperCase() || "U"}</span>
                                            )}
                                        </div>
                                        <div className="chat-item-details">
                                            <strong className="chat-item-name">
                                                {member.full_name || member.username}
                                            </strong>
                                            <span className="chat-item-handle">@{member.username}</span>
                                            <p className="chat-item-snippet">
                                                {member.bio ? member.bio : t("Click to start conversation")}
                                            </p>
                                            {Number(member.unread_count) > 0 && (
                                                <span className="chat-unread-badge" aria-label={t("{count} unread", { count: member.unread_count })}>
                                                    {member.unread_count}
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                ))
                            ) : (
                                <div className="chat-empty-sidebar">
                                    <Icon name="users" />
                                    <p>{t("No community members found.")}</p>
                                    <button
                                        type="button"
                                        className="button button-outline"
                                        onClick={() => loadMembers("")}
                                    >
                                        {t("Refresh List")}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </aside>

                {/* ========================================================= */}
                {/* SECTION B: CHAT WINDOW                                    */}
                {/* ========================================================= */}
                <main className="chat-main-window" aria-label={t("Conversation window")}>
                    {selectedPartner ? (
                        <>
                            {/* Window Header */}
                            <header className="chat-window-topbar">
                                <button
                                    type="button"
                                    className="chat-back-to-sidebar-btn"
                                    aria-label={t("Back to conversations list")}
                                    onClick={() => setMobileView("sidebar")}
                                >
                                    <Icon name="arrowLeft" />
                                </button>

                                <div className="chat-header-user">
                                    <div className="chat-header-avatar">
                                        {selectedPartner.avatar_url ? (
                                            <img src={selectedPartner.avatar_url} alt={selectedPartner.username} />
                                        ) : (
                                            <span>{selectedPartner.username?.charAt(0)?.toUpperCase() || "U"}</span>
                                        )}
                                    </div>
                                    <div className="chat-header-text">
                                        <h2>{selectedPartner.full_name || selectedPartner.username}</h2>
                                        <span className="chat-header-sub">{t("Private discussion")}</span>
                                    </div>
                                </div>

                                <Link
                                    to={`/users/${selectedPartner.id}`}
                                    className="button button-outline chat-view-profile-btn"
                                >
                                    {t("View Profile")}
                                </Link>
                            </header>

                            {chatError && <p className="chat-error-bar" role="alert">{chatError}</p>}

                            {/* Message Feed Area */}
                            <div className="chat-messages-area" aria-live="polite">
                                {loadingMessages && messages === null ? (
                                    <div className="chat-loading-center">
                                        <p>{t("Loading messages...")}</p>
                                    </div>
                                ) : messages && messages.length > 0 ? (
                                    messages.map((msg) => {
                                        const isOwn = Number(msg.sender_id) === Number(user?.id);
                                        const isRead = Number(msg.is_read) === 1;

                                        return (
                                            <div
                                                key={msg.id}
                                                className={`chat-bubble-row ${isOwn ? "row-own" : "row-other"}`}
                                            >
                                                <div className={`chat-bubble ${isOwn ? "bubble-own" : "bubble-other"}`}>
                                                    <p className="bubble-text">{msg.content}</p>
                                                    <div className="bubble-meta">
                                                        <time dateTime={msg.created_at}>
                                                            {formatMessageTime(msg.created_at, language)}
                                                        </time>
                                                        {isOwn && (
                                                            <span className="read-receipt" title={t(isRead ? "Read" : "Delivered")}>
                                                                <Icon name={isRead ? "checkDouble" : "check"} />
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="chat-empty-convo" aria-label={t("New conversation")} />
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            {/* Message Composer */}
                            <form className="chat-composer-form" onSubmit={handleSendMessage}>
                                <label htmlFor="chat-composer-textarea" className="sr-only">
                                    {t("Type your message")}
                                </label>
                                <textarea
                                    id="chat-composer-textarea"
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    placeholder={t("Message {name}...", { name: selectedPartner.full_name || selectedPartner.username })}
                                    rows={1}
                                    maxLength={4000}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSendMessage(e);
                                        }
                                    }}
                                />
                                <button
                                    type="submit"
                                    className="button button-primary chat-send-btn"
                                    disabled={!draft.trim() || sending}
                                    aria-label={t(sending ? "Sending..." : "Send Message")}
                                >
                                    <Icon name="send" />
                                </button>
                            </form>
                        </>
                    ) : (
                        /* When no conversation is open: Member Browser with Refresh button */
                        <div className="chat-members-browser-panel">
                            <div className="chat-browser-header">
                                <div>
                                    <h2>{t("Start a Conversation")}</h2>
                                    <p>{t("Select any community member below to open a private discussion.")}</p>
                                </div>
                                <button
                                    type="button"
                                    className="button button-outline"
                                    onClick={handleRefreshMembers}
                                    disabled={loadingMembers}
                                >
                                    {t(loadingMembers ? "Refreshing..." : "Refresh Members")}
                                </button>
                            </div>

                            {membersError && (
                                <div className="chat-browser-error">
                                    <p>{t(membersError)}</p>
                                    <button type="button" className="button button-outline" onClick={handleRefreshMembers}>
                                        {t("Try Again")}
                                    </button>
                                </div>
                            )}

                            {loadingMembers ? (
                                <div className="chat-browser-loading">
                                    <p>{t("Loading community members...")}</p>
                                </div>
                            ) : members && members.length > 0 ? (
                                <div className="chat-browser-grid">
                                    {members.map((m) => (
                                        <div key={m.id} className="chat-browser-card">
                                            <div className="chat-browser-avatar">
                                                {m.avatar_url ? (
                                                    <img src={m.avatar_url} alt={m.username} />
                                                ) : (
                                                    <span>{m.username?.charAt(0)?.toUpperCase() || "U"}</span>
                                                )}
                                            </div>
                                            <div className="chat-browser-info">
                                                <strong>{m.full_name || m.username}</strong>
                                                <span className="chat-browser-handle">@{m.username}</span>
                                                <p className="chat-browser-bio">
                                                    {m.bio ? m.bio : t("Community member exploring knowledge.")}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                className="button button-primary chat-start-btn"
                                                onClick={() => handleSelectPartner(m)}
                                            >
                                                <Icon name="chat" />
                                                <span>{t("Message")}</span>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="chat-browser-empty">
                                    <Icon name="users" />
                                    <h3>{t("No other members found")}</h3>
                                    <p>
                                        {t("Invite colleagues or register an additional test account to start chatting!")}
                                    </p>
                                    <button
                                        type="button"
                                        className="button button-outline"
                                        onClick={handleRefreshMembers}
                                    >
                                        {t("Refresh Members")}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
}

