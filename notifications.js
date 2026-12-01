let toastRegion;

export function showToast(message, isError = false) {
  const content = String(message || "").trim();
  if (!content) return;

  if (!toastRegion?.isConnected) {
    toastRegion = document.createElement("div");
    toastRegion.className = "app-toast-region";
    toastRegion.setAttribute("role", "region");
    toastRegion.setAttribute("aria-label", "Notifications");
    document.body.append(toastRegion);
  }

  const toast = document.createElement("div");
  toast.className = `app-toast ${isError ? "app-toast--error" : "app-toast--success"}`;
  toast.setAttribute("role", isError ? "alert" : "status");
  toast.setAttribute("aria-live", isError ? "assertive" : "polite");

  const icon = document.createElement("i");
  icon.className = `app-toast-icon fa-solid ${isError ? "fa-circle-exclamation" : "fa-circle-check"}`;
  icon.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.className = "app-toast-message";
  text.textContent = content;

  const close = document.createElement("button");
  close.className = "app-toast-close";
  close.type = "button";
  close.setAttribute("aria-label", "Fermer la notification");
  const closeIcon = document.createElement("i");
  closeIcon.className = "fa-solid fa-xmark";
  closeIcon.setAttribute("aria-hidden", "true");
  close.append(closeIcon);

  let timeoutId;
  const dismiss = () => {
    window.clearTimeout(timeoutId);
    toast.remove();
  };
  close.addEventListener("click", dismiss);
  toast.replaceChildren(icon, text, close);
  toastRegion.replaceChildren(toast);
  timeoutId = window.setTimeout(dismiss, 3000);
}
