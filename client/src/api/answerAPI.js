import { authenticatedFetch } from "./authenticatedFetch";

const BASE_URL = "/api/answers";

// This one was already there
export const fetchAnswers = async (questionId) => {
    const response = await authenticatedFetch(`${BASE_URL}/${questionId}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Failed to load answers.");
    return data;
};

// ADD THIS NEW FUNCTION BELOW:
export const postAnswer = async (answerData, token) => {
    let options = { method: "POST" };

    if (answerData instanceof FormData) {
        // let fetch set the Content-Type including boundary
        options.body = answerData;
    } else {
        options.headers = {
            "Content-Type": "application/json",
        };
        options.body = JSON.stringify(answerData);
    }

    const response = await authenticatedFetch(BASE_URL, options, token);

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Failed to post answer.");
    return data;
};