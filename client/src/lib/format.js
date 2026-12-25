const date = (value) => {
    const d = value ? new Date(value) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
};

export function timeAgo(value) {
    const d = date(value);
    if (!d) return "";
    const mins = Math.floor((Date.now() - d.getTime()) / 60_000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} min ago`;
    if (mins < 24 * 60) return `${Math.floor(mins / 60)} h ago`;
    const days = Math.floor(mins / (24 * 60));
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}
