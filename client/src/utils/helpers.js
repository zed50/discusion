export function formatRelativeTime(value, language = "en") {
    const nowLabel = language === "am" ? "አሁን" : "just now";
    if (!value) return nowLabel;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return language === "am" ? "በቅርቡ" : "recently";

    const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return nowLabel;
    const relativeTime = new Intl.RelativeTimeFormat(language === "am" ? "am-ET" : "en-US", { numeric: "auto" });
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return relativeTime.format(-minutes, "minute");
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return relativeTime.format(-hours, "hour");
    const days = Math.floor(hours / 24);
    if (days < 30) return relativeTime.format(-days, "day");
    const months = Math.floor(days / 30);
    if (months < 12) return relativeTime.format(-months, "month");
    const years = Math.floor(days / 365);
    return relativeTime.format(-years, "year");
}