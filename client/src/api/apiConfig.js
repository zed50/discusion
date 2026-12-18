// Central configuration for the deployed backend.
export const API_BASE_URL = (
    import.meta.env.VITE_API_URL || "https://discusion.onrender.com"
).replace(/\/+$/, "");

// Build a complete backend API URL.
export function apiUrl(path) {
    return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}