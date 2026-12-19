
import { apiUrl } from "./apiConfig";
import { authenticatedFetch } from "./authenticatedFetch";

const BASE_URL = apiUrl("/api/comments");

async function readResponse(response) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
        throw new Error(`Expected JSON from comments API. HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "The request could not be completed.");
    }

    return data;
}

export async function getQuestionComments(questionId) {
    return readResponse(
        await authenticatedFetch(
            `${BASE_URL}/question/${encodeURIComponent(questionId)}`
        )
    );
}

export async function createComment(
    { questionId, answerId, content },
    token
) {
    return readResponse(
        await authenticatedFetch(BASE_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                question_id: questionId,
                answer_id: answerId,
                content
            })
        }, token)
    );
}
