
import { authenticatedFetch } from "./authenticatedFetch";
import { apiUrl } from "./apiConfig";

const BASE_URL = apiUrl("/api/ai");

async function readResponse(response) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
        throw new Error(
            `Expected JSON from AI API. HTTP ${response.status}`
        );
    }

    const data = await response.json();

    if (!response.ok) {
        const errorMsg =
            data.error ||
            (data.instructions
                ? `${data.error} ${data.instructions}`
                : "The AI assistant request failed.");

        const error = new Error(errorMsg);
        error.instructions = data.instructions;
        error.status = response.status;
        throw error;
    }

    return data;
}

function authHeaders(token) {
    return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
    };
}

export const getAIAssistance = async ({ title, description, token }) => {
    return readResponse(
        await authenticatedFetch(`${BASE_URL}/assist`, {
            method: "POST",
            headers: authHeaders(token),
            body: JSON.stringify({ title, description }),
        }, token)
    );
};

export const improveQuestion = async ({ title, description, token }) => {
    return readResponse(
        await authenticatedFetch(`${BASE_URL}/improve-question`, {
            method: "POST",
            headers: authHeaders(token),
            body: JSON.stringify({ title, description }),
        }, token)
    );
};
