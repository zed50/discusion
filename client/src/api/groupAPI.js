
import { authenticatedFetch } from "./authenticatedFetch";
import { apiUrl } from "./apiConfig";

const BASE_URL = apiUrl("/api/groups");
const LOAD_ERROR = "Unable to load groups. Please try again.";

export async function getAvailableGroups() {
    let response;

    try {
        response = await authenticatedFetch(BASE_URL);
    } catch (error) {
        console.error("Network error while loading groups:", error);
        throw new Error(LOAD_ERROR);
    }

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
        console.error("Groups API returned a non-JSON response:", {
            status: response.status,
            contentType
        });
        throw new Error(LOAD_ERROR);
    }

    let data;

    try {
        data = await response.json();
    } catch (error) {
        console.error("Groups API returned invalid JSON:", error);
        throw new Error(LOAD_ERROR);
    }

    if (!response.ok) {
        console.error("Groups API request failed:", {
            status: response.status,
            error: typeof data?.error === "string" ? data.error : undefined
        });
        throw new Error(LOAD_ERROR);
    }

    if (
        !data ||
        !Array.isArray(data.groups) ||
        !data.groups.every((group) =>
            group &&
            Number.isInteger(Number(group.id)) &&
            Number(group.id) > 0 &&
            typeof group.name === "string" &&
            group.name.trim()
        )
    ) {
        console.error("Groups API returned an invalid group list:", data);
        throw new Error(LOAD_ERROR);
    }

    return data.groups;
}
