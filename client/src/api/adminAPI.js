import { authenticatedFetch } from "./authenticatedFetch";
import { apiUrl } from "./apiConfig";

const API_URL = apiUrl("/api/admin");

async function request(path, token, options = {}) {
    const response = await authenticatedFetch(`${API_URL}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(options.headers || {})
        }
    }, token);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
}

export const getAdminStats = (token, groupId) => request(`/stats${groupId ? `?group_id=${encodeURIComponent(groupId)}` : ""}`, token);
export const getAdminUsers = (token, params = "") => request(`/users${params}`, token);
export const setUserStatus = (token, id, status) => request(`/users/${id}/status`, token, {
    method: "PATCH", body: JSON.stringify({ status })
});
export const permanentlyBlockUser = (token, id) => request(`/users/${encodeURIComponent(id)}/block`, token, {
    method: "POST"
});
export const deleteRejectedUser = (token, id) => request(`/users/${encodeURIComponent(id)}`, token, {
    method: "DELETE"
});
export const getAdmins = (token, groupId) => request(`/admins${groupId ? `?group_id=${encodeURIComponent(groupId)}` : ""}`, token);
export const createAdmin = (token, payload) => request("/admins", token, {
    method: "POST", body: JSON.stringify(payload)
});
export const updateAdmin = (token, id, payload) => request(`/admins/${id}`, token, {
    method: "PATCH", body: JSON.stringify(payload)
});
export const deleteAdmin = (token, id) => request(`/admins/${id}`, token, { method: "DELETE" });
export const getActivity = (token, groupId) => request(`/activity${groupId ? `?group_id=${encodeURIComponent(groupId)}` : ""}`, token);
export const deleteActivityLog = (token, id) => request(`/activity/${encodeURIComponent(id)}`, token, { method: "DELETE" });
export const getGroupStats = (token) => request("/groups", token);
export const assignAccountGroup = (token, id, groupId) => request(`/users/${id}/group`, token, {
    method: "PATCH", body: JSON.stringify({ group_id: groupId })
});
export const getAdminDiscussions = (token, groupId) => request(`/discussions${groupId ? `?group_id=${encodeURIComponent(groupId)}` : ""}`, token);
export const getAdminReports = (token, groupId) => request(`/reports${groupId ? `?group_id=${encodeURIComponent(groupId)}` : ""}`, token);
