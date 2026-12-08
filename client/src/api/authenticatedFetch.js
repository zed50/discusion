export async function authenticatedFetch(url, options = {}, token) {
    const headers = { ...(options.headers || {}) };
    let activeToken = token;
    if (!activeToken && typeof localStorage !== "undefined") {
        try {
            const savedUser = JSON.parse(localStorage.getItem("user") || "null");
            activeToken = savedUser?.token || localStorage.getItem("token");
        } catch (error) {
            console.error("Could not read the saved authentication session:", error);
        }
    }
    if (activeToken) {
        const authorizationKey = Object.keys(headers).find((key) => key.toLowerCase() === "authorization");
        headers[authorizationKey || "Authorization"] = `Bearer ${activeToken}`;
    }

    const response = await fetch(url, { ...options, headers });
    if ((response.status === 401 || response.status === 403) && typeof window !== "undefined") {
        let message = "";
        try {
            const clone = response.clone();
            const data = await clone.json();
            message = typeof data?.error === "string" ? data.error : "";
        } catch (error) {
            console.error("Could not read the authentication error response:", error);
        }
        window.dispatchEvent(new CustomEvent("discussion:session-expired", {
            detail: {
                restricted: response.status === 403,
                message
            }
        }));
    }
    return response;
}
