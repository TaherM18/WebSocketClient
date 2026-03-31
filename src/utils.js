export function escapeHtml(str) {
    return str.replace(
        /[&<>"']/g,
        (tag) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#x27;",
        })[tag] || tag,
    );
}