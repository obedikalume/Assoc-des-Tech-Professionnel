const adminElement = (id) => document.getElementById(id);
const dashboardModal = adminElement("dashboardModal");
const adminFeedback = adminElement("adminAuthFeedback");

function openAdminEntry() {
  document.body.classList.add("admin-mode");
  dashboardModal.classList.remove("hidden");
  dashboardModal.setAttribute("aria-hidden", "false");

  if (document.documentElement.dataset.atpAppReady !== "true") {
    adminElement("adminEmailField").classList.remove("hidden");
    adminElement("adminEmail").required = true;
    adminFeedback.textContent = "Initialisation du service de connexion…";
    window.setTimeout(() => {
      if (
        document.documentElement.dataset.atpAppReady !== "true" &&
        adminFeedback.textContent === "Initialisation du service de connexion…"
      ) {
        adminFeedback.textContent = "Le service de connexion ne s’est pas chargé. Vérifiez Internet puis rechargez la page.";
      }
    }, 8000);
  }
  if (!adminElement("adminAuthPanel").classList.contains("hidden")) {
    const emailField = adminElement("adminEmailField");
    adminElement(emailField.classList.contains("hidden") ? "adminPassword" : "adminEmail").focus();
  }
}

function closeAdminEntry() {
  dashboardModal.classList.add("hidden");
  dashboardModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("admin-mode");
}

function openAdminFromControl(event) {
  if (event.currentTarget.matches('a[href="#admin"]')) event.preventDefault();
  if (location.hash !== "#admin") location.hash = "#admin";
  openAdminEntry();
}

document.querySelectorAll('a[href="#admin"], #openAdminFromWelcome, #openAdminFromFooter')
  .forEach((control) => control.addEventListener("click", openAdminFromControl));

adminElement("closeAdminModal").addEventListener("click", () => {
  closeAdminEntry();
  if (location.hash === "#admin") {
    history.replaceState(null, "", `${location.pathname}${location.search}#accueil`);
  }
});

adminElement("adminAuthForm").addEventListener("submit", (event) => {
  if (document.documentElement.dataset.atpAppReady === "true") return;
  event.preventDefault();
  adminFeedback.textContent = "La connexion n’a pas pu démarrer. Vérifiez votre connexion Internet et rechargez la page.";
});

window.addEventListener("hashchange", () => {
  if (location.hash === "#admin") openAdminEntry();
  else if (!dashboardModal.classList.contains("hidden")) closeAdminEntry();
});

if (location.hash === "#admin") openAdminEntry();
