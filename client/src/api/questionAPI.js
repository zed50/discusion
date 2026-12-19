
import { apiUrl } from "./apiConfig";
import { authenticatedFetch } from "./authenticatedFetch";

const BASE_URL = apiUrl("/api/questions");
const TOPICS_URL = apiUrl("/api/topics");
const AI_URL = apiUrl("/api/ai/improve-question");

async function readResponse(response) {
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
        const message = `Expected JSON but received ${contentType || "an unknown response"}. HTTP ${response.status}`;
        throw new Error(message);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "The request could not be completed.");
    }

    return data;
}

export const getTopics = async (groupId) => {
    const params = new URLSearchParams();

    if (groupId) params.set("group_id", groupId);

    const query = params.toString();

    return readResponse(
        await authenticatedFetch(
            `${TOPICS_URL}${query ? `?${query}` : ""}`
        )
    );
};

export const getQuestions = async (
    topic,
    sort = "newest",
    group,
    search = "",
    page = 1,
    limit = 30
) => {
    const params = new URLSearchParams({ sort });

    if (topic) params.set("topic", topic);
    if (group) params.set("category", group);
    if (search) params.set("search", search);
    if (page > 1) params.set("page", String(page));

    params.set("limit", String(limit));

    return readResponse(
        await authenticatedFetch(
            `${BASE_URL}?${params.toString()}`
        )
    );
};

export const getQuestionById = async (id) =>
    readResponse(
        await authenticatedFetch(`${BASE_URL}/${id}`)
    );

export const createQuestion = async (data, token) =>
    readResponse(
        await authenticatedFetch(BASE_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        }, token)
    );

export const improveQuestion = async ({
    title,
    description,
    token
}) =>
    readResponse(
        await authenticatedFetch(AI_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ title, description })
        }, token)
    );

export const fetchQuestions = () => getQuestions();

export const postQuestion = createQuestion;
