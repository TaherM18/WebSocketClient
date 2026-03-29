export function escapeHtml(str) {
    str.replace(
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