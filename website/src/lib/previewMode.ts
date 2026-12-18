export function isDraftPreview() {
  return new URLSearchParams(window.location.search).get("cms-preview") === "draft";
}
