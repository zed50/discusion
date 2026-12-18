import { authenticatedFetch } from "./authenticatedFetch";
import { apiUrl } from "./apiConfig";

const BASE_URL = apiUrl("/api/users");

async function readResponse(response) {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "The request could not be completed.");
    return data;
}

function authHeaders(token, json = false) {
    return {
        ...(json ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
    };
}

export const getUsers = async ({ search = "", filter = "all", sort = "most_active", page = 1, limit = 12 } = {}) => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (filter) params.set("filter", filter);
    if (sort) params.set("sort", sort);
    if (page) params.set("page", page);
    if (limit) params.set("limit", limit);

    return readResponse(await authenticatedFetch(`${BASE_URL}?${params.toString()}`));
};

export const getUserProfile = async (userId) => {
    return readResponse(await authenticatedFetch(`${BASE_URL}/${encodeURIComponent(userId)}`));
};

export const updateUserProfile = async (token, profileData) => {
    return readResponse(await authenticatedFetch(`${BASE_URL}/profile`, {
        method: "PUT",
        headers: authHeaders(token, true),
        body: JSON.stringify(profileData),
    }, token));
};

export const saveLanguagePreference = async (token, language) => {
    return readResponse(await authenticatedFetch(`${BASE_URL}/language`, {
        method: "PUT",
        headers: authHeaders(token, true),
        body: JSON.stringify({ language }),
    }, token));
};
