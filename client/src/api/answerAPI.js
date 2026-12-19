
import { apiUrl } from "./apiConfig";
import { authenticatedFetch } from "./authenticatedFetch";

const BASE_URL = apiUrl("/api/answers");

async function readResponse(response, defaultMessage) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
        throw new Error(`Expected JSON from answers API. HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || defaultMessage);
    }

    return data;
}

export const fetchAnswers = async (questionId) => {
    const response = await authenticatedFetch(
        `${BASE_URL}/${encodeURIComponent(questionId)}`
    );

    return readResponse(response, "Failed to load answers.");
};

export const postAnswer = async (answerData, token) => {
    const options = { method: "POST" };

    if (answerData instanceof FormData) {
        options.body = answerData;
    } else {
        options.headers = {
            "Content-Type": "application/json",
        };
        options.body = JSON.stringify(answerData);
    }

    const response = await authenticatedFetch(BASE_URL, options, token);

    return readResponse(response, "Failed to post answer.");
};
