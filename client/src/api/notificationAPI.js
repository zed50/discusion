
import { authenticatedFetch } from "./authenticatedFetch";
import { apiUrl } from "./apiConfig";

const BASE_URL = apiUrl("/api/notifications");

async function readResponse(response) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
        throw new Error(`Expected JSON from notifications API. HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "The request could not be completed.");
    }

    return data;
}

export async function getNotifications({ allGroups = false } = {}) {
    const params = allGroups ? "?all=true" : "";

    return readResponse(
        await authenticatedFetch(`${BASE_URL}${params}`)
    );
}

export async function markNotificationRead(id, token) {
    return readResponse(
        await authenticatedFetch(
            `${BASE_URL}/${encodeURIComponent(id)}/read`,
            { method: "PATCH" },
            token
        )
    );
}
