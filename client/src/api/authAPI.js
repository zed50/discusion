import { authenticatedFetch } from "./authenticatedFetch";
import { apiUrl } from "./apiConfig";

const API_URL = apiUrl("/api/auth");

// Register
export async function register(user) {
    const response = await fetch(`${API_URL}/register`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(user)
    });

    return response.json();
}

// Login
export async function loginUser(userData) {
    const response = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(userData)
    });

    return response.json();
}

// Logout
export async function logoutUser(token) {
    const response = await fetch(`${API_URL}/logout`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`
        },
        keepalive: true
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "Could not end the session.");
    }

    return data;
}

// Verify authenticated session
export async function getAuthenticatedSession(token) {
    const response = await authenticatedFetch(
        `${API_URL}/session`,
        {},
        token
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "Could not verify the signed-in session.");
    }

    return data;
}