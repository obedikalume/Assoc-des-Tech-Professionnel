import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, where,
  serverTimestamp
} from "./supabase-client.js";
import { showToast } from "./notifications.js";

const modules = {
  clients: {
    title: "Clients",
    description: "Coordonnées et historique des clients particuliers ou professionnels.",
    collection: "clients",
    fields: [
      { key: "name", label: "Nom ou raison sociale", required: true },
      { key: "phone", label: "Téléphone", required: true },
      { key: "email", label: "E-mail", type: "email" },
      { key: "address", label: "Adresse", type: "textarea" }
    ],
    columns: ["name", "phone", "email", "address"]
  },
  categories: {
    title: "Catégories de produits",
    description: "Familles de marchandises utilisées dans la boutique.",
    collection: "categories",
    fields: [{ key: "name", label: "Nom de la catégorie", required: true }],
    columns: ["name", "createdAt"]
  },
  products: {
    title: "Produits",
    description: "Catalogue, prix de vente, unité et seuil minimum de stock.",
    collection: "products",
    fields: [
      { key: "name", label: "Nom du produit", required: true },
      { key: "categoryId", label: "Catégorie", type: "reference", source: "categories", required: true },
      { key: "price", label: "Prix de vente", type: "number", min: 0, required: true },
      { key: "currency", label: "Devise", type: "select", options: [["USD", "USD"], ["CDF", "CDF"]] },
      { key: "unit", label: "Unité", required: true },
      { key: "minimumStock", label: "Seuil d’alerte", type: "number", min: 0, defaultValue: "0" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "active", label: "État", type: "select", options: [["true", "Actif"], ["false", "Inactif"]] }
    ],
    columns: ["name", "categoryName", "price", "currency", "unit", "minimumStock", "active"]
  },
  employees: {
    title: "Personnel",
    description: "Fiches du personnel. Les comptes de connexion restent gérés dans Supabase Auth.",
    collection: "employees",
    fields: [
      { key: "name", label: "Nom complet", required: true },
      { key: "phone", label: "Téléphone" },
      { key: "email", label: "E-mail", type: "email" },
      { key: "position", label: "Fonction", required: true },
      { key: "active", label: "État", type: "select", options: [["true", "Actif"], ["false", "Inactif"]] }
    ],
    columns: ["name", "position", "phone", "email", "active"]
  },
  suppliers: {
    title: "Fournisseurs",
    description: "Coordonnées des fournisseurs de matériaux et services.",
    collection: "suppliers",
    fields: [
      { key: "name", label: "Nom ou raison sociale", required: true },
      { key: "phone", label: "Téléphone" },
      { key: "email", label: "E-mail", type: "email" },
      { key: "address", label: "Adresse", type: "textarea" },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    columns: ["name", "phone", "email", "address"]
  },
  quotes: {
    title: "Demandes et devis",
    description: "Saisissez les prestations et quantités ; le total est calculé avant validation.",
    collection: "quotes",
    fields: [
      { key: "clientId", label: "Client", type: "reference", source: "clients", required: true },
      { key: "location", label: "Lieu des travaux", required: true },
      { key: "validUntil", label: "Valide jusqu’au", type: "date" },
      { key: "lines", label: "Prestations", type: "quoteLines", required: true },
      { key: "currency", label: "Devise", type: "select", options: [["USD", "USD"], ["CDF", "CDF"]] },
      { key: "fees", label: "Frais", type: "number", min: 0, defaultValue: "0" },
      { key: "discount", label: "Remise", type: "number", min: 0, defaultValue: "0" },
      { key: "status", label: "Statut", type: "select", options: [["draft", "Brouillon"], ["pending", "En attente"]] },
      { key: "terms", label: "Conditions", type: "textarea" }
    ],
    columns: ["reference", "clientName", "total", "currency", "status", "validUntil"]
  },
  projects: {
    title: "Chantiers",
    description: "Suivi des chantiers, responsables, échéances et avancement.",
    collection: "projects",
    fields: [
      { key: "clientId", label: "Client", type: "reference", source: "clients", required: true },
      { key: "quoteId", label: "Devis accepté", type: "reference", source: "quotes" },
      { key: "location", label: "Lieu", required: true },
      { key: "leadId", label: "Chef de chantier", type: "reference", source: "employees" },
      { key: "startDate", label: "Date de début", type: "date" },
      { key: "dueDate", label: "Échéance prévue", type: "date" },
      { key: "status", label: "Statut", type: "select", options: [["pending", "En attente"], ["planned", "Planifié"], ["in_progress", "En cours"], ["suspended", "Suspendu"], ["completed", "Terminé"], ["cancelled", "Annulé"]] },
      { key: "progress", label: "Avancement (%)", type: "number", min: 0, max: 100, defaultValue: "0" },
      { key: "notes", label: "Observations", type: "textarea" }
    ],
    columns: ["reference", "clientName", "location", "status", "progress", "dueDate"]
  },
  tasks: {
    title: "Tâches de chantier",
    description: "Tâches, responsables et dates liées aux chantiers.",
    collection: "tasks",
    fields: [
      { key: "projectId", label: "Chantier", type: "reference", source: "projects", required: true },
      { key: "title", label: "Tâche", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "assigneeId", label: "Responsable", type: "reference", source: "employees" },
      { key: "dueDate", label: "Échéance", type: "date" },
      { key: "status", label: "Statut", type: "select", options: [["pending", "À faire"], ["in_progress", "En cours"], ["completed", "Terminée"], ["blocked", "Bloquée"]] },
      { key: "notes", label: "Observations", type: "textarea" }
    ],
    columns: ["title", "projectName", "assigneeName", "status", "dueDate"]
  },
  purchases: {
    title: "Achats et réceptions",
    description: "Enregistrez les achats de stock. Seule la réception confirmée augmente le stock.",
    collection: "purchases",
    fields: [
      { key: "supplierName", label: "Fournisseur", required: true },
      { key: "reference", label: "Référence de commande" },
      { key: "currency", label: "Devise", type: "select", options: [["USD", "USD"], ["CDF", "CDF"]] },
      { key: "lines", label: "Articles commandés", type: "productLines", required: true },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    columns: ["reference", "supplierName", "total", "currency", "status", "createdAt"]
  },
  sales: {
    title: "Ventes",
    description: "Choisissez le tarif de détail ou de gros. Le stock, la facture et le paiement sont mis à jour ensemble.",
    collection: "sales",
    fields: [
      { key: "customerName", label: "Nom du client", required: true },
      { key: "saleType", label: "Tarif appliqué", type: "select", defaultValue: "retail", options: [["retail", "Détail"], ["wholesale", "Gros"]] },
      { key: "currency", label: "Devise", type: "select", options: [["USD", "USD"], ["CDF", "CDF"]] },
      { key: "lines", label: "Articles vendus", type: "productLines", required: true },
      { key: "paymentMethod", label: "Mode de paiement", type: "select", options: [["cash", "Espèces"], ["mobile_money", "Mobile money"], ["bank", "Banque"], ["credit", "À crédit"]] },
      { key: "amountPaid", label: "Montant payé", type: "number", min: 0, defaultValue: "0" },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    columns: ["reference", "customerName", "total", "currency", "status", "createdAt"]
  },
  invoices: {
    title: "Factures",
    description: "Factures de prestations et de ventes, paiements reçus et soldes.",
    collection: "invoices",
    fields: [
      { key: "clientId", label: "Client", type: "reference", source: "clients" },
      { key: "reference", label: "Référence" },
      { key: "activity", label: "Activité", type: "select", options: [["construction", "Construction"], ["shop", "Boutique"]] },
      { key: "description", label: "Objet de la facture", type: "textarea", required: true },
      { key: "total", label: "Montant total", type: "number", min: 0.01, required: true },
      { key: "currency", label: "Devise", type: "select", options: [["USD", "USD"], ["CDF", "CDF"]] },
      { key: "dueDate", label: "Échéance", type: "date" }
    ],
    columns: ["reference", "clientName", "description", "total", "paidAmount", "balance", "status"]
  },
  payments: {
    title: "Paiements",
    description: "Chaque règlement met à jour le solde de la facture dans une transaction.",
    collection: "payments",
    fields: [
      { key: "invoiceId", label: "Facture", type: "reference", source: "invoices", required: true },
      { key: "amount", label: "Montant reçu", type: "number", min: 0.01, required: true },
      { key: "method", label: "Mode de paiement", type: "select", options: [["cash", "Espèces"], ["mobile_money", "Mobile money"], ["bank", "Banque"], ["other", "Autre"]] },
      { key: "reference", label: "Référence du paiement" },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    columns: ["invoiceReference", "clientName", "amount", "currency", "method", "createdAt"]
  },
  supplierPayments: {
    title: "Paiements fournisseurs",
    description: "Règlements partiels ou complets des achats, limités au solde fournisseur.",
    collection: "supplierPayments",
    fields: [
      { key: "purchaseId", label: "Achat fournisseur", type: "reference", source: "purchases", required: true },
      { key: "amount", label: "Montant payé", type: "number", min: 0.01, required: true },
      { key: "method", label: "Mode de paiement", type: "select", options: [["cash", "Espèces"], ["mobile_money", "Mobile money"], ["bank", "Banque"], ["other", "Autre"]] },
      { key: "reference", label: "Référence de paiement" },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    columns: ["purchaseReference", "supplierName", "amount", "currency", "method", "status", "createdAt"]
  },
  expenses: {
    title: "Dépenses",
    description: "Décaissements catégorisés par activité et chantier, avec date et justificatif de référence.",
    collection: "expenses",
    fields: [
      { key: "description", label: "Motif", required: true },
      { key: "category", label: "Catégorie", required: true },
      { key: "activity", label: "Activité", type: "select", options: [["construction", "Construction"], ["shop", "Boutique"], ["general", "Générale"]] },
      { key: "projectId", label: "Chantier lié", type: "reference", source: "projects" },
      { key: "amount", label: "Montant", type: "number", min: 0.01, required: true },
      { key: "currency", label: "Devise", type: "select", options: [["USD", "USD"], ["CDF", "CDF"]] },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "paymentMethod", label: "Mode de paiement", type: "select", options: [["cash", "Espèces"], ["mobile_money", "Mobile money"], ["bank", "Banque"], ["other", "Autre"]] },
      { key: "reference", label: "Référence du justificatif" }
    ],
    columns: ["description", "category", "activity", "projectName", "amount", "currency", "date"]
  },
  users: {
    title: "Collaborateurs",
    description: "Créez un accès pour un gérant ou une secrétaire. Le mot de passe provisoire devra être changé à la première connexion.",
    collection: "userProfiles",
    fields: [
      { key: "name", label: "Nom complet", required: true },
      { key: "email", label: "Adresse e-mail", type: "email", required: true },
      { key: "password", label: "Mot de passe provisoire", type: "password", minLength: 12, maxLength: 128, required: true, hint: "12 caractères minimum. Le collaborateur devra le changer à sa première connexion." },
      { key: "role", label: "Rôle", type: "select", defaultValue: "secretary", options: [["secretary", "Secrétaire"], ["manager", "Gérant"]] }
    ],
    columns: ["name", "email", "role", "active", "lastLoginAt"]
  },
  activity: {
    title: "Journal d’activité",
    description: "Historique immuable des opérations sensibles enregistrées dans l’application.",
    collection: "activityLogs",
    readOnly: true,
    fields: [],
    columns: ["createdAt", "actorEmail", "action", "collection", "recordId", "summary"]
  },
  reports: {
    title: "Rapports et tableau de bord",
    description: "Synthèse des données enregistrées. Les montants sont présentés par devise et ne sont pas assimilés à un bénéfice.",
    report: true
  }
};

const modulesByRole = {
  admin: ["purchases", "supplierPayments", "sales", "users"],
  manager: ["purchases", "supplierPayments", "sales"],
  secretary: ["sales"]
};
const referencesByRole = {
  admin: ["products", "purchases"],
  manager: ["products", "purchases"],
  secretary: ["products"]
};
let database;
let currentUser;
let currentRole = "admin";
let activeModule = "purchases";
let referenceData = {};
let currentModuleRecords = [];
let initialized = false;
let pendingManagementAction = null;

const $ = (id) => document.getElementById(id);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

function showStatus(message, isError = false) {
  showToast(message, isError);
}

function closeManagementAction() {
  const modal = $("managementActionModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  modal.setAttribute("aria-hidden", "true");
  $("managementActionForm").reset();
  $("managementActionStatus").textContent = "";
  pendingManagementAction = null;
}

function openManagementAction({ title, description, fields = "", submitLabel, onSubmit }) {
  if (typeof onSubmit !== "function") throw new Error("Action de gestion invalide.");
  $("managementActionTitle").textContent = title;
  $("managementActionDescription").textContent = description;
  $("managementActionFields").innerHTML = fields;
  $("submitManagementAction").textContent = submitLabel || "Confirmer";
  $("managementActionStatus").textContent = "";
  pendingManagementAction = onSubmit;
  const modal = $("managementActionModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  $("managementActionFields").querySelector("input, select, textarea")?.focus();
  if (!$("managementActionFields").querySelector("input, select, textarea")) {
    $("submitManagementAction").focus();
  }
}

function closeRecordDetails() {
  const modal = $("managementRecordModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  modal.setAttribute("aria-hidden", "true");
}

function openRecordDetails(record) {
  const config = modules[activeModule];
  const title = record.reference || record.name || record.email || config.title;
  $("managementRecordTitle").textContent = title;
  $("managementRecordDetails").innerHTML = Object.entries(record)
    .filter(([key]) => key !== "id" && key !== "uid" && key !== "password")
    .map(([key, value]) => {
      const label = key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
      const shownValue = Array.isArray(value) || (value && typeof value === "object" && typeof value.toDate !== "function")
        ? JSON.stringify(value, null, 2)
        : displayValue(value);
      return `<div class="management-record-field"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(shownValue)}</dd></div>`;
    }).join("");
  const modal = $("managementRecordModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  $("closeManagementRecord").focus();
}

function displayValue(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Actif" : "Inactif";
  const statusLabels = {
    draft: "Brouillon", received: "Réceptionné", paid: "Payé", partial: "Partiel",
    unpaid: "Impayé", cancelled: "Annulé", reversed: "Annulé", posted: "Enregistré",
    accepted: "Accepté", refused: "Refusé", pending: "En attente",
    in_progress: "En cours", completed: "Terminé", active: "Actif"
  };
  if (typeof value === "string" && statusLabels[value]) return statusLabels[value];
  if (typeof value === "object" && typeof value.toDate === "function") {
    return new Intl.DateTimeFormat("fr-CD", { dateStyle: "medium", timeZone: "Africa/Kinshasa" }).format(value.toDate());
  }
  if (Array.isArray(value)) return value.map((line) => line.description || line.productName || "").filter(Boolean).join(", ");
  return String(value);
}

function currencyValue(amount, currency) {
  if (amount == null) return "—";
  return `${new Intl.NumberFormat("fr-CD", { maximumFractionDigits: 2 }).format(Number(amount) || 0)} ${currency || ""}`.trim();
}

function makeReference(prefix) {
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kinshasa", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const dateValues = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  const date = `${dateValues.year}${dateValues.month}${dateValues.day}`;
  return `${prefix}-${date}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

function selectOptions(field) {
  if (field.type === "reference") {
    const records = referenceData[field.source] || [];
    return `<option value="">— Sélectionner —</option>${records.map((record) =>
      `<option value="${escapeHtml(record.id)}">${escapeHtml(record.name || record.reference || record.title || record.description || record.id)}</option>`
    ).join("")}`;
  }
  return (field.options || []).map(([value, label]) =>
    `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`
  ).join("");
}

function lineEditor(field, current = []) {
  const kind = field.type === "quoteLines" ? "quote" : activeModule === "purchases" ? "purchase" : "sale";
  const rows = current.length ? current : [{}];
  return `<div class="sm:col-span-2" data-lines-editor="${field.key}" data-line-kind="${kind}">
    <span class="mb-2 block text-xs text-slate-300">${escapeHtml(field.label)}</span>
    <div data-line-rows class="space-y-2">${rows.map((line) => lineRow(kind, line)).join("")}</div>
    <button type="button" data-add-line class="mt-2 rounded-full border border-slate-600 px-3 py-2 text-[10px] font-bold hover:bg-slate-700">Ajouter une ligne</button>
  </div>`;
}

function lineRow(kind, line = {}) {
  const isQuote = kind === "quote";
  const isPurchase = kind === "purchase";
  const productOptions = (referenceData.products || []).map((product) =>
    `<option value="${escapeHtml(product.id)}" ${line.productId === product.id ? "selected" : ""}>${escapeHtml(product.name)} (${escapeHtml(product.unit || "")})</option>`
  ).join("");
  return `<div class="grid grid-cols-1 items-end gap-2 rounded-xl border border-slate-700 p-3 sm:grid-cols-[${isQuote ? "2fr_1fr_1fr_1fr" : "2fr_1fr_1fr"}_auto]" data-line-row>
    ${isQuote
      ? `<label class="text-[10px] text-slate-400">Prestation<input data-line-description value="${escapeHtml(line.description || "")}" maxlength="160" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>`
      : `<label class="text-[10px] text-slate-400">Produit<select data-line-product class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"><option value="">— Choisir un produit —</option>${productOptions}</select></label>`}
    <label class="text-[10px] text-slate-400">Quantité<input data-line-quantity type="number" min="0.01" step="0.01" value="${escapeHtml(line.quantity ?? "")}" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>
    ${isQuote
      ? `<label class="text-[10px] text-slate-400">Unité<input data-line-unit value="${escapeHtml(line.unit || "")}" maxlength="30" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>`
      : ""}
    <label class="text-[10px] text-slate-400">${isPurchase ? "Coût d’achat" : isQuote ? "Prix unitaire" : "Prix de vente"}<input data-line-price type="number" min="0" step="0.01" value="${escapeHtml(line.unitPrice ?? "")}" ${activeModule === "sales" ? "readonly" : ""} class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white ${activeModule === "sales" ? "cursor-not-allowed opacity-70" : ""}"></label>
    <button type="button" data-remove-line aria-label="Retirer la ligne" class="h-9 rounded-lg px-3 text-red-300 hover:bg-slate-700"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
  </div>`;
}

function renderField(field, record = {}) {
  if (field.type === "quoteLines" || field.type === "productLines") {
    return lineEditor(field, record[field.key]);
  }
  const id = `management-${field.key}`;
  const value = record[field.key] ?? field.defaultValue ?? "";
  let input;
  if (field.type === "textarea") {
    input = `<textarea id="${id}" name="${field.key}" ${field.required ? "required" : ""} maxlength="${field.maxLength || 2000}" rows="2" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">${escapeHtml(value)}</textarea>`;
  } else if (field.type === "select" || field.type === "reference") {
    const selected = field.type === "reference"
      ? selectOptions(field).replace(`value="${escapeHtml(value)}"`, `value="${escapeHtml(value)}" selected`)
      : (field.options || []).map(([optionValue, label]) =>
        `<option value="${escapeHtml(optionValue)}" ${String(value) === optionValue ? "selected" : ""}>${escapeHtml(label)}</option>`
      ).join("");
    input = `<select id="${id}" name="${field.key}" ${field.required ? "required" : ""} class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">${selected}</select>`;
  } else {
    input = `<input id="${id}" name="${field.key}" type="${field.type || "text"}" value="${field.type === "password" ? "" : escapeHtml(value)}" ${field.required ? "required" : ""} ${field.min != null ? `min="${field.min}"` : ""} ${field.max != null ? `max="${field.max}"` : ""} ${field.minLength != null ? `minlength="${field.minLength}"` : ""} ${field.maxLength != null ? `maxlength="${field.maxLength}"` : ""} ${field.type === "password" ? 'autocomplete="new-password"' : ""} ${field.type === "number" ? 'step="0.01"' : ""} class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">`;
  }
  const hint = field.hint ? `<span class="mt-1 block text-[11px] leading-relaxed text-slate-400">${escapeHtml(field.hint)}</span>` : "";
  return `<label class="text-xs text-slate-300">${escapeHtml(field.label)}${input}${hint}</label>`;
}

function renderForm(record = null) {
  const config = modules[activeModule];
  const form = $("managementForm");
  if (!config || config.report || config.readOnly) {
    form.innerHTML = "";
    form.classList.add("hidden");
    return;
  }
  form.classList.remove("hidden");
  form.dataset.recordId = record?.id || "";
  const fields = config.fields.filter((field) => {
    if (activeModule === "users") {
      return record ? !["email", "password"].includes(field.key) : field.key !== "active";
    }
    if (record && activeModule === "quotes" && field.key === "status") return false;
    if (currentRole === "site_manager" && activeModule === "projects") {
      return ["startDate", "dueDate", "status", "progress", "notes"].includes(field.key);
    }
    return true;
  });
  form.innerHTML = `${fields.map((field) => renderField(field, record || {})).join("")}
    <div class="flex flex-wrap gap-2 sm:col-span-2">
      <button type="submit" class="rounded-full bg-brandOrange px-5 py-3 text-xs font-bold hover:bg-brandOrangeHover">${record ? "Enregistrer les modifications" : activeModule === "users" ? "Créer le compte" : "Ajouter"}</button>
      ${record ? '<button type="button" data-cancel-edit class="rounded-full border border-slate-600 px-5 py-3 text-xs font-bold hover:bg-slate-700">Annuler</button>' : ""}
    </div>`;
}

function renderModuleNav() {
  const allowedModules = modulesByRole[currentRole] || [];
  $("managementModules").innerHTML = allowedModules.map((key) => `
    <button type="button" data-management-module="${key}" class="shrink-0 rounded-xl px-3 py-2 text-left text-xs font-bold ${activeModule === key ? "bg-brandOrange text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}">${escapeHtml(modules[key].title)}</button>
  `).join("");
}

function renderRows(records) {
  const config = modules[activeModule];
  currentModuleRecords = records;
  $("managementTableHead").innerHTML = `<tr>${config.columns.map((key) =>
    `<th class="p-3">${escapeHtml(key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`))}</th>`
  ).join("")}<th class="p-3">Actions</th></tr>`;
  $("managementTableBody").innerHTML = records.map((record) => `
    <tr class="text-slate-200">
      ${config.columns.map((key) => {
        let value = record[key];
        if (key === "total" || key === "amount" || key === "paidAmount" || key === "balance") value = currencyValue(value, record.currency);
        else value = displayValue(value);
        return `<td class="max-w-56 truncate p-3" title="${escapeHtml(value)}">${escapeHtml(value)}</td>`;
      }).join("")}
      <td class="p-3"><div class="management-row-actions">
        <button type="button" data-view-record="${escapeHtml(record.id)}" class="management-row-action" aria-label="Voir les détails de ${escapeHtml(record.reference || record.name || record.email || config.title)}" title="Voir les détails"><i class="fa-solid fa-circle-info" aria-hidden="true"></i></button>
        ${activeModule === "users" && currentRole === "admin" ? `<button type="button" data-edit-record="${escapeHtml(record.id)}" class="management-row-action" aria-label="Modifier ${escapeHtml(record.name || record.email)}" title="Modifier"><i class="fa-solid fa-pen-to-square" aria-hidden="true"></i></button>` : ""}
        ${activeModule === "purchases" && record.status === "draft" && Number(record.paidAmount || 0) === 0 && ["admin", "manager"].includes(currentRole) ? `<button type="button" data-edit-record="${escapeHtml(record.id)}" class="management-row-action" aria-label="Modifier ${escapeHtml(record.reference || "l’achat")}" title="Modifier"><i class="fa-solid fa-pen-to-square" aria-hidden="true"></i></button><button type="button" data-cancel-purchase="${escapeHtml(record.id)}" class="management-row-action management-row-action--danger" aria-label="Annuler ${escapeHtml(record.reference || "l’achat")}" title="Annuler l’achat"><i class="fa-solid fa-ban" aria-hidden="true"></i></button>` : ""}
        ${activeModule === "supplierPayments" && ["admin", "manager"].includes(currentRole) && record.status !== "reversed" ? `<button type="button" data-reverse-supplier-payment="${escapeHtml(record.id)}" class="management-row-action management-row-action--danger" aria-label="Annuler le paiement fournisseur ${escapeHtml(record.purchaseReference || "")}" title="Annuler le paiement"><i class="fa-solid fa-arrow-rotate-left" aria-hidden="true"></i></button>` : ""}
        ${activeModule === "sales" && ["admin", "manager"].includes(currentRole) && record.status !== "cancelled" ? `<button type="button" data-cancel-sale="${escapeHtml(record.id)}" class="management-row-action management-row-action--danger" aria-label="Annuler la vente ${escapeHtml(record.reference || "")}" title="Annuler la vente"><i class="fa-solid fa-ban" aria-hidden="true"></i></button>` : ""}
        ${activeModule === "users" && currentRole === "admin" ? `<button type="button" data-toggle-staff="${escapeHtml(record.id)}" data-active="${record.active !== false}" class="management-row-action ${record.active === false ? "" : "management-row-action--danger"}" aria-label="${record.active === false ? "Réactiver" : "Suspendre"} ${escapeHtml(record.name || record.email)}" title="${record.active === false ? "Réactiver le compte" : "Suspendre le compte"}"><i class="fa-solid ${record.active === false ? "fa-user-check" : "fa-user-slash"}" aria-hidden="true"></i></button>` : ""}
        ${record.status === "accepted" && !record.convertedToProjectId && activeModule === "quotes" ? `<button type="button" data-convert-quote="${escapeHtml(record.id)}" class="text-emerald-300 hover:underline">Créer chantier</button>` : ""}
        ${record.status === "draft" && activeModule === "purchases" && ["admin", "manager"].includes(currentRole) ? `<button type="button" data-receive-purchase="${escapeHtml(record.id)}" class="management-row-action management-row-action--success" aria-label="Confirmer la réception ${escapeHtml(record.reference || "")}" title="Confirmer la réception"><i class="fa-solid fa-box-open" aria-hidden="true"></i></button>` : ""}
        ${activeModule === "quotes" && ["draft", "pending"].includes(record.status) ? `<button type="button" data-quote-status="accepted" data-record-id="${escapeHtml(record.id)}" class="text-emerald-300 hover:underline">Accepter</button><button type="button" data-quote-status="refused" data-record-id="${escapeHtml(record.id)}" class="text-red-300 hover:underline">Refuser</button>` : ""}
        ${activeModule === "projects" && ["admin", "manager", "site_manager"].includes(currentRole) ? `<button type="button" data-project-materials="${escapeHtml(record.id)}" class="text-sky-300 hover:underline">Sortie chantier</button>` : ""}
      </div></td>
    </tr>
  `).join("") || `<tr><td colspan="${config.columns.length + 1}" class="p-5 text-center text-slate-400">Aucune donnée enregistrée.</td></tr>`;
}

async function loadReferenceData() {
  const collections = referencesByRole[currentRole] || [];
  await Promise.all(collections.map(async (name) => {
    const dataQuery = query(collection(database, name), orderBy("createdAt", "desc"), limit(200));
    const snapshot = await getDocs(dataQuery);
    referenceData[name] = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
      .filter((record) => record.active !== false && !record.archivedAt);
  }));
}

async function loadModule() {
  if (!(modulesByRole[currentRole] || []).includes(activeModule)) {
    activeModule = (modulesByRole[currentRole] || ["reports"])[0];
  }
  const config = modules[activeModule];
  $("managementTitle").textContent = config.title;
  $("managementDescription").textContent = config.description;
  renderModuleNav();
  renderForm();
  if (config.report) {
    await renderReports();
    return;
  }
  showStatus("Chargement des données…");
  const dataQuery = query(collection(database, config.collection), orderBy("createdAt", "desc"), limit(200));
  const snapshot = await getDocs(dataQuery);
  const records = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
    .filter((record) => !record.archivedAt);
  if (activeModule === "users") {
    records.forEach((record) => { record.id = record.uid || record.id; });
  }
  renderRows(records);
  showStatus(`${records.length} enregistrement${records.length === 1 ? "" : "s"} affiché${records.length === 1 ? "" : "s"} (maximum 200).`);
}

function getLineValues() {
  const result = {};
  const editor = $("managementForm").querySelector("[data-lines-editor]");
  if (!editor) return result;
  const key = editor.dataset.linesEditor;
  const isQuote = editor.dataset.lineKind === "quote";
  const rows = [...editor.querySelectorAll("[data-line-row]")].map((row) => {
    const quantity = Number(row.querySelector("[data-line-quantity]").value);
    const unitPrice = Number(row.querySelector("[data-line-price]").value);
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error("Chaque ligne doit avoir une quantité positive et un prix unitaire valide.");
    }
    if (isQuote) {
      const description = row.querySelector("[data-line-description]").value.trim();
      const unit = row.querySelector("[data-line-unit]").value.trim();
      if (!description || !unit) throw new Error("Précisez la prestation et son unité.");
      return { description, quantity, unit, unitPrice, total: quantity * unitPrice };
    }
    const productId = row.querySelector("[data-line-product]").value;
    const product = (referenceData.products || []).find((item) => item.id === productId);
    if (!product) throw new Error("Choisissez un produit existant pour chaque ligne.");
    return { productId, productName: product.name, quantity, unit: product.unit, unitPrice, total: quantity * unitPrice };
  }).filter((line) => isQuote ? line.description : line.productId);
  if (!rows.length) throw new Error("Ajoutez au moins une ligne.");
  if (!isQuote && new Set(rows.map((line) => line.productId)).size !== rows.length) {
    throw new Error("Regroupez chaque produit sur une seule ligne.");
  }
  result[key] = rows;
  return result;
}

function collectFormData(config) {
  const values = new FormData($("managementForm"));
  const record = {};
  for (const field of config.fields) {
    if (["quoteLines", "productLines"].includes(field.type)) continue;
    if (!values.has(field.key)) continue;
    const raw = values.get(field.key);
    if (field.type === "number") {
      record[field.key] = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(record[field.key])) throw new Error(`Valeur invalide pour « ${field.label} ».`);
    } else if (field.type === "select" && ["active"].includes(field.key)) {
      record[field.key] = raw === "true";
    } else {
      record[field.key] = String(raw || "").trim();
    }
  }
  Object.assign(record, getLineValues());
  if (record.clientId) record.clientName = (referenceData.clients || []).find((item) => item.id === record.clientId)?.name || "";
  if (record.supplierId) record.supplierName = (referenceData.suppliers || []).find((item) => item.id === record.supplierId)?.name || "";
  if (record.categoryId) record.categoryName = (referenceData.categories || []).find((item) => item.id === record.categoryId)?.name || "";
  if (record.leadId) record.leadName = (referenceData.employees || []).find((item) => item.id === record.leadId)?.name || "";
  if (record.assigneeId) record.assigneeName = (referenceData.employees || []).find((item) => item.id === record.assigneeId)?.name || "";
  if (record.projectId) record.projectName = (referenceData.projects || []).find((item) => item.id === record.projectId)?.reference || record.projectId;
  if (record.purchaseId) {
    const purchase = (referenceData.purchases || []).find((item) => item.id === record.purchaseId);
    if (!purchase) throw new Error("L’achat fournisseur sélectionné n’existe pas.");
    record.purchaseReference = purchase.reference || purchase.id;
    record.supplierName = purchase.supplierName || "";
    record.currency = purchase.currency || "USD";
  }
  if (record.invoiceId) {
    const invoice = (referenceData.invoices || []).find((item) => item.id === record.invoiceId);
    if (!invoice) throw new Error("La facture sélectionnée n’existe pas.");
    record.invoiceReference = invoice.reference || invoice.id;
    record.clientName = invoice.clientName || "";
    record.currency = invoice.currency || "USD";
  }
  return record;
}

function totalFromLines(lines = []) {
  return Math.round(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) * 100) / 100;
}

async function logAction(transaction, action, collectionName, recordId, summary) {
  const logRef = doc(collection(database, "activityLogs"));
  transaction.set(logRef, {
    action, collection: collectionName, recordId, summary,
    actorUid: currentUser.uid, actorEmail: currentUser.email || "",
    createdAt: serverTimestamp()
  });
}

async function saveStandardRecord(record, recordId) {
  const config = modules[activeModule];
  const recordRef = activeModule === "users"
    ? doc(database, config.collection, recordId || record.uid)
    : recordId ? doc(database, config.collection, recordId) : doc(collection(database, config.collection));
  if (activeModule === "quotes") {
    record.subtotal = totalFromLines(record.lines);
    if (Number(record.discount || 0) > record.subtotal + Number(record.fees || 0)) {
      throw new Error("La remise ne peut pas dépasser le sous-total augmenté des frais.");
    }
    record.total = Math.max(0, record.subtotal + Number(record.fees || 0) - Number(record.discount || 0));
    record.currency = record.currency || "USD";
    if (!recordId) record.reference = makeReference("DEV");
    if (!recordId) record.status = record.status || "draft";
  } else if (activeModule === "purchases") {
    record.total = totalFromLines(record.lines);
    if (!recordId) {
      record.reference = record.reference || makeReference("ACH");
      record.status = "draft";
      record.paidAmount = 0;
      record.balance = record.total;
      record.paymentStatus = "unpaid";
    }
  } else if (activeModule === "invoices") {
    record.paidAmount = 0;
    record.balance = Number(record.total);
    record.status = "unpaid";
    if (!recordId) record.reference = record.reference || makeReference("FAC");
  } else if (activeModule === "products") {
    record.minimumStock = Number(record.minimumStock || 0);
    if (!recordId) {
      record.active = record.active !== false;
      record.imageUrl = "images/materiau-ciment.svg";
    }
  }
  record.updatedAt = serverTimestamp();
  if (!recordId) {
    record.createdAt = serverTimestamp();
    record.createdBy = currentUser.uid;
  }
  await runTransaction(database, async (transaction) => {
    transaction.set(recordRef, record, { merge: Boolean(recordId) });
    if (activeModule === "products" && !recordId) {
      transaction.set(doc(database, "inventory", recordRef.id), {
        quantity: 0, lastMovementId: null, updatedAt: serverTimestamp()
      });
    }
    await logAction(transaction, recordId ? "update" : "create", config.collection, recordRef.id, config.title);
  });
}

async function createStaffAccount(record) {
  const { data, error } = await database.functions.invoke("admin-invite-user", {
    body: {
      name: record.name,
      email: record.email,
      role: record.role,
      password: record.password
    }
  });
  if (error) {
    let message = error.message || "Impossible d’envoyer l’invitation.";
    if (error.context && typeof error.context.json === "function") {
      const details = await error.context.json().catch(() => null);
      if (details?.error) message = details.error;
    }
    throw new Error(message);
  }
  if (!data?.email) throw new Error("Supabase n’a pas confirmé la création du compte.");
  return data;
}

async function createSale(record) {
  const total = totalFromLines(record.lines);
  const amountPaid = Number(record.amountPaid || 0);
  if (amountPaid < 0 || amountPaid > total) throw new Error("Le montant payé doit être compris entre zéro et le total de la vente.");
  if (!["retail", "wholesale"].includes(record.saleType)) throw new Error("Choisissez le tarif de détail ou de gros.");
  record.customerName = String(record.customerName || "").trim();
  if (!record.customerName) throw new Error("Indiquez le nom du client.");
  const saleRef = doc(collection(database, "sales"));
  const invoiceRef = doc(collection(database, "invoices"));
  const invoiceReference = makeReference("FAC");
  const paymentRef = amountPaid > 0 ? doc(collection(database, "payments")) : null;
  const movementRefs = record.lines.map(() => doc(collection(database, "movements")));
  const productRefs = [...new Set(record.lines.map((line) => line.productId))]
    .map((id) => ({ id, product: doc(database, "products", id), stock: doc(database, "inventory", id) }));
  await runTransaction(database, async (transaction) => {
    const snapshots = await Promise.all(productRefs.map(async (ref) => ({
      ...ref, productSnapshot: await transaction.get(ref.product), stockSnapshot: await transaction.get(ref.stock)
    })));
    const byId = new Map(snapshots.map((item) => [item.id, item]));
    const quantities = new Map();
    const movementRefByProduct = new Map();
    record.lines.forEach((line) => quantities.set(line.productId, (quantities.get(line.productId) || 0) + line.quantity));
    record.lines.forEach((line, index) => movementRefByProduct.set(line.productId, movementRefs[index]));
    for (const [productId, quantity] of quantities) {
      const item = byId.get(productId);
      if (!item || !item.productSnapshot.exists() || !item.stockSnapshot.exists()) throw new Error("Produit ou stock introuvable.");
      const product = item.productSnapshot.data();
      if (product.active !== true) throw new Error(`Le produit ${product.name} n’est plus disponible à la vente.`);
      if (product.currency !== record.currency) throw new Error(`La devise de ${product.name} ne correspond pas à celle de la vente.`);
      const configuredPrice = record.saleType === "wholesale"
        ? product.wholesalePrice
        : product.retailPrice ?? product.price;
      const expectedPrice = Number(configuredPrice);
      if (configuredPrice == null || configuredPrice === "" || !Number.isFinite(expectedPrice) || expectedPrice < 0) {
        throw new Error(`Le prix ${record.saleType === "wholesale" ? "de gros" : "de détail"} de ${product.name} n’est pas défini.`);
      }
      const productLines = record.lines.filter((line) => line.productId === productId);
      if (productLines.some((line) => Math.abs(Number(line.unitPrice) - expectedPrice) > 0.001)) {
        throw new Error(`Le prix de vente de ${product.name} doit correspondre au tarif ${record.saleType === "wholesale" ? "de gros" : "de détail"} défini par l’administrateur.`);
      }
      if (Number(item.stockSnapshot.data().quantity) < quantity) throw new Error(`Stock insuffisant pour ${item.productSnapshot.data().name}.`);
    }
    const nextByProduct = new Map();
    for (const [productId, quantity] of quantities) {
      const item = byId.get(productId);
      const before = Number(item.stockSnapshot.data().quantity);
      const after = before - quantity;
      nextByProduct.set(productId, { before, after, data: item.productSnapshot.data() });
      transaction.update(item.stock, {
        quantity: after,
        lastMovementId: movementRefByProduct.get(productId).id,
        updatedAt: serverTimestamp()
      });
    }
    record.reference = makeReference("VTE");
    record.total = total;
    record.paidAmount = amountPaid;
    record.balance = Math.round((total - amountPaid) * 100) / 100;
    record.status = record.balance === 0 ? "paid" : amountPaid > 0 ? "partial" : "unpaid";
    record.createdBy = currentUser.uid;
    record.createdAt = serverTimestamp();
    transaction.set(saleRef, record);
    transaction.set(invoiceRef, {
      reference: invoiceReference, activity: "shop", saleId: saleRef.id,
      saleType: record.saleType,
      clientId: record.clientId || "", clientName: record.customerName,
      description: `Vente ${record.reference}`, lines: record.lines,
      total, paidAmount: amountPaid, balance: record.balance,
      currency: record.currency, status: record.status,
      ...(paymentRef ? { lastPaymentId: paymentRef.id, lastPaymentAmount: amountPaid } : {}),
      createdBy: currentUser.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    record.lines.forEach((line, index) => {
      const product = nextByProduct.get(line.productId);
      const stockBefore = product.before;
      const stockAfter = stockBefore - line.quantity;
      nextByProduct.set(line.productId, { ...product, before: stockAfter });
      transaction.set(movementRefs[index], {
        productId: line.productId, productName: line.productName, type: "sale",
        quantity: line.quantity, unit: line.unit, stockBefore, stockAfter,
        customerName: record.customerName, saleId: saleRef.id,
        note: `Vente ${record.reference}`, createdBy: currentUser.uid, createdAt: serverTimestamp()
      });
    });
    if (paymentRef) transaction.set(paymentRef, {
      invoiceId: invoiceRef.id, invoiceReference,
      clientName: record.customerName, amount: amountPaid,
      currency: record.currency, method: record.paymentMethod,
      createdBy: currentUser.uid, createdAt: serverTimestamp()
    });
    await logAction(transaction, "create", "sales", saleRef.id, `Vente ${record.reference}`);
  });
}

async function recordPayment(record) {
  const invoiceRef = doc(database, "invoices", record.invoiceId);
  const paymentRef = doc(collection(database, "payments"));
  await runTransaction(database, async (transaction) => {
    const invoiceSnapshot = await transaction.get(invoiceRef);
    if (!invoiceSnapshot.exists()) throw new Error("Facture introuvable.");
    const invoice = invoiceSnapshot.data();
    const balance = Number(invoice.balance ?? (Number(invoice.total) - Number(invoice.paidAmount || 0)));
    const amount = Number(record.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) throw new Error("Le paiement doit être positif et ne peut pas dépasser le solde dû.");
    const paidAmount = Math.round((Number(invoice.paidAmount || 0) + amount) * 100) / 100;
    const remaining = Math.max(0, Math.round((balance - amount) * 100) / 100);
    transaction.update(invoiceRef, {
      paidAmount, balance: remaining,
      status: remaining === 0 ? "paid" : "partial",
      lastPaymentId: paymentRef.id,
      lastPaymentAmount: amount,
      updatedAt: serverTimestamp()
    });
    transaction.set(paymentRef, {
      ...record, amount, invoiceReference: invoice.reference || invoiceRef.id,
      clientName: invoice.clientName || "", currency: invoice.currency || "USD",
      createdBy: currentUser.uid, createdAt: serverTimestamp()
    });
    await logAction(transaction, "payment", "invoices", invoiceRef.id, `Paiement de ${amount}`);
  });
}

async function recordSupplierPayment(record) {
  const purchaseRef = doc(database, "purchases", record.purchaseId);
  const paymentRef = doc(collection(database, "supplierPayments"));
  await runTransaction(database, async (transaction) => {
    const purchaseSnapshot = await transaction.get(purchaseRef);
    if (!purchaseSnapshot.exists()) throw new Error("Achat fournisseur introuvable.");
    const purchase = purchaseSnapshot.data();
    const balance = Number(purchase.balance ?? (Number(purchase.total) - Number(purchase.paidAmount || 0)));
    const amount = Number(record.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) throw new Error("Le paiement doit être positif et ne peut pas dépasser le solde fournisseur.");
    const paidAmount = Math.round((Number(purchase.paidAmount || 0) + amount) * 100) / 100;
    const remaining = Math.max(0, Math.round((balance - amount) * 100) / 100);
    transaction.update(purchaseRef, {
      paidAmount, balance: remaining,
      paymentStatus: remaining === 0 ? "paid" : "partial",
      lastSupplierPaymentId: paymentRef.id,
      lastSupplierPaymentAmount: amount,
      updatedAt: serverTimestamp()
    });
    transaction.set(paymentRef, {
      ...record, amount, status: "posted", purchaseReference: purchase.reference || purchaseRef.id,
      supplierName: purchase.supplierName || "", currency: purchase.currency || "USD",
      createdBy: currentUser.uid, createdAt: serverTimestamp()
    });
    await logAction(transaction, "supplier_payment", "purchases", purchaseRef.id, `Paiement fournisseur de ${amount}`);
  });
}

async function receivePurchase(purchaseId) {
  const purchaseRef = doc(database, "purchases", purchaseId);
  await runTransaction(database, async (transaction) => {
    const purchaseSnapshot = await transaction.get(purchaseRef);
    if (!purchaseSnapshot.exists()) throw new Error("Achat introuvable.");
    const purchase = purchaseSnapshot.data();
    if (purchase.status !== "draft") throw new Error("Cet achat a déjà été réceptionné ou annulé.");
    if (!Array.isArray(purchase.lines) || !purchase.lines.length) throw new Error("Cet achat ne contient aucun article.");
    const inventoryRefs = [...new Set(purchase.lines.map((line) => line.productId))]
      .map((productId) => ({ productId, productRef: doc(database, "products", productId), stockRef: doc(database, "inventory", productId) }));
    const movementRefsByLine = purchase.lines.map(() => doc(collection(database, "movements")));
    const latestMovementByProduct = new Map();
    purchase.lines.forEach((line, index) => latestMovementByProduct.set(line.productId, movementRefsByLine[index]));
    const snapshots = await Promise.all(inventoryRefs.map(async (item) => ({
      ...item, productSnapshot: await transaction.get(item.productRef), stockSnapshot: await transaction.get(item.stockRef)
    })));
    const byId = new Map(snapshots.map((item) => [item.productId, item]));
    const stockBefore = new Map(snapshots.map((item) => [item.productId, item.stockSnapshot.exists() ? Number(item.stockSnapshot.data().quantity) : 0]));
    const totals = new Map();
    purchase.lines.forEach((line) => totals.set(line.productId, (totals.get(line.productId) || 0) + Number(line.quantity)));
    for (const [productId, quantity] of totals) {
      const item = byId.get(productId);
      if (!item || !item.productSnapshot.exists()) throw new Error("Un produit de cet achat n’existe plus.");
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Quantité de réception invalide.");
      const next = stockBefore.get(productId) + quantity;
      const stockData = {
        quantity: next, lastMovementId: latestMovementByProduct.get(productId).id,
        updatedAt: serverTimestamp()
      };
      if (item.stockSnapshot.exists()) transaction.update(item.stockRef, stockData);
      else transaction.set(item.stockRef, stockData);
    }
    for (const [index, line] of purchase.lines.entries()) {
      const item = byId.get(line.productId);
      const before = stockBefore.get(line.productId);
      const after = before + Number(line.quantity);
      stockBefore.set(line.productId, after);
      transaction.set(movementRefsByLine[index], {
        productId: line.productId, productName: line.productName || item.productSnapshot.data().name,
        type: "entry", quantity: Number(line.quantity), unit: line.unit || item.productSnapshot.data().unit,
        stockBefore: before, stockAfter: after, purchaseId,
        note: `Réception ${purchase.reference || purchaseId}`,
        createdBy: currentUser.uid, createdAt: serverTimestamp()
      });
    }
    transaction.update(purchaseRef, { status: "received", receivedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    await logAction(transaction, "receive", "purchases", purchaseId, `Réception ${purchase.reference || purchaseId}`);
  });
}

async function convertQuote(quoteId) {
  const quoteRef = doc(database, "quotes", quoteId);
  const projectRef = doc(database, "projects", `quote_${quoteId}`);
  await runTransaction(database, async (transaction) => {
    const quoteSnapshot = await transaction.get(quoteRef);
    const projectSnapshot = await transaction.get(projectRef);
    if (!quoteSnapshot.exists()) throw new Error("Devis introuvable.");
    const quote = quoteSnapshot.data();
    if (quote.status !== "accepted") throw new Error("Seul un devis accepté peut être converti.");
    if (projectSnapshot.exists()) throw new Error("Ce devis a déjà été transformé en chantier.");
    transaction.set(projectRef, {
      reference: makeReference("CH"), quoteId, sourceQuoteId: quoteId,
      clientId: quote.clientId, clientName: quote.clientName,
      location: quote.location, lines: quote.lines, budget: quote.total,
      status: "pending", progress: 0, createdBy: currentUser.uid,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    transaction.update(quoteRef, { convertedToProjectId: projectRef.id, updatedAt: serverTimestamp() });
    await logAction(transaction, "convert", "quotes", quoteId, `Conversion en chantier ${projectRef.id}`);
  });
}

async function updateQuoteStatus(quoteId, status) {
  const quoteRef = doc(database, "quotes", quoteId);
  await runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(quoteRef);
    if (!snapshot.exists()) throw new Error("Devis introuvable.");
    if (!["draft", "pending"].includes(snapshot.data().status)) throw new Error("Le statut de ce devis ne peut plus être modifié.");
    transaction.update(quoteRef, { status, updatedAt: serverTimestamp() });
    await logAction(transaction, status, "quotes", quoteId, `Devis ${status}`);
  });
}

async function recordProjectMaterial(projectId, productId, quantity, note, operationId) {
  const project = (referenceData.projects || []).find((item) => item.id === projectId);
  if (!project) throw new Error("Chantier introuvable.");
  const product = (referenceData.products || []).find((item) => item.id === productId);
  if (!product) throw new Error("Choisissez un produit existant.");
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Saisissez une quantité positive.");
  if (!operationId) throw new Error("Identifiant de sortie manquant. Fermez puis rouvrez le formulaire.");
  const stockRef = doc(database, "inventory", product.id);
  const movementRef = doc(database, "movements", operationId);
  await runTransaction(database, async (transaction) => {
    const [stockSnapshot, movementSnapshot] = await Promise.all([
      transaction.get(stockRef),
      transaction.get(movementRef)
    ]);
    if (movementSnapshot.exists()) throw new Error("Cette sortie a déjà été enregistrée.");
    if (!stockSnapshot.exists() || Number(stockSnapshot.data().quantity) < quantity) throw new Error("Stock insuffisant pour cette sortie.");
    const before = Number(stockSnapshot.data().quantity);
    transaction.update(stockRef, {
      quantity: before - quantity, lastMovementId: movementRef.id, updatedAt: serverTimestamp()
    });
    transaction.set(movementRef, {
      productId: product.id, productName: product.name, type: "project_issue",
      quantity, unit: product.unit, stockBefore: before, stockAfter: before - quantity,
      projectId, projectName: project.reference || projectId, note,
      createdBy: currentUser.uid, createdAt: serverTimestamp()
    });
    await logAction(transaction, "project_issue", "projects", projectId, `${quantity} ${product.unit} de ${product.name}`);
  });
}

function kinshasaDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kinshasa", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isWithinReportPeriod(record, startDate, endDate) {
  const rawDate = record.date || record.createdAt;
  const date = rawDate && typeof rawDate.toDate === "function"
    ? rawDate.toDate()
    : typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? new Date(`${rawDate}T12:00:00+02:00`)
      : rawDate instanceof Date ? rawDate : null;
  if (!date) return false;
  const start = new Date(`${startDate}T00:00:00+02:00`);
  const end = new Date(`${endDate}T23:59:59.999+02:00`);
  return date >= start && date <= end;
}

async function renderReports(startDate, endDate) {
  showStatus("Calcul des indicateurs…");
  const today = kinshasaDateString();
  startDate = startDate || `${today.slice(0, 7)}-01`;
  endDate = endDate || today;
  const names = ["clients", "projects", "quotes", "tasks", "products", "inventory", "purchases", "sales", "invoices", "payments", "supplierPayments", "expenses"];
  const visibleNames = names.filter((name) => {
    if (name === "clients") return ["admin", "manager", "commercial", "accountant"].includes(currentRole);
    if (name === "quotes") return ["admin", "manager", "commercial"].includes(currentRole);
    if (name === "projects") return ["admin", "manager", "commercial", "site_manager"].includes(currentRole);
    if (name === "tasks") return ["admin", "manager", "site_manager"].includes(currentRole);
    if (name === "products" || name === "inventory") return true;
    if (name === "sales" || name === "purchases" || name === "payments" || name === "supplierPayments") return ["admin", "manager", "storekeeper", "accountant"].includes(currentRole);
    if (name === "invoices" || name === "expenses") return ["admin", "manager", "accountant"].includes(currentRole);
    return false;
  });
  const results = await Promise.all(visibleNames.map(async (name) => {
    const dataQuery = currentRole === "site_manager" && name === "projects"
      ? query(collection(database, name), where("leadId", "==", currentEmployeeId), limit(500))
      : currentRole === "site_manager" && name === "tasks"
        ? query(collection(database, name), where("assigneeId", "==", currentEmployeeId), limit(500))
        : query(collection(database, name), orderBy(name === "inventory" ? "updatedAt" : "createdAt", "desc"), limit(500));
    const snapshot = await getDocs(dataQuery);
    return [name, snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))];
  }));
  const data = Object.fromEntries(results);
  const lowStock = (data.products || []).filter((product) => {
    const stock = (data.inventory || []).find((item) => item.id === product.id);
    const threshold = Number(product.minimumStock ?? product.alertThreshold);
    return stock && Number.isFinite(threshold) && threshold > 0 && Number(stock.quantity) <= threshold;
  });
  const overdueInvoices = (data.invoices || []).filter((item) =>
    item.dueDate && item.dueDate < today && ["unpaid", "partial"].includes(item.status)
  );
  const overdueProjects = (data.projects || []).filter((item) =>
    item.dueDate && item.dueDate < today && !["completed", "cancelled"].includes(item.status)
  );
  const overdueTasks = (data.tasks || []).filter((item) =>
    item.dueDate && item.dueDate < today && item.status !== "completed"
  );
  const pendingQuotes = (data.quotes || []).filter((item) => ["draft", "pending"].includes(item.status));
  const counts = [];
  if (visibleNames.includes("clients")) counts.push(["Clients", (data.clients || []).length]);
  if (visibleNames.includes("projects")) counts.push(["Chantiers en cours", (data.projects || []).filter((item) => item.status === "in_progress").length]);
  if (visibleNames.includes("quotes")) counts.push(["Devis en attente", (data.quotes || []).filter((item) => ["draft", "pending"].includes(item.status)).length]);
  if (visibleNames.includes("invoices")) counts.push(["Factures impayées ou partielles", (data.invoices || []).filter((item) => ["unpaid", "partial"].includes(item.status)).length]);
  counts.push(["Produits sous le seuil configuré", lowStock.length]);
  if (visibleNames.includes("purchases")) counts.push(["Achats à réceptionner", (data.purchases || []).filter((item) => item.status === "draft").length]);
  const showFinancialTotals = ["admin", "manager", "storekeeper", "accountant"].includes(currentRole);
  const amounts = showFinancialTotals ? ["USD", "CDF"].map((currency) => {
    const receipts = (data.payments || []).filter((item) => item.currency === currency && isWithinReportPeriod(item, startDate, endDate)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const expenses = (data.expenses || []).filter((item) => item.currency === currency && isWithinReportPeriod(item, startDate, endDate)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const supplierPayments = (data.supplierPayments || []).filter((item) => item.status !== "reversed" && item.currency === currency && isWithinReportPeriod(item, startDate, endDate)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    return { currency, receipts, expenses: expenses + supplierPayments };
  }) : [];
  $("managementForm").classList.remove("hidden");
  $("managementForm").dataset.recordId = "";
  $("managementForm").innerHTML = `
    <label class="text-xs text-slate-300">Du<input name="reportStart" type="date" value="${escapeHtml(startDate)}" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"></label>
    <label class="text-xs text-slate-300">Au<input name="reportEnd" type="date" value="${escapeHtml(endDate)}" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"></label>
    <button type="button" data-run-management-report class="justify-self-start rounded-full bg-brandOrange px-5 py-3 text-xs font-bold hover:bg-brandOrangeHover">Actualiser la période</button>`;
  $("managementTableHead").innerHTML = '<tr><th class="p-3">Indicateur</th><th class="p-3">Valeur</th></tr>';
  $("managementTableBody").innerHTML = [
    ...counts.map(([label, value]) => `<tr><td class="p-3">${escapeHtml(label)}</td><td class="p-3 font-bold">${escapeHtml(value)}</td></tr>`),
    ...amounts.map((item) => `<tr><td class="p-3">${visibleNames.includes("expenses") ? "Paiements clients / dépenses et paiements fournisseurs" : "Paiements clients / fournisseurs"} (${item.currency})</td><td class="p-3 font-bold">${escapeHtml(currencyValue(item.receipts, item.currency))} / ${escapeHtml(currencyValue(item.expenses, item.currency))}</td></tr>`),
    ...(overdueInvoices.length || overdueProjects.length || overdueTasks.length || pendingQuotes.length || lowStock.length
      ? ['<tr><th colspan="2" class="bg-slate-800 p-3 text-left">Alertes</th></tr>'] : []),
    ...lowStock.map((product) => `<tr><td class="p-3">Stock bas · ${escapeHtml(product.name)}</td><td class="p-3 font-bold">${escapeHtml(data.inventory.find((item) => item.id === product.id).quantity)} ${escapeHtml(product.unit)}</td></tr>`),
    ...overdueInvoices.map((invoice) => `<tr><td class="p-3">Facture en retard · ${escapeHtml(invoice.reference || invoice.id)}</td><td class="p-3">${escapeHtml(invoice.clientName || "Client")} · ${escapeHtml(invoice.dueDate)}</td></tr>`),
    ...overdueProjects.map((project) => `<tr><td class="p-3">Chantier en retard · ${escapeHtml(project.reference || project.id)}</td><td class="p-3">${escapeHtml(project.dueDate)}</td></tr>`),
    ...overdueTasks.map((task) => `<tr><td class="p-3">Tâche en retard · ${escapeHtml(task.title)}</td><td class="p-3">${escapeHtml(task.dueDate)}</td></tr>`),
    ...pendingQuotes.map((quote) => `<tr><td class="p-3">Devis à traiter · ${escapeHtml(quote.reference || quote.id)}</td><td class="p-3">${escapeHtml(quote.clientName || "Client")} · ${escapeHtml(quote.status)}</td></tr>`),
  ].join("");
  showStatus(`Période du ${startDate} au ${endDate} · Synthèse des 500 enregistrements les plus récents par rubrique. Les montants ne représentent pas un bénéfice comptable.`);
}

async function submitManagementForm(event) {
  event.preventDefault();
  const config = modules[activeModule];
  const button = $("managementForm").querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const record = collectFormData(config);
    const recordId = $("managementForm").dataset.recordId;
    if (activeModule === "users" && !recordId) {
      if (navigator.onLine === false) throw new Error("La création d’un compte collaborateur nécessite une connexion Internet.");
      const createdAccount = await createStaffAccount(record);
      $("managementForm").reset();
      renderForm();
      await loadReferenceData();
      await loadModule();
      showStatus(`Compte créé pour ${createdAccount.email}. Transmettez le mot de passe provisoire au collaborateur; il devra le changer à sa première connexion.`);
    } else if (activeModule === "sales" && !recordId) await createSale(record);
    else if (activeModule === "payments" && !recordId) await recordPayment(record);
    else if (activeModule === "supplierPayments" && !recordId) await recordSupplierPayment(record);
    else await saveStandardRecord(record, recordId);
    if (!(activeModule === "users" && !recordId)) {
      await loadReferenceData();
      renderForm();
      await loadModule();
      showStatus("Enregistrement effectué.");
    }
  } catch (error) {
    showStatus(error.message || "Impossible d’enregistrer ces données.", true);
  } finally {
    button.disabled = false;
  }
}

async function editRecord(id) {
  if (!(modulesByRole[currentRole] || []).includes(activeModule)) throw new Error("Vous n’avez pas accès à cette rubrique.");
  if (activeModule === "users" && currentRole !== "admin") throw new Error("Seul l’administrateur peut modifier les collaborateurs.");
  const snapshot = await getDoc(doc(database, modules[activeModule].collection, id));
  if (!snapshot.exists()) throw new Error("Enregistrement introuvable.");
  const record = { id, ...snapshot.data() };
  if (activeModule === "purchases" && (
    !["admin", "manager"].includes(currentRole) ||
    record.status !== "draft" ||
    Number(record.paidAmount || 0) > 0
  )) throw new Error("Seul un achat brouillon sans paiement peut être modifié.");
  if (activeModule === "users") record.uid = id;
  renderForm(record);
  window.scrollTo({ top: $("managementForm").getBoundingClientRect().top + window.scrollY - 100, behavior: "smooth" });
}

async function setStaffActive(uid, active) {
  if (currentRole !== "admin") throw new Error("Seul l’administrateur peut gérer les accès des collaborateurs.");
  if (uid === currentUser.uid && !active) throw new Error("Vous ne pouvez pas suspendre votre propre compte.");
  const profileRef = doc(database, "userProfiles", uid);
  await runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(profileRef);
    if (!snapshot.exists()) throw new Error("Profil collaborateur introuvable.");
    transaction.update(profileRef, { active, updatedAt: serverTimestamp(), updatedBy: currentUser.uid });
    await logAction(transaction, active ? "activate" : "suspend", "userProfiles", uid, `Compte collaborateur ${active ? "réactivé" : "suspendu"}`);
  });
}

async function cancelPurchase(purchaseId, reason) {
  if (!["admin", "manager"].includes(currentRole)) throw new Error("Vous n’êtes pas autorisé à annuler cet achat.");
  if (!reason) throw new Error("Indiquez le motif de l’annulation.");
  const purchaseRef = doc(database, "purchases", purchaseId);
  await runTransaction(database, async (transaction) => {
    const snapshot = await transaction.get(purchaseRef);
    if (!snapshot.exists()) throw new Error("Achat fournisseur introuvable.");
    const purchase = snapshot.data();
    if (purchase.status !== "draft") throw new Error("Seul un achat brouillon peut être annulé.");
    if (Number(purchase.paidAmount || 0) > 0) throw new Error("Un achat déjà payé ne peut pas être annulé sans régulariser son paiement.");
    transaction.update(purchaseRef, {
      status: "cancelled", cancellationReason: reason, cancelledAt: serverTimestamp(),
      cancelledBy: currentUser.uid, updatedAt: serverTimestamp()
    });
    await logAction(transaction, "cancel", "purchases", purchaseId, `Annulation de l’achat ${purchase.reference || purchaseId}`);
  });
}

async function reverseSupplierPayment(paymentId, reason) {
  if (!["admin", "manager"].includes(currentRole)) throw new Error("Vous n’êtes pas autorisé à annuler ce paiement.");
  if (!reason) throw new Error("Indiquez le motif de l’annulation.");
  const paymentRef = doc(database, "supplierPayments", paymentId);
  await runTransaction(database, async (transaction) => {
    const paymentSnapshot = await transaction.get(paymentRef);
    if (!paymentSnapshot.exists()) throw new Error("Paiement fournisseur introuvable.");
    const payment = paymentSnapshot.data();
    if (payment.status === "reversed") throw new Error("Ce paiement a déjà été annulé.");
    const purchaseRef = doc(database, "purchases", payment.purchaseId);
    const purchaseSnapshot = await transaction.get(purchaseRef);
    if (!purchaseSnapshot.exists()) throw new Error("Achat fournisseur associé introuvable.");
    const purchase = purchaseSnapshot.data();
    const amount = Number(payment.amount);
    const paidAmount = Number(purchase.paidAmount || 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > paidAmount) {
      throw new Error("Le montant du paiement ne correspond plus au total payé de l’achat.");
    }
    const updatedPaid = Math.round((paidAmount - amount) * 100) / 100;
    const balance = Math.max(0, Math.round((Number(purchase.total || 0) - updatedPaid) * 100) / 100);
    transaction.update(paymentRef, {
      status: "reversed", reversalReason: reason, reversedAt: serverTimestamp(),
      reversedBy: currentUser.uid
    });
    transaction.update(purchaseRef, {
      paidAmount: updatedPaid, balance,
      paymentStatus: balance === 0 ? "paid" : updatedPaid > 0 ? "partial" : "unpaid",
      updatedAt: serverTimestamp()
    });
    await logAction(transaction, "reverse_payment", "supplierPayments", paymentId, `Annulation du paiement fournisseur de ${amount}`);
  });
}

async function cancelSale(saleId, reason) {
  if (!["admin", "manager"].includes(currentRole)) throw new Error("Vous n’êtes pas autorisé à annuler cette vente.");
  if (!reason) throw new Error("Indiquez le motif de l’annulation.");
  const saleRef = doc(database, "sales", saleId);
  const invoiceQuery = query(collection(database, "invoices"), where("saleId", "==", saleId), limit(1));
  const invoiceResults = await getDocs(invoiceQuery);
  const invoiceDoc = invoiceResults.docs[0];
  if (!invoiceDoc) throw new Error("Facture associée à la vente introuvable.");
  const invoiceRef = doc(database, "invoices", invoiceDoc.id);
  const invoicePayments = await getDocs(query(collection(database, "payments"), where("invoiceId", "==", invoiceDoc.id), limit(500)));
  const invoiceData = invoiceDoc.data();
  if (
    Number(invoiceData.paidAmount || 0) > 0 ||
    Number(invoiceData.balance ?? invoiceData.total) < Number(invoiceData.total) ||
    invoicePayments.docs.length
  ) {
    throw new Error("Cette vente comporte des paiements et ne peut pas être annulée ici. Traitez tout remboursement selon votre procédure comptable.");
  }
  await runTransaction(database, async (transaction) => {
    const [saleSnapshot, currentInvoice] = await Promise.all([
      transaction.get(saleRef), transaction.get(invoiceRef)
    ]);
    if (!saleSnapshot.exists() || !currentInvoice.exists()) throw new Error("Vente ou facture introuvable.");
    const sale = saleSnapshot.data();
    const invoice = currentInvoice.data();
    if (sale.status === "cancelled" || invoice.status === "cancelled") throw new Error("Cette vente a déjà été annulée.");
    if (
      Number(invoice.paidAmount || 0) > 0 ||
      Number(invoice.balance ?? invoice.total) < Number(invoice.total) ||
      Number(sale.paidAmount || 0) > 0 ||
      ["paid", "partial"].includes(sale.status)
    ) {
      throw new Error("La facture a changé ou comporte des paiements. Actualisez et traitez tout remboursement selon votre procédure comptable.");
    }
    if (!Array.isArray(sale.lines) || !sale.lines.length) throw new Error("Les articles de cette vente sont introuvables.");
    const quantities = new Map();
    for (const line of sale.lines) {
      const quantity = Number(line.quantity);
      if (!line.productId || !Number.isFinite(quantity) || quantity <= 0) throw new Error("Les lignes de vente contiennent une quantité invalide.");
      quantities.set(line.productId, (quantities.get(line.productId) || 0) + quantity);
    }
    const items = [...quantities].map(([productId, quantity]) => ({
      productId, quantity,
      productRef: doc(database, "products", productId),
      stockRef: doc(database, "inventory", productId),
      movementRef: doc(collection(database, "movements"))
    }));
    const snapshots = await Promise.all(items.map(async (item) => ({
      ...item,
      product: await transaction.get(item.productRef),
      stock: await transaction.get(item.stockRef)
    })));
    for (const item of snapshots) {
      if (!item.product.exists()) throw new Error("Un produit de cette vente n’existe plus.");
      const before = item.stock.exists() ? Number(item.stock.data().quantity) : 0;
      const after = before + item.quantity;
      const stockData = { quantity: after, lastMovementId: item.movementRef.id, updatedAt: serverTimestamp() };
      if (item.stock.exists()) transaction.update(item.stockRef, stockData);
      else transaction.set(item.stockRef, stockData);
      transaction.set(item.movementRef, {
        productId: item.productId, productName: item.product.data().name,
        type: "sale_cancellation", quantity: item.quantity, unit: item.product.data().unit || "",
        stockBefore: before, stockAfter: after, saleId,
        note: `Annulation de la vente ${sale.reference || saleId}: ${reason}`,
        createdBy: currentUser.uid, createdAt: serverTimestamp()
      });
    }
    transaction.update(saleRef, {
      status: "cancelled", balance: 0, cancellationReason: reason,
      cancelledAt: serverTimestamp(), cancelledBy: currentUser.uid, updatedAt: serverTimestamp()
    });
    transaction.update(invoiceRef, {
      status: "cancelled", balance: 0, cancellationReason: reason,
      cancelledAt: serverTimestamp(), cancelledBy: currentUser.uid, updatedAt: serverTimestamp()
    });
    await logAction(transaction, "cancel", "sales", saleId, `Annulation de la vente ${sale.reference || saleId}`);
  });
}

async function handleTableAction(event) {
  const button = event.target.closest("button");
  if (!button) return;
  try {
    if (button.dataset.viewRecord) {
      const record = currentModuleRecords.find((item) => item.id === button.dataset.viewRecord);
      if (!record) throw new Error("Enregistrement introuvable.");
      openRecordDetails(record);
    } else if (button.dataset.editRecord) {
      await editRecord(button.dataset.editRecord);
    } else if (button.dataset.toggleStaff) {
      const uid = button.dataset.toggleStaff;
      const activating = button.dataset.active === "false";
      await setStaffActive(uid, activating);
      await loadModule();
      showStatus(activating ? "Accès du collaborateur réactivé." : "Accès du collaborateur suspendu.");
    } else if (button.dataset.cancelPurchase) {
      const purchaseId = button.dataset.cancelPurchase;
      openManagementAction({
        title: "Annuler l’achat brouillon",
        description: "L’achat restera dans l’historique avec son motif d’annulation. Aucun stock n’a encore été ajouté.",
        fields: '<label class="text-xs text-slate-300 sm:col-span-2">Motif de l’annulation<textarea name="reason" maxlength="500" required rows="3" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"></textarea></label>',
        submitLabel: "Annuler l’achat",
        onSubmit: async (values) => {
          await cancelPurchase(purchaseId, String(values.get("reason") || "").trim());
          await loadModule();
          showStatus("Achat annulé et conservé dans l’historique.");
        }
      });
    } else if (button.dataset.reverseSupplierPayment) {
      const paymentId = button.dataset.reverseSupplierPayment;
      openManagementAction({
        title: "Annuler le paiement fournisseur",
        description: "Le paiement restera dans l’historique et le solde de l’achat sera recalculé.",
        fields: '<label class="text-xs text-slate-300 sm:col-span-2">Motif de l’annulation<textarea name="reason" maxlength="500" required rows="3" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"></textarea></label>',
        submitLabel: "Annuler le paiement",
        onSubmit: async (values) => {
          await reverseSupplierPayment(paymentId, String(values.get("reason") || "").trim());
          await loadReferenceData();
          await loadModule();
          showStatus("Paiement annulé et solde fournisseur recalculé.");
        }
      });
    } else if (button.dataset.cancelSale) {
      const saleId = button.dataset.cancelSale;
      openManagementAction({
        title: "Annuler la vente",
        description: "Le stock sera rétabli avec un mouvement d’annulation. Les ventes avec paiements sont bloquées ici pour préserver leur trace financière.",
        fields: '<label class="text-xs text-slate-300 sm:col-span-2">Motif de l’annulation<textarea name="reason" maxlength="500" required rows="3" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"></textarea></label>',
        submitLabel: "Annuler la vente",
        onSubmit: async (values) => {
          await cancelSale(saleId, String(values.get("reason") || "").trim());
          await loadReferenceData();
          await loadModule();
          showStatus("Vente annulée et stock rétabli dans l’historique.");
        }
      });
    } else if (button.dataset.convertQuote) {
      await convertQuote(button.dataset.convertQuote);
      await loadReferenceData();
      await loadModule();
      showStatus("Le devis accepté a été converti en chantier.");
    } else if (button.dataset.quoteStatus) {
      await updateQuoteStatus(button.dataset.recordId, button.dataset.quoteStatus);
      await loadModule();
      showStatus(button.dataset.quoteStatus === "accepted" ? "Devis accepté." : "Devis refusé.");
    } else if (button.dataset.receivePurchase) {
      const purchaseId = button.dataset.receivePurchase;
      openManagementAction({
        title: "Confirmer la réception",
        description: "La réception augmentera le stock et enregistrera les mouvements. Cette opération ne peut pas être annulée.",
        submitLabel: "Confirmer la réception",
        onSubmit: async () => {
          await receivePurchase(purchaseId);
          await loadModule();
          showStatus("Réception confirmée et mouvements de stock enregistrés.");
        }
      });
    } else if (button.dataset.projectMaterials) {
      const projectId = button.dataset.projectMaterials;
      const project = (referenceData.projects || []).find((item) => item.id === projectId);
      const products = referenceData.products || [];
      if (!project) throw new Error("Chantier introuvable.");
      if (!products.length) throw new Error("Ajoutez d’abord des produits au catalogue.");
      const productOptions = products.map((product) =>
        `<option value="${escapeHtml(product.id)}">${escapeHtml(product.name)} (${escapeHtml(product.unit || "unité")})</option>`
      ).join("");
      const operationId = crypto.randomUUID();
      openManagementAction({
        title: "Sortie de matériaux",
        description: `Enregistrer les matériaux utilisés pour ${project.reference || "ce chantier"}. Le stock disponible sera vérifié avant validation.`,
        fields: `
          <label class="text-xs text-slate-300">Produit<select name="productId" required class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"><option value="">— Sélectionner —</option>${productOptions}</select></label>
          <label class="text-xs text-slate-300">Quantité<input name="quantity" type="number" min="0.01" step="0.01" required class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"></label>
          <label class="text-xs text-slate-300 sm:col-span-2">Motif ou précision<textarea name="note" maxlength="500" rows="2" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"></textarea></label>
        `,
        submitLabel: "Enregistrer la sortie",
        onSubmit: async (values) => {
          await recordProjectMaterial(
            projectId,
            String(values.get("productId") || ""),
            Number(values.get("quantity")),
            String(values.get("note") || "").trim(),
            operationId
          );
          await loadModule();
          showStatus("Sortie de matériaux enregistrée dans le journal.");
        }
      });
    } else if (button.hasAttribute("data-cancel-edit")) {
      renderForm();
    }
  } catch (error) {
    showStatus(error.message || "Cette opération n’a pas pu être effectuée.", true);
  }
}

export async function initializeManagement(db, user, role = "admin") {
  database = db;
  currentUser = user;
  currentRole = role;
  const allowedModules = modulesByRole[currentRole] || [];
  if (!allowedModules.length) {
    $("managementModules").replaceChildren();
    $("managementTableBody").replaceChildren();
    $("managementTableHead").replaceChildren();
    $("managementForm").replaceChildren();
    $("managementStatus").textContent = "";
    return;
  }
  activeModule = allowedModules[0];
  referenceData = {};
  $("managementTableBody").replaceChildren();
  $("managementTableHead").replaceChildren();
  $("managementForm").replaceChildren();
  $("managementStatus").textContent = "";
  if (initialized) {
    try {
      await loadReferenceData();
      renderModuleNav();
      await loadModule();
    } catch (error) {
      showStatus(`Impossible d’initialiser les modules de gestion : ${error.message}`, true);
    }
    return;
  }
  initialized = true;
  $("managementForm").addEventListener("submit", submitManagementForm);
  $("managementModules").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-management-module]");
    if (!button || !(modulesByRole[currentRole] || []).includes(button.dataset.managementModule)) return;
    activeModule = button.dataset.managementModule;
    try {
      await loadModule();
    } catch (error) {
      showStatus(error.message || "Impossible de charger ce module.", true);
    }
  });
  $("managementForm").addEventListener("click", (event) => {
    if (event.target.closest("[data-run-management-report]")) {
      const values = new FormData($("managementForm"));
      const startDate = String(values.get("reportStart") || "");
      const endDate = String(values.get("reportEnd") || "");
      if (!startDate || !endDate || startDate > endDate) {
        showStatus("Choisissez une période valide, avec une date de début antérieure à la date de fin.", true);
        return;
      }
      renderReports(startDate, endDate).catch((error) =>
        showStatus(`Impossible de calculer ce rapport : ${error.message}`, true)
      );
    }
    if (event.target.closest("[data-cancel-edit]")) renderForm();
    if (event.target.closest("[data-add-line]")) {
      const editor = event.target.closest("[data-lines-editor]");
      editor.querySelector("[data-line-rows]").insertAdjacentHTML("beforeend", lineRow(editor.dataset.lineKind));
    }
    if (event.target.closest("[data-remove-line]")) {
      const rows = event.target.closest("[data-lines-editor]").querySelectorAll("[data-line-row]");
      if (rows.length > 1) event.target.closest("[data-line-row]").remove();
    }
  });
  $("managementForm").addEventListener("change", (event) => {
    if (activeModule !== "sales") return;
    const productSelect = event.target.closest("[data-line-product]");
    const saleTypeChanged = event.target.name === "saleType";
    if (!productSelect && !saleTypeChanged) return;
    const rows = saleTypeChanged
      ? [...$("managementForm").querySelectorAll("[data-line-row]")]
      : [productSelect.closest("[data-line-row]")];
    const saleType = String(new FormData($("managementForm")).get("saleType") || "retail");
    rows.forEach((row) => {
      const productId = row.querySelector("[data-line-product]").value;
      const product = (referenceData.products || []).find((item) => item.id === productId);
      const price = saleType === "wholesale"
        ? product?.wholesalePrice
        : (product?.retailPrice ?? product?.price);
      row.querySelector("[data-line-price]").value = price == null ? "" : price;
    });
  });
  $("managementActionForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!pendingManagementAction) return;
    const form = event.currentTarget;
    const submitButton = $("submitManagementAction");
    const dismissButtons = [$("cancelManagementAction"), $("closeManagementAction")];
    submitButton.disabled = true;
    dismissButtons.forEach((button) => { button.disabled = true; });
    $("managementActionStatus").classList.remove("text-red-300");
    $("managementActionStatus").classList.add("text-slate-300");
    $("managementActionStatus").textContent = "Enregistrement en cours…";
    try {
      await pendingManagementAction(new FormData(form));
      closeManagementAction();
    } catch (error) {
      $("managementActionStatus").classList.add("text-red-300");
      $("managementActionStatus").classList.remove("text-slate-300");
      $("managementActionStatus").textContent = error.message || "Impossible d’effectuer cette opération.";
    } finally {
      submitButton.disabled = false;
      dismissButtons.forEach((button) => { button.disabled = false; });
    }
  });
  $("cancelManagementAction").addEventListener("click", closeManagementAction);
  $("closeManagementAction").addEventListener("click", closeManagementAction);
  $("managementActionModal").addEventListener("click", (event) => {
    if (event.target === $("managementActionModal") && !$("submitManagementAction").disabled) {
      closeManagementAction();
    }
  });
  $("closeManagementRecord").addEventListener("click", closeRecordDetails);
  $("managementRecordModal").addEventListener("click", (event) => {
    if (event.target === $("managementRecordModal")) closeRecordDetails();
  });
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      !$("managementRecordModal").classList.contains("hidden")
    ) {
      closeRecordDetails();
    } else if (
      event.key === "Escape" &&
      !$("managementActionModal").classList.contains("hidden") &&
      !$("submitManagementAction").disabled
    ) {
      closeManagementAction();
    }
  });
  $("managementTableBody").addEventListener("click", handleTableAction);
  $("managementPrintBtn").addEventListener("click", () => window.print());
  try {
    await loadReferenceData();
    renderModuleNav();
    await loadModule();
  } catch (error) {
    showStatus(`Impossible d’initialiser les modules de gestion : ${error.message}`, true);
  }
}
