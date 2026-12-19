
import { apiUrl } from "./apiConfig";
import { authenticatedFetch } from "./authenticatedFetch";

const BASE_URL = apiUrl("/api/chat");

async function readResponse(response) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
        throw new Error(`Expected JSON from chat API. HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "The request could not be completed.");
    }

    return data;
}

function authHeaders(token, json = false) {
    return {
        ...(json ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
}

export const getConversations = async (token) =>
    readResponse(await authenticatedFetch(
        `${BASE_URL}/conversations`,
        { headers: authHeaders(token) },
        token
    ));

export const getChatMembers = async (token, search = "") => {
    const query = search ? `?search=${encodeURIComponent(search)}` : "";

    try {
        const res = await authenticatedFetch(
            `${BASE_URL}/members${query}`,
            { headers: authHeaders(token) },
            token
        );

        if (res.ok) return await res.json();
    } catch (error) {
        // Try the users fallback endpoint.
    }

    return readResponse(await authenticatedFetch(
        `${BASE_URL}/users${query}`,
        { headers: authHeaders(token) },
        token
    ));
};

export const getUnreadCount = async (token) =>
    readResponse(await authenticatedFetch(
        `${BASE_URL}/unread-count`,
        { headers: authHeaders(token) },
        token
    ));

export const getMessages = async (token, userId, after) => {
    const query = after ? `?after=${encodeURIComponent(after)}` : "";

    return readResponse(await authenticatedFetch(
        `${BASE_URL}/${encodeURIComponent(userId)}/messages${query}`,
        { headers: authHeaders(token) },
        token
    ));
};

export const sendMessage = async (token, userId, content) =>
    readResponse(await authenticatedFetch(
        `${BASE_URL}/${encodeURIComponent(userId)}/messages`,
        {
            method: "POST",
            headers: authHeaders(token, true),
            body: JSON.stringify({ content }),
        },
        token
    ));

export const getChatUsers = async (token) => getChatMembers(token);
