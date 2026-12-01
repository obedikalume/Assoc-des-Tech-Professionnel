import {
  addDoc, collection, configured, deleteDoc, deleteObject, deleteProfileImage, doc, getAuth, getDocs,
  getDoc, getDownloadURL, getStorage, limit, onAuthStateChanged, orderBy, query,
  ref, runTransaction, sendPasswordResetEmail, serverTimestamp,
  registerPublicVisitor, signInWithEmailAndPassword, signOut, supabaseClient, Timestamp, updateDoc,
  updatePassword, uploadBytes, uploadProfileImage, getProfileImageURL, verifyCurrentPassword,
  where, writeBatch, setDoc, discardOfflineConflict, getOfflineQueueState,
  setOfflineUser, syncOfflineChanges
} from "./supabase-client.js?v=6";
import { showToast } from "./notifications.js";

const $ = (id) => document.getElementById(id);
const VISITOR_ONBOARDING_KEY = "atp-visitor-onboarding-v1";
const ADMIN_ACCOUNT_KEY = "atp-admin-account-v1";
const HERO_DB_NAME = "atp-demo-site";
const HERO_STORE_NAME = "hero-uploads";
const DEMO_STORE_NAME = "demo-records";
const MAX_HERO_SLIDES = 6;
const adminRoleLabels = {
  admin: "Administrateur",
  manager: "Gérant",
  secretary: "Secrétaire"
};
const adminTabsByRole = {
  admin: ["dashboard", "accueil", "services", "realisations", "actualites", "boutique"],
  manager: ["dashboard", "boutique"],
  secretary: ["dashboard", "boutique"]
};
const shopTabsByRole = {
  admin: ["catalogue", "stock", "rapport", "historique", "dettes", "operations"],
  manager: ["catalogue", "stock", "rapport", "historique", "dettes", "operations"],
  secretary: ["catalogue", "stock", "rapport", "historique", "dettes", "operations"]
};
const serviceCategories = [
  "Construction", "Rénovation", "Finitions", "Matériaux", "Carrelage", "Gyproc",
  "Peinture", "Vitrerie", "Menuiserie", "Aménagement extérieur"
];
const starterServices = [
  { name: "Construction", description: "Conception et exécution de structures, fondations et bâtiments durables." },
  { name: "Rénovation", description: "Modernisation des espaces existants avec finition soignée et travaux précis." },
  { name: "Finitions", description: "Carrelage, peinture, placo, mastique, vitrages et finitions intérieures." },
  { name: "Matériaux", description: "Vente de matériaux de qualité pour les projets de construction et de finition." }
];
const starterCategories = [
  "Ciment", "Briques et blocs", "Fer à béton", "Tuff et agrégats",
  "Carrelage", "Peinture", "Gyproc et plafonds", "Vitrerie",
  "Menuiserie", "Outillage", "Autres matériaux"
];
const demoCategories = [
  { id: "demo-ciment", name: "Ciment" },
  { id: "demo-briques", name: "Briques et blocs" },
  { id: "demo-fer", name: "Fer à béton" },
  { id: "demo-carrelage", name: "Carrelage" },
  { id: "demo-peinture", name: "Peinture" }
];
const demoProducts = [
  { id: "demo-ciment", name: "Ciment", description: "Sacs de ciment pour vos travaux de maçonnerie et de construction.", categoryId: "demo-ciment", imageUrl: "images/materiau-ciment.svg", unit: "sac" },
  { id: "demo-briques", name: "Briques de construction", description: "Briques et blocs pour monter des murs solides et durables.", categoryId: "demo-briques", imageUrl: "images/materiau-briques.svg", unit: "pièce" },
  { id: "demo-fer", name: "Fer à béton", description: "Barres d’armature pour le renforcement de vos ouvrages en béton.", categoryId: "demo-fer", imageUrl: "images/materiau-fer.svg", unit: "barre" },
  { id: "demo-carrelage", name: "Carrelage", description: "Carreaux pour les sols et les murs de vos espaces intérieurs.", categoryId: "demo-carrelage", imageUrl: "images/materiau-carrelage.svg", unit: "carton" },
  { id: "demo-peinture", name: "Peinture", description: "Peinture pour apporter une finition soignée à vos murs.", categoryId: "demo-peinture", imageUrl: "images/materiau-peinture.svg", unit: "seau" }
];
const starterImages = [
  { category: "Construction", label: "Projet de construction", src: "images/hero.jpg" },
  { category: "Construction", label: "Réalisation ATP", src: "images/hero1.jpg" },
  { category: "Construction", label: "Travaux de chantier", src: "images/hero2.jpg" },
  { category: "Rénovation", label: "Rénovation de bâtiment", src: "images/project-modern.jpg" },
  { category: "Rénovation", label: "Projet d’extension", src: "images/project-extension.jpg" },
  { category: "Finitions", label: "Finition intérieure", src: "images/project-kitchen.jpg" },
  { category: "Finitions", label: "Travail de finition", src: "images/contact-worker.jpg" },
  { category: "Peinture", label: "Travaux de peinture", src: "images/hero3.jpg" }
];
const inventoryTypes = {
  entry: "Entrée de stock",
  sale: "Vente",
  sale_cancellation: "Annulation de vente",
  credit: "Vente à crédit",
  correction: "Correction",
  project_issue: "Sortie chantier"
};
let auth;
let db;
let storage;
let activeAdmin = null;
let activeAdminProfile = null;
let adminProfilePreviewObjectUrl = null;
let requiredPasswordChangeEmail = "";
let categories = [];
let services = [];
let products = [];
let galleryImages = [];
let newsItems = [];
let selectedCategory = "all";
let heroSlides = [];
let heroIndex = 0;
let heroDatabasePromise;
let heroObjectUrls = [];
let demoObjectUrls = new Map();
let activeServiceImages = [];
let newsExpiryTimer;
let visitorOnboardingCompleted = hasCompletedVisitorOnboarding();

function hasCompletedVisitorOnboarding() {
  try {
    return localStorage.getItem(VISITOR_ONBOARDING_KEY) === "completed";
  } catch (error) {
    console.warn("Le navigateur ne permet pas de mémoriser la première visite.", error);
    return false;
  }
}

function rememberVisitorOnboarding() {
  visitorOnboardingCompleted = true;
  try {
    localStorage.setItem(VISITOR_ONBOARDING_KEY, "completed");
  } catch (error) {
    console.warn("La première visite ne pourra pas être mémorisée sur cet appareil.", error);
  }
}

function getRememberedAdminEmail() {
  try {
    return localStorage.getItem(ADMIN_ACCOUNT_KEY) || "";
  } catch (error) {
    console.warn("Le navigateur ne permet pas de mémoriser le compte administrateur.", error);
    return "";
  }
}

function rememberAdminEmail(email) {
  try {
    localStorage.setItem(ADMIN_ACCOUNT_KEY, email);
  } catch (error) {
    console.warn("Le compte administrateur ne pourra pas être mémorisé sur cet appareil.", error);
  }
}

function updateAdminLoginFields() {
  const rememberedEmail = configured ? getRememberedAdminEmail() : "";
  const emailField = $("adminEmailField");
  const emailInput = $("adminEmail");
  const rememberedAccount = $("adminRememberedAccount");
  const changeAccountButton = $("adminChangeAccountBtn");

  if (rememberedEmail) {
    emailInput.value = rememberedEmail;
    emailInput.required = false;
    emailField.classList.add("hidden");
    rememberedAccount.textContent = `Connexion en tant qu’administrateur : ${rememberedEmail}`;
    rememberedAccount.classList.remove("hidden");
    changeAccountButton.classList.remove("hidden");
    $("adminLoginBtn").textContent = "Se connecter en tant qu’administrateur";
    return;
  }

  emailInput.required = Boolean(configured);
  emailField.classList.toggle("hidden", !configured);
  rememberedAccount.classList.add("hidden");
  changeAccountButton.classList.add("hidden");
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function defaultHeroSlides() {
  return [
    { id: "default-hero", src: "images/hero.jpg", description: "ATP, votre partenaire pour des projets de construction solides à Bukavu.", isDefault: true },
    { id: "default-hero-1", src: "images/hero1.jpg", description: "Des techniciens professionnels au service de vos chantiers.", isDefault: true },
    { id: "default-hero-2", src: "images/hero2.jpg", description: "Des solutions de construction adaptées à vos besoins.", isDefault: true },
    { id: "default-hero-3", src: "images/hero3.jpg", description: "La qualité et le savoir-faire au cœur de chaque réalisation ATP.", isDefault: true }
  ];
}

function openHeroDatabase() {
  if (heroDatabasePromise) return heroDatabasePromise;
  heroDatabasePromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Le navigateur ne permet pas de stocker les images pour les tests."));
      return;
    }
    const request = indexedDB.open(HERO_DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(HERO_STORE_NAME)) {
        request.result.createObjectStore(HERO_STORE_NAME, { keyPath: "id" });
      }
      if (!request.result.objectStoreNames.contains(DEMO_STORE_NAME)) {
        request.result.createObjectStore(DEMO_STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Impossible d’ouvrir le stockage local des images."));
  });
  return heroDatabasePromise;
}

function getDemoRecords(collectionName) {
  return openHeroDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(DEMO_STORE_NAME, "readonly");
    const request = transaction.objectStore(DEMO_STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result
      .filter((record) => record.collection === collectionName)
      .map(({ collection: _collection, key: _key, ...record }) => record));
    request.onerror = () => reject(request.error || new Error(`Impossible de lire les données locales : ${collectionName}.`));
  }));
}

function saveDemoRecord(collectionName, record) {
  return openHeroDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(DEMO_STORE_NAME, "readwrite");
    transaction.objectStore(DEMO_STORE_NAME).put({
      ...record,
      collection: collectionName,
      key: `${collectionName}/${record.id}`
    });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Impossible d’enregistrer ces données dans le navigateur."));
    transaction.onabort = () => reject(transaction.error || new Error("L’enregistrement local a été annulé."));
  }));
}

function deleteDemoRecord(collectionName, id) {
  return openHeroDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(DEMO_STORE_NAME, "readwrite");
    transaction.objectStore(DEMO_STORE_NAME).delete(`${collectionName}/${id}`);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Impossible de supprimer ces données locales."));
    transaction.onabort = () => reject(transaction.error || new Error("La suppression locale a été annulée."));
  }));
}

function demoImageUrl(record) {
  if (!record.image) return record.imageUrl || "";
  if (!demoObjectUrls.has(record.id)) {
    demoObjectUrls.set(record.id, URL.createObjectURL(record.image));
  }
  return demoObjectUrls.get(record.id);
}

function refreshDemoImageUrl(record) {
  const previousUrl = demoObjectUrls.get(record.id);
  if (previousUrl) URL.revokeObjectURL(previousUrl);
  demoObjectUrls.delete(record.id);
  return demoImageUrl(record);
}

async function initializeLocalDemoData() {
  const [storedCategories, storedProducts] = await Promise.all([
    getDemoRecords("categories"),
    getDemoRecords("products")
  ]);
  if (!storedCategories.length) {
    await Promise.all(demoCategories.map((category) => saveDemoRecord("categories", category)));
  }
  if (!storedProducts.length) {
    await Promise.all(demoProducts.map((product) => saveDemoRecord("products", {
      ...product,
      price: null,
      retailPrice: null,
      wholesalePrice: null,
      currency: "USD",
      active: true,
      createdAt: new Date()
    })));
    await Promise.all(demoProducts.map((product) => saveDemoRecord("inventory", {
      id: product.id,
      quantity: 0,
      updatedAt: new Date()
    })));
  }
  await loadLocalPublicContent();
}

async function loadLocalPublicContent() {
  await Promise.all([loadCategories(), loadServices(), loadGallery(), loadNews()]);
  await loadProducts();
}

async function getHeroUploads() {
  if (configured) {
    const snapshot = await getDocs(query(collection(db, "heroSlides"), orderBy("createdAt", "asc")));
    return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  }
  const database = await openHeroDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(HERO_STORE_NAME, "readonly");
    const request = transaction.objectStore(HERO_STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result.sort((left, right) => left.createdAt - right.createdAt));
    request.onerror = () => reject(request.error || new Error("Impossible de lire les images enregistrées."));
  });
}

async function saveHeroUpload(slide) {
  if (configured) {
    const reference = doc(db, "heroSlides", slide.id);
    const previousSnapshot = slide.isExisting ? await getDoc(reference) : null;
    const previous = previousSnapshot?.exists() ? previousSnapshot.data() : null;
    const image = await uploadImage("hero", slide.image, `${slide.id}-${crypto.randomUUID()}`);
    try {
      await setDoc(reference, {
        description: slide.description,
        imageUrl: image.imageUrl,
        imagePath: image.imagePath,
        createdAt: previous?.createdAt || serverTimestamp()
      });
    } catch (error) {
      try {
        await deleteObject(ref(storage, image.imagePath));
      } catch (cleanupError) {
        console.error("Impossible de supprimer la nouvelle image après l’échec de son enregistrement.", cleanupError);
      }
      throw error;
    }
    let warning = "";
    if (previous?.imagePath) {
      try {
        await deleteObject(ref(storage, previous.imagePath));
      } catch (error) {
        console.error("La diapositive a été remplacée, mais l’ancienne image n’a pas pu être supprimée.", error);
        warning = "Image remplacée, mais le nettoyage de l’ancienne image a échoué.";
      }
    }
    return {
      id: slide.id,
      description: slide.description,
      imageUrl: image.imageUrl,
      imagePath: image.imagePath,
      createdAt: previous?.createdAt || serverTimestamp(),
      warning
    };
  }
  const database = await openHeroDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(HERO_STORE_NAME, "readwrite");
    transaction.objectStore(HERO_STORE_NAME).put(slide);
    transaction.oncomplete = () => resolve({ ...slide, warning: "" });
    transaction.onerror = () => reject(transaction.error || new Error("Impossible d’enregistrer cette image."));
    transaction.onabort = () => reject(transaction.error || new Error("L’enregistrement de cette image a été annulé."));
  });
}

async function deleteHeroUpload(id) {
  const isDefaultSlide = defaultHeroSlides().some((slide) => slide.id === id);
  if (configured) {
    const reference = doc(db, "heroSlides", id);
    const snapshot = await getDoc(reference);
    const storedSlide = snapshot.exists() ? snapshot.data() : null;
    if (isDefaultSlide) {
      await setDoc(reference, {
        deleted: true,
        createdAt: storedSlide?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      if (!storedSlide) return { warning: "" };
      await deleteDoc(reference);
    }
    if (storedSlide?.imagePath) {
      try {
        await deleteObject(ref(storage, storedSlide.imagePath));
      } catch (error) {
        console.error("L’image a été retirée du carrousel, mais le fichier stocké n’a pas pu être supprimé.", error);
        return { warning: "Image retirée du carrousel, mais le fichier stocké n’a pas pu être supprimé." };
      }
    }
    return { warning: "" };
  }
  const database = await openHeroDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(HERO_STORE_NAME, "readwrite");
    const store = transaction.objectStore(HERO_STORE_NAME);
    if (isDefaultSlide) store.put({ id, deleted: true, createdAt: Date.now() });
    else store.delete(id);
    transaction.oncomplete = () => resolve({ warning: "" });
    transaction.onerror = () => reject(transaction.error || new Error("Impossible de supprimer cette image."));
    transaction.onabort = () => reject(transaction.error || new Error("La suppression de cette image a été annulée."));
  });
}

function showHeroSlide(index) {
  if (!heroSlides.length) return;
  heroIndex = (index + heroSlides.length) % heroSlides.length;
  heroSlides.forEach((slide, position) => {
    const element = $("heroSlider").children[position];
    element.classList.toggle("active", position === heroIndex);
  });
  $("heroCaption").textContent = heroSlides[heroIndex].description;
}

async function loadHeroSlides() {
  heroObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  heroObjectUrls = [];
  const defaults = defaultHeroSlides();
  try {
    const uploads = await getHeroUploads();
    const toSlide = (item) => {
      const src = configured ? item.imageUrl : URL.createObjectURL(item.image);
      if (!configured) heroObjectUrls.push(src);
      return { id: item.id, src, description: item.description, isDefault: false };
    };
    const uploadedById = new Map(uploads.map((item) => [item.id, item]));
    const resolvedDefaults = defaults.filter((slide) => uploadedById.get(slide.id)?.deleted !== true).map((slide) => {
      const replacement = uploadedById.get(slide.id);
      const hasReplacementImage = configured ? replacement?.imageUrl : replacement?.image;
      return hasReplacementImage ? { ...slide, ...toSlide(replacement) } : slide;
    });
    const customSlides = uploads
      .filter((item) => !defaults.some((slide) => slide.id === item.id)
        && item.deleted !== true
        && (configured ? item.imageUrl : item.image))
      .map(toSlide)
      .slice(0, Math.max(0, MAX_HERO_SLIDES - resolvedDefaults.length));
    heroSlides = [...resolvedDefaults, ...customSlides];
    $("adminActionFeedback").textContent = "";
  } catch (error) {
    heroSlides = defaults;
    showAdminMessage(error.message || "Les images ne peuvent pas être chargées.", true);
  }
  renderHeroSlides();
}

function renderHeroSlides() {
  $("heroSlider").innerHTML = heroSlides.map((slide, position) => `
    <div class="hero-slide${position === 0 ? " active" : ""}" role="img" aria-label="${escapeHtml(slide.description)}" style="background: linear-gradient(to bottom, rgba(15,23,42,0.82), rgba(15,23,42,0.48)), url('${escapeHtml(slide.src)}') center/cover no-repeat;"></div>
  `).join("");
  if (!heroSlides.length) $("heroCaption").textContent = "";
  renderHeroImageTargets();
  renderHeroImageList();
  showHeroSlide(Math.min(heroIndex, heroSlides.length - 1));
  renderStats();
}

function renderHeroImageTargets() {
  const select = $("heroImageTarget");
  if (!select) return;
  const selectedId = select.value;
  const canAdd = heroSlides.length < MAX_HERO_SLIDES;
  select.innerHTML = `${canAdd ? '<option value="">Ajouter une nouvelle image</option>' : '<option value="">Limite de 6 images atteinte</option>'}${heroSlides.map((slide, index) => `
    <option value="${escapeHtml(slide.id)}">Remplacer la diapositive ${index + 1} · ${escapeHtml(slide.description)}</option>
  `).join("")}`;
  if (heroSlides.some((slide) => slide.id === selectedId)) {
    select.value = selectedId;
  } else {
    select.value = canAdd ? "" : heroSlides[0]?.id || "";
  }
  updateHeroLimitStatus();
}

function updateHeroLimitStatus() {
  const status = $("heroLimitStatus");
  const target = $("heroImageTarget");
  const submit = $("heroImageForm")?.querySelector('button[type="submit"]');
  const hasReplacement = Boolean(target?.value);
  if (status) {
    status.textContent = `${heroSlides.length}/${MAX_HERO_SLIDES} diapositives utilisées`;
  }
  if (submit) {
    submit.disabled = heroSlides.length >= MAX_HERO_SLIDES && !hasReplacement;
  }
}

async function renderHeroImageList() {
  const list = $("heroImageList");
  if (!list) return;
  list.innerHTML = heroSlides.map((slide, index) => `
    <article class="admin-media-card">
      <button type="button" class="admin-media-preview" data-admin-image-preview data-preview-src="${escapeHtml(slide.src)}" data-preview-title="Diapositive ${index + 1}" data-preview-caption="${escapeHtml(slide.description)}" aria-label="Agrandir l’image : ${escapeHtml(slide.description)}">
        <img src="${escapeHtml(slide.src)}" alt="${escapeHtml(slide.description)}" loading="lazy">
        <span><i class="fa-solid fa-magnifying-glass-plus" aria-hidden="true"></i>Agrandir</span>
      </button>
      <div class="admin-media-card-body">
        <div class="admin-media-card-meta"><span>${slide.isDefault ? "Image intégrée" : "Ajoutée par l’administration"}</span><strong>Diapositive ${index + 1}</strong></div>
        <p>${escapeHtml(slide.description)}</p>
        <button type="button" data-delete-hero="${escapeHtml(slide.id)}" aria-label="Supprimer ${escapeHtml(slide.description)} du carrousel" class="admin-media-danger"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>Retirer du carrousel</button>
      </div>
    </article>
  `).join("");
}

function openAdminImagePreview(src, title, caption) {
  if (!src) return;
  $("adminImagePreview").src = src;
  $("adminImagePreview").alt = title || "Aperçu de l’image";
  $("adminImagePreviewTitle").textContent = title || "Aperçu de l’image";
  $("adminImagePreviewCaption").textContent = caption || "";
  const modal = $("adminImagePreviewModal");
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
  $("closeAdminImagePreview").focus();
}

function closeAdminImagePreview() {
  const modal = $("adminImagePreviewModal");
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  $("adminImagePreview").removeAttribute("src");
}

function setStatus(id, message, isError = false) {
  const element = $(id);
  element.textContent = message;
  element.classList.toggle("text-red-400", isError);
  element.classList.toggle("text-slate-400", !isError && id !== "adminActionFeedback");
}

function showAdminMessage(message, isError = false) {
  showToast(message, isError);
}

async function updateOfflineSyncIndicator() {
  const indicator = $("offlineSyncIndicator");
  const message = $("offlineSyncMessage");
  const button = $("offlineSyncButton");
  const conflictButton = $("offlineConflictButton");
  try {
    const state = await getOfflineQueueState();
    const online = navigator.onLine !== false;
    indicator.classList.remove("hidden");
    if (state.conflicts) {
      const conflict = state.items.find((item) => item.state === "conflict");
      indicator.dataset.state = "conflict";
      message.textContent = `Synchronisation bloquée : ${conflict?.error || "conflit à examiner."}`;
      button.classList.add("hidden");
      conflictButton.classList.remove("hidden");
    } else if (!online) {
      indicator.dataset.state = "offline";
      message.textContent = state.pending
        ? `Hors ligne · ${state.pending} modification(s) en attente`
        : "Hors ligne · données en cache, certaines listes peuvent être partielles";
      button.classList.add("hidden");
      conflictButton.classList.add("hidden");
    } else if (state.pending) {
      indicator.dataset.state = "pending";
      message.textContent = `${state.pending} modification(s) à synchroniser`;
      button.classList.remove("hidden");
      conflictButton.classList.add("hidden");
    } else {
      indicator.classList.add("hidden");
      button.classList.add("hidden");
      conflictButton.classList.add("hidden");
      delete indicator.dataset.state;
    }
  } catch (error) {
    indicator.classList.remove("hidden");
    indicator.dataset.state = "conflict";
    message.textContent = `Cache hors ligne indisponible : ${error.message}`;
    button.classList.add("hidden");
    conflictButton.classList.add("hidden");
  }
}

async function openOfflineConflictReview() {
  const state = await getOfflineQueueState();
  const conflict = state.items.find((item) => item.state === "conflict");
  if (!conflict) throw new Error("Aucun conflit n’est à examiner.");
  $("offlineConflictMessage").textContent = conflict.error || "La version enregistrée sur le serveur a changé.";
  $("offlineConflictDetails").textContent = JSON.stringify(conflict.changes.map((change) => ({
    operation: change.action,
    collection: change.collection_name,
    recordId: change.record_id,
    data: change.data
  })), null, 2);
  $("discardOfflineConflict").dataset.conflictId = String(conflict.id);
  const modal = $("offlineConflictModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  $("closeOfflineConflict").focus();
}

function closeOfflineConflictReview() {
  const modal = $("offlineConflictModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  modal.setAttribute("aria-hidden", "true");
}

async function synchronizeOfflineChanges(showResult = true) {
  const button = $("offlineSyncButton");
  button.disabled = true;
  try {
    const before = await getOfflineQueueState();
    const after = await syncOfflineChanges();
    if (showResult && after.conflicts) {
      const conflict = after.items.find((item) => item.state === "conflict");
      showToast(conflict?.error || "Une modification doit être examinée avant la synchronisation.", true);
    } else if (showResult && before.pending && !after.pending) {
      showToast("Toutes les modifications en attente ont été synchronisées.");
    }
  } catch (error) {
    showToast(error.message || "Impossible de synchroniser les modifications.", true);
  } finally {
    button.disabled = false;
    await updateOfflineSyncIndicator();
  }
}

function setupOfflineSync() {
  $("offlineSyncButton").addEventListener("click", () => synchronizeOfflineChanges());
  $("offlineConflictButton").addEventListener("click", () => {
    openOfflineConflictReview().catch((error) => showToast(error.message, true));
  });
  $("closeOfflineConflict").addEventListener("click", closeOfflineConflictReview);
  $("closeOfflineConflictSecondary").addEventListener("click", closeOfflineConflictReview);
  $("offlineConflictModal").addEventListener("click", (event) => {
    if (event.target === $("offlineConflictModal") && !$("discardOfflineConflict").disabled) {
      closeOfflineConflictReview();
    }
  });
  $("discardOfflineConflict").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const conflictId = Number(button.dataset.conflictId);
    if (!Number.isInteger(conflictId)) return;
    button.disabled = true;
    try {
      await discardOfflineConflict(conflictId);
      closeOfflineConflictReview();
      showToast("Modification conflictuelle abandonnée. Les données serveur ont été rechargées.");
      if (navigator.onLine !== false) await synchronizeOfflineChanges(false);
    } catch (error) {
      showToast(error.message || "Impossible d’abandonner cette modification.", true);
    } finally {
      button.disabled = false;
      await updateOfflineSyncIndicator();
    }
  });
  window.addEventListener("online", () => synchronizeOfflineChanges(false));
  window.addEventListener("offline", () => updateOfflineSyncIndicator());
  window.addEventListener("atp:offline-queue-change", () => updateOfflineSyncIndicator());
  window.addEventListener("atp:offline-storage-error", (event) => {
    showToast(event.detail?.message || "Le cache local n’a pas pu être actualisé.", true);
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Impossible d’activer le cache de l’application.", error);
      showToast("Le cache de l’application hors ligne n’a pas pu être activé.", true);
    });
  }
  void updateOfflineSyncIndicator();
}

function formatPrice(price, currency) {
  const amount = new Intl.NumberFormat("fr-CD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(Number(price));
  return `${amount} ${currency}`;
}

function getRetailPrice(product) {
  return product.retailPrice ?? product.price;
}

function renderProductStockValue() {
  const quantity = Number($("productInitialStock").value);
  const price = Number($("productRetailPrice").value);
  const total = Number.isFinite(quantity) && Number.isFinite(price) ? quantity * price : 0;
  $("productStockValue").textContent = `Valeur du stock de départ : ${formatPrice(total, $("productCurrency").value)}`;
}

function toDate(value) {
  if (value && typeof value.toDate === "function") return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    if (Number.isFinite(date.getTime())) return date;
  }
  return null;
}

function newsExpiryDate(item) {
  const expiresAt = toDate(item.expiresAt);
  if (expiresAt) return expiresAt;
  const createdAt = toDate(item.createdAt);
  return createdAt ? new Date(createdAt.getTime() + 24 * 60 * 60 * 1000) : null;
}

function isNewsArchived(item, now = Date.now()) {
  const expiresAt = newsExpiryDate(item);
  return item.archived === true || Boolean(expiresAt && expiresAt.getTime() <= now);
}

function formattedDate(value, includeTime = false) {
  const date = toDate(value);
  if (!date) return "";
  const options = includeTime
    ? { hour: "2-digit", minute: "2-digit" }
    : { dateStyle: "medium" };
  return new Intl.DateTimeFormat("fr-CD", { ...options, timeZone: "Africa/Kinshasa" }).format(date);
}

function setSupabaseUnavailable() {
  categories = [];
  products = [];
  galleryImages = [];
  newsItems = [];
  selectedCategory = "all";
  renderCategoryFilters();
  renderProducts();
  setStatus("productsStatus", "Supabase est requis pour charger les produits et les catégories.");
  setStatus("galleryStatus", "Les réalisations ATP");
  setStatus("newsStatus", "Les actualités seront publiées ici.");
  renderGallery();
  renderStats();
}

function localRecordId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function renderStats() {
  $("statServiceCount").textContent = String(document.querySelectorAll("#serviceCardsGrid .service-card:not(.hidden)").length);
  $("statProductCount").textContent = String(products.filter((product) => product.active !== false).length);
  $("statProjectCount").textContent = String(starterImages.length + galleryImages.length);
}

function renderGallery() {
  const images = [...starterImages, ...galleryImages];
  const grouped = new Map();
  images.forEach((image) => {
    const category = image.category || "Réalisation";
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(image);
  });

  $("galleryGrid").innerHTML = [...grouped.entries()].map(([category, items]) => {
    const renderItems = () => items.map((image) => `
      <figure class="gallery-item overflow-hidden rounded-xl bg-slate-100">
        <img src="${escapeHtml(image.src)}" alt="${escapeHtml(image.label || category)}" loading="lazy" class="h-36 w-full object-cover">
        <figcaption class="px-3 py-2 text-[11px] text-slate-600">${escapeHtml(image.label || category)}</figcaption>
      </figure>
    `).join("");
    const duration = Math.min(50, Math.max(16, items.length * 4));
    return `
      <article class="overflow-hidden rounded-[1.75rem] border border-slate-100 bg-white shadow-sm">
        <div class="flex items-center justify-between px-5 pt-5">
          <h3 class="font-extrabold text-slate-900">${escapeHtml(category)}</h3>
          <i class="fa-solid fa-arrow-up-right-from-square text-xs text-brandOrange" aria-hidden="true"></i>
        </div>
        <div class="gallery-marquee mt-4 pb-5">
          <div class="gallery-marquee-track" style="--gallery-duration:${duration}s">
            <div class="gallery-marquee-group px-5">${renderItems()}</div>
            <div class="gallery-marquee-group px-5" aria-hidden="true">${renderItems()}</div>
          </div>
        </div>
      </article>
    `;
  }).join("");
  renderStats();
}

function renderCategoryFilters() {
  const names = ["Toutes les catégories", ...categories.map((category) => category.name)];
  $("productCategoryFilters").innerHTML = names.map((name, index) => {
    const id = index === 0 ? "all" : categories[index - 1].id;
    const active = selectedCategory === id;
    return `<button type="button" data-category-filter="${escapeHtml(id)}" class="shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition-colors ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-brandOrange"}">${escapeHtml(name)}</button>`;
  }).join("");
}

function productMatches(product, searchText) {
  const category = categories.find((item) => item.id === product.categoryId);
  const haystack = `${product.name} ${product.description || ""} ${category?.name || ""}`.toLocaleLowerCase("fr");
  return (selectedCategory === "all" || product.categoryId === selectedCategory)
    && haystack.includes(searchText);
}

function renderProducts() {
  const searchText = $("productSearch").value.trim().toLocaleLowerCase("fr");
  const visibleProducts = products
    .filter((product) => product.active !== false && productMatches(product, searchText))
    .sort((left, right) => left.name.localeCompare(right.name, "fr"));

  $("productsGrid").innerHTML = visibleProducts.length ? visibleProducts.map((product) => {
    const category = categories.find((item) => item.id === product.categoryId)?.name || "Matériaux";
    const retailPrice = getRetailPrice(product);
    const wholesalePrice = product.wholesalePrice;
    const hasRetailPrice = retailPrice != null && retailPrice !== "" && Number.isFinite(Number(retailPrice));
    const hasWholesalePrice = wholesalePrice != null && wholesalePrice !== "" && Number.isFinite(Number(wholesalePrice));
    const retailPriceText = hasRetailPrice ? formatPrice(retailPrice, product.currency) : "Sur demande";
    const wholesalePriceText = hasWholesalePrice ? formatPrice(wholesalePrice, product.currency) : "Sur demande";
    const message = `Bonjour ATP, je souhaite commander : ${product.name} (${product.unit}). Prix de détail : ${retailPriceText} ; prix de gros : ${wholesalePriceText}. Merci de confirmer la disponibilité.`;
    const orderUrl = `https://wa.me/243990255128?text=${encodeURIComponent(message)}`;
    return `
      <article class="group w-[290px] shrink-0 overflow-hidden rounded-[1.75rem] border border-slate-100 bg-white shadow-sm transition-all hover:-translate-y-1 hover:shadow-xl sm:w-[315px]">
        <div class="relative overflow-hidden bg-slate-100">
          <img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy" class="h-56 w-full object-cover transition-transform duration-500 group-hover:scale-105">
          <span class="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1.5 text-[10px] font-bold text-slate-700">${escapeHtml(category)}</span>
        </div>
        <div class="p-5">
          <h3 class="font-extrabold text-slate-900">${escapeHtml(product.name)}</h3>
          <p class="mt-2 min-h-10 text-xs leading-relaxed text-slate-500">${escapeHtml(product.description || "")}</p>
          <div class="mt-4 flex items-end justify-between gap-3">
            <div class="grid grid-cols-2 gap-4">
              <div><p class="text-[10px] uppercase tracking-wider text-slate-400">Détail</p><p class="mt-1 font-extrabold text-brandOrange">${escapeHtml(retailPriceText)}<span class="ml-1 text-[10px] font-semibold text-slate-500">/ ${escapeHtml(product.unit)}</span></p></div>
              <div><p class="text-[10px] uppercase tracking-wider text-slate-400">Gros</p><p class="mt-1 font-extrabold text-brandOrange">${escapeHtml(wholesalePriceText)}<span class="ml-1 text-[10px] font-semibold text-slate-500">/ ${escapeHtml(product.unit)}</span></p></div>
            </div>
            <a href="${orderUrl}" target="_blank" rel="noopener noreferrer" class="shrink-0 rounded-full bg-slate-900 px-4 py-2.5 text-[10px] font-bold text-white transition-colors hover:bg-emerald-600"><i class="fa-brands fa-whatsapp mr-1" aria-hidden="true"></i>Commander</a>
          </div>
        </div>
      </article>
    `;
  }).join("") : '<div class="min-w-full rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Aucun produit dans cette catégorie pour le moment.</div>';
  setStatus("productsStatus", `${visibleProducts.length} produit${visibleProducts.length > 1 ? "s" : ""} affiché${visibleProducts.length > 1 ? "s" : ""}`);
  renderStats();
}

function renderNews() {
  const visibleItems = newsItems
    .filter((item) => item.published === true && !isNewsArchived(item))
    .sort((left, right) => (toDate(right.createdAt)?.getTime() || 0) - (toDate(left.createdAt)?.getTime() || 0));
  $("newsGrid").innerHTML = visibleItems.length ? visibleItems.map((item) => `
    <article class="overflow-hidden rounded-[1.75rem] border border-slate-100 bg-white shadow-sm transition-all hover:shadow-lg">
      ${item.imageUrl ? `<img src="${escapeHtml(item.imageUrl)}" alt="" loading="lazy" class="h-48 w-full object-cover">` : '<div class="flex h-40 items-center justify-center bg-slate-900 text-4xl text-brandOrange"><i class="fa-regular fa-newspaper" aria-hidden="true"></i></div>'}
      <div class="p-6">
        <div class="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-brandOrange"><span>${escapeHtml(item.category || "Actualité")}</span><span class="text-slate-300">•</span><time>${escapeHtml(formattedDate(item.createdAt))}</time></div>
        <h3 class="text-lg font-extrabold leading-snug text-slate-900">${escapeHtml(item.title)}</h3>
        <p class="mt-3 text-xs leading-relaxed text-slate-500">${escapeHtml(item.excerpt)}</p>
      </div>
    </article>
  `).join("") : '<div class="md:col-span-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Les actualités ATP seront publiées prochainement.</div>';
  setStatus("newsStatus", `${visibleItems.length} actualité${visibleItems.length > 1 ? "s" : ""}`);
}

function fileExtension(file) {
  const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
  if (!extensions[file.type]) throw new Error("Choisissez une image JPG, PNG, WebP ou AVIF.");
  if (file.size > 5 * 1024 * 1024) throw new Error("L’image ne doit pas dépasser 5 Mo.");
  return extensions[file.type];
}

async function uploadImage(folder, file, id) {
  const extension = fileExtension(file);
  const imageRef = ref(storage, `${folder}/${id}.${extension}`);
  await uploadBytes(imageRef, file, { contentType: file.type });
  return { imageUrl: await getDownloadURL(imageRef), imagePath: imageRef.fullPath };
}

async function loadCategories() {
  if (!configured) {
    categories = await getDemoRecords("categories");
    categories.sort((left, right) => left.name.localeCompare(right.name, "fr"));
    renderCategoryFilters();
    renderCategorySelects();
    return;
  }
  const snapshot = await getDocs(collection(db, "categories"));
  categories = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
    .sort((left, right) => left.name.localeCompare(right.name, "fr"));
  renderCategoryFilters();
  renderCategorySelects();
}

function renderCategorySelects() {
  const options = categories.map((category) =>
    `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`
  ).join("");
  $("productCategory").innerHTML = options || '<option value="">Ajoutez d’abord une catégorie</option>';

  $("adminCategories").innerHTML = categories.map((category) => `
    <div class="admin-category-chip" role="listitem">
      <span>${escapeHtml(category.name)}</span>
      ${activeAdmin?.role === "admin" ? `<button type="button" data-delete-category="${escapeHtml(category.id)}" aria-label="Supprimer ${escapeHtml(category.name)}" class="admin-category-remove"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>` : ""}
    </div>
  `).join("") || '<p class="admin-category-empty" role="status">Aucune catégorie enregistrée.</p>';
  const serviceOptions = [...new Set([...serviceCategories, ...services.map((service) => service.name)])];
  $("serviceImageCategory").innerHTML = serviceOptions.map((name) =>
    `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`
  ).join("");
  $("serviceEditTarget").innerHTML = services.map((service) =>
    `<option value="${escapeHtml(service.id)}">${escapeHtml(service.name)}</option>`
  ).join("") || '<option value="">Ajoutez d’abord un service</option>';
}

function renderServices() {
  const grid = $("serviceCardsGrid");
  grid.querySelectorAll("[data-custom-service]").forEach((card) => card.remove());
  grid.querySelectorAll("[data-service-card]:not([data-custom-service])").forEach((card) => {
    const storedName = card.dataset.serviceBaseName || card.dataset.serviceName;
    card.dataset.serviceBaseName = storedName;
    const service = services.find((item) =>
      (item.defaultName || item.name).toLocaleLowerCase("fr") === storedName.toLocaleLowerCase("fr")
    );
    const galleryCover = galleryImages.find((image) =>
      image.category?.toLocaleLowerCase("fr") === (service?.name || storedName).toLocaleLowerCase("fr")
    );
    const cover = card.querySelector("[data-service-cover]");
    const title = card.querySelector("[data-service-title]");
    const description = card.querySelector("[data-service-text]");
    if (!cover.dataset.defaultSrc) cover.dataset.defaultSrc = cover.getAttribute("src");
    card.classList.toggle("hidden", service?.active === false);
    if (!service) return;
    card.dataset.serviceName = service.name;
    card.dataset.serviceDescription = service.description;
    title.textContent = service.name;
    description.textContent = service.description;
    cover.src = service.imageUrl || galleryCover?.src || cover.dataset.defaultSrc;
    cover.alt = service.name;
  });
  services.filter((service) => service.active !== false).forEach((service) => {
    const isDefaultCard = [...grid.querySelectorAll("[data-service-card]:not([data-custom-service])")]
      .some((card) => (service.defaultName || service.name).toLocaleLowerCase("fr")
        === card.dataset.serviceBaseName.toLocaleLowerCase("fr"));
    if (isDefaultCard) return;
    const card = document.createElement("article");
    card.dataset.customService = service.id;
    card.dataset.serviceCard = "";
    card.dataset.serviceName = service.name;
    card.dataset.serviceDescription = service.description;
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.className = "service-card group w-full overflow-hidden rounded-[2rem] border border-slate-200/60 bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl";
    const servicePhoto = galleryImages.find((image) => image.category?.toLocaleLowerCase("fr") === service.name.toLocaleLowerCase("fr"));
    const imageUrl = service.imageUrl || servicePhoto?.src || "images/hero.jpg";
    card.innerHTML = `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(service.name)}" loading="lazy" class="h-40 w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"><span class="block p-6"><span class="block font-extrabold text-lg text-slate-900 mb-2">${escapeHtml(service.name)}</span><span class="block text-xs text-slate-500 leading-relaxed">${escapeHtml(service.description)}</span><span class="mt-5 inline-flex items-center gap-2 text-xs font-bold text-brandOrange">Voir les réalisations <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span></span>`;
    grid.append(card);
  });
  $("adminServiceList").innerHTML = services.map((service) => `
    <article class="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div class="flex min-w-0 items-start gap-3">${service.imageUrl ? `<img src="${escapeHtml(service.imageUrl)}" alt="" class="h-16 w-16 shrink-0 rounded-xl object-cover">` : ""}<div><h5 class="text-sm font-bold">${escapeHtml(service.name)}${service.active === false ? " · Inactif" : ""}</h5><p class="mt-1 text-xs text-slate-500">${escapeHtml(service.description)}</p></div></div>
      <div class="flex shrink-0 items-center gap-3"><button type="button" data-edit-service="${escapeHtml(service.id)}" class="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"><i class="fa-solid fa-pen-to-square mr-1" aria-hidden="true"></i>Modifier</button><button type="button" data-delete-service="${escapeHtml(service.id)}" class="rounded-lg border border-red-100 px-3 py-2 text-xs text-red-600 hover:bg-red-50"><i class="fa-solid fa-trash-can mr-1" aria-hidden="true"></i>Supprimer</button></div>
    </article>
  `).join("") || '<p class="text-xs text-slate-400">Aucun service ajouté.</p>';
  renderCategorySelects();
  renderServiceEditForm();
  renderStats();
}

function renderServiceEditForm() {
  const select = $("serviceEditTarget");
  if (!select || !services.length) {
    if (select) $("serviceEditForm").classList.add("hidden");
    return;
  }
  const selectedId = services.some((service) => service.id === select.value)
    ? select.value
    : services[0].id;
  select.value = selectedId;
  const service = services.find((item) => item.id === selectedId);
  if (!service) return;
  $("serviceEditName").value = service.name;
  $("serviceEditDescription").value = service.description;
}

function serviceWhatsAppUrl(phone, serviceName, imageLabel) {
  const text = `Bonjour ATP, je souhaite discuter du service « ${serviceName} » et de la réalisation « ${imageLabel} ».`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function openServiceDetails(card) {
  const serviceName = card.dataset.serviceName || card.querySelector("h3")?.textContent.trim();
  if (!serviceName) return;
  const title = card.querySelector("h3")?.textContent.trim() || serviceName;
  const description = card.dataset.serviceDescription || card.querySelector("p")?.textContent.trim() || "";
  const serviceRecord = services.find((service) => service.name.toLocaleLowerCase("fr") === serviceName.toLocaleLowerCase("fr"));
  const serviceCategoriesForGallery = new Set(
    [serviceName, serviceRecord?.defaultName].filter(Boolean).map((name) => name.toLocaleLowerCase("fr"))
  );
  activeServiceImages = [...starterImages, ...galleryImages]
    .filter((image) => serviceCategoriesForGallery.has(image.category?.toLocaleLowerCase("fr")))
    .map((image) => ({ ...image, src: image.src || image.imageUrl || "" }))
    .filter((image) => image.src);
  if (serviceRecord?.imageUrl && !activeServiceImages.some((image) => image.src === serviceRecord.imageUrl)) {
    activeServiceImages.unshift({
      src: serviceRecord.imageUrl,
      label: serviceName,
      description: serviceRecord.description,
      category: serviceName
    });
  }
  $("serviceDetailsTitle").textContent = title;
  $("serviceDetailsDescription").textContent = description;
  $("serviceDetailsGallery").innerHTML = activeServiceImages.map((image) => {
    const imageLabel = image.label || title;
    return `
      <article class="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <img src="${escapeHtml(image.src)}" alt="${escapeHtml(imageLabel)}" loading="lazy" class="h-48 w-full object-cover">
        <div class="p-4">
          <h4 class="text-sm font-bold text-slate-900">${escapeHtml(imageLabel)}</h4>
          <p class="mt-1 text-xs leading-relaxed text-slate-500">${escapeHtml(image.description || "Réalisation ATP.")}</p>
          <div class="mt-4 grid grid-cols-1 gap-2">
            <a href="${serviceWhatsAppUrl("243990255128", title, imageLabel)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i>Choisir · +243 990 255 128</a>
            <a href="${serviceWhatsAppUrl("243976458958", title, imageLabel)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-600 px-3 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i>Choisir · +243 976 458 958</a>
          </div>
        </div>
      </article>
    `;
  }).join("");
  $("serviceDetailsEmpty").classList.toggle("hidden", activeServiceImages.length > 0);
  const modal = $("serviceDetailsModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  $("closeServiceDetails").focus();
}

function closeServiceDetails() {
  const modal = $("serviceDetailsModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  modal.setAttribute("aria-hidden", "true");
  activeServiceImages = [];
}

async function loadServices() {
  if (!configured) {
    services = (await getDemoRecords("services")).map((service) => ({
      ...service,
      imageUrl: demoImageUrl(service)
    }));
    services.sort((left, right) => left.name.localeCompare(right.name, "fr"));
    renderServices();
    return;
  }
  const snapshot = await getDocs(collection(db, "services"));
  services = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
    .sort((left, right) => left.name.localeCompare(right.name, "fr"));
  renderServices();
}

async function seedCategoriesIfEmpty() {
  if (!configured) return;
  const snapshot = await getDocs(collection(db, "categories"));
  if (!snapshot.empty) return;
  const batch = writeBatch(db);
  starterCategories.forEach((name) => {
    const categoryRef = doc(collection(db, "categories"));
    batch.set(categoryRef, { name, createdAt: serverTimestamp() });
  });
  await batch.commit();
}

async function seedDefaultServicesIfMissing() {
  const snapshot = await getDocs(collection(db, "services"));
  const existingNames = new Set(snapshot.docs.map((item) =>
    (item.data().defaultName || item.data().name).toLocaleLowerCase("fr")
  ));
  const missingServices = starterServices.filter((service) => !existingNames.has(service.name.toLocaleLowerCase("fr")));
  if (!missingServices.length) return;
  const batch = writeBatch(db);
  missingServices.forEach((service) => {
    batch.set(doc(collection(db, "services")), {
      ...service,
      active: true,
      createdAt: serverTimestamp()
    });
  });
  await batch.commit();
}

async function loadProducts() {
  if (!configured) {
    products = (await getDemoRecords("products")).filter((product) => product.active !== false);
    products = products.map((product) => ({ ...product, imageUrl: demoImageUrl(product) }));
    renderCategoryFilters();
    renderProducts();
    return;
  }
  const snapshot = await getDocs(query(collection(db, "products"), where("active", "==", true)));
  products = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderCategoryFilters();
  renderProducts();
}

async function loadGallery() {
  if (!configured) {
    galleryImages = (await getDemoRecords("serviceImages")).map((image) => ({
      ...image,
      imageUrl: demoImageUrl(image),
      src: demoImageUrl(image)
    }));
    renderGallery();
    renderServices();
    setStatus("galleryStatus", `${starterImages.length + galleryImages.length} images de réalisations`);
    if (activeAdmin) renderAdminContent();
    return;
  }
  const snapshot = await getDocs(collection(db, "serviceImages"));
  galleryImages = snapshot.docs.map((item) => {
    const data = item.data();
    return { id: item.id, ...data, src: data.imageUrl || data.src || "" };
  });
  renderGallery();
  renderServices();
  setStatus("galleryStatus", `${starterImages.length + galleryImages.length} images de réalisations`);
  if (activeAdmin) renderAdminContent();
}

async function loadNews() {
  if (!configured) {
    const records = await getDemoRecords("news");
    newsItems = (activeAdmin?.role === "admin" ? records : records.filter((item) => item.published === true))
      .map((item) => ({ ...item, imageUrl: demoImageUrl(item) }));
    await archiveExpiredNewsItems();
    renderNews();
    if (activeAdmin) renderAdminContent();
    scheduleNewsExpiry();
    return;
  }
  const newsQuery = activeAdmin?.role === "admin"
    ? collection(db, "news")
    : query(collection(db, "news"), where("published", "==", true));
  const snapshot = await getDocs(newsQuery);
  newsItems = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  await archiveExpiredNewsItems();
  renderNews();
  if (activeAdmin) renderAdminContent();
  scheduleNewsExpiry();
}

async function archiveExpiredNewsItems() {
  if (activeAdmin?.role !== "admin") return;
  const expired = newsItems.filter((item) =>
    item.published === true && item.archived !== true && isNewsArchived(item)
  );
  if (!expired.length) return;
  const archivedAt = new Date().toISOString();
  const results = await Promise.allSettled(expired.map((item) => {
    if (configured) return updateDoc(doc(db, "news", item.id), {
      published: false, archived: true, archivedAt
    });
    return saveDemoRecord("news", { ...item, published: false, archived: true, archivedAt });
  }));
  let failures = 0;
  newsItems = newsItems.map((item) => {
    const index = expired.findIndex((expiredItem) => expiredItem.id === item.id);
    if (index < 0) return item;
    if (results[index].status === "rejected") {
      failures += 1;
      return item;
    }
    return { ...item, published: false, archived: true, archivedAt };
  });
  if (failures) {
    showAdminMessage(`${failures} actualité(s) expirée(s) n’ont pas pu être archivées.`, true);
  }
}

function scheduleNewsExpiry() {
  window.clearTimeout(newsExpiryTimer);
  const nextExpiry = newsItems
    .filter((item) => item.published === true && item.archived !== true)
    .map(newsExpiryDate)
    .filter(Boolean)
    .sort((left, right) => left.getTime() - right.getTime())[0];
  if (!nextExpiry) return;
  const untilExpiry = nextExpiry.getTime() - Date.now();
  newsExpiryTimer = window.setTimeout(async () => {
    await archiveExpiredNewsItems();
    renderNews();
    if (activeAdmin) renderAdminContent();
    scheduleNewsExpiry();
  }, untilExpiry <= 0 ? 60_000 : untilExpiry + 100);
}

async function loadPublicContent() {
  try {
    await loadCategories();
  } catch (error) {
    setStatus("productsStatus", `Impossible de charger les catégories : ${error.message}`, true);
  }
  try {
    await loadProducts();
  } catch (error) {
    setStatus("productsStatus", `Impossible de charger le catalogue : ${error.message}`, true);
  }
  try {
    await loadServices();
  } catch (error) {
    setStatus("galleryStatus", `Impossible de charger les services : ${error.message}`, true);
  }
  try {
    await loadGallery();
  } catch (error) {
    setStatus("galleryStatus", `Impossible de charger la galerie : ${error.message}`, true);
    renderGallery();
  }
  try {
    await loadNews();
  } catch (error) {
    setStatus("newsStatus", `Impossible de charger les actualités : ${error.message}`, true);
  }
}

function renderAdminProducts() {
  const canEditProducts = activeAdmin?.role === "admin";
  const activeProducts = products.slice().sort((left, right) => left.name.localeCompare(right.name, "fr"));
  $("adminProductList").innerHTML = activeProducts.map((product) => `
    <article class="admin-product-card">
      <div class="flex items-start gap-4">
        <img src="${escapeHtml(product.imageUrl)}" alt="" class="admin-product-image h-16 w-16 rounded-xl object-cover">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h5 class="font-bold">${escapeHtml(product.name)}</h5>
            ${canEditProducts ? `<button type="button" data-toggle-product="${escapeHtml(product.id)}" data-active="${product.active !== false}" class="text-[10px] underline ${product.active === false ? "text-emerald-300" : "text-slate-400"}">${product.active === false ? "Réactiver" : "Retirer du site"}</button>` : ""}
          </div>
          <p class="mt-1 text-[11px] text-slate-400">${escapeHtml(categories.find((category) => category.id === product.categoryId)?.name || "Sans catégorie")} · ${escapeHtml(product.unit)}</p>
        </div>
      </div>
      ${canEditProducts ? `
        <form data-price-form="${escapeHtml(product.id)}" class="admin-product-price-form grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="admin-price-field">Prix de détail (${escapeHtml(product.currency)})<input name="retailPrice" type="number" min="0" step="0.01" value="${getRetailPrice(product) == null ? "" : escapeHtml(getRetailPrice(product))}" required class="admin-price-input"></label>
          <label class="admin-price-field">Prix de gros (${escapeHtml(product.currency)})<input name="wholesalePrice" type="number" min="0" step="0.01" value="${product.wholesalePrice == null ? "" : escapeHtml(product.wholesalePrice)}" required class="admin-price-input"></label>
          <button type="submit" class="admin-price-save sm:col-span-2"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>Enregistrer les prix</button>
        </form>
      ` : `
        <p class="mt-3 text-xs text-slate-300">Détail : ${getRetailPrice(product) == null ? "À définir" : escapeHtml(formatPrice(getRetailPrice(product), product.currency))} · Gros : ${product.wholesalePrice == null ? "À définir" : escapeHtml(formatPrice(product.wholesalePrice, product.currency))}</p>
      `}
    </article>
  `).join("") || '<p class="text-xs text-slate-400">Aucun produit dans le catalogue. Utilisez le formulaire ci-dessus pour commencer.</p>';
}

async function loadAdminProducts() {
  if (!configured) {
    products = (await getDemoRecords("products")).map((product) => ({ ...product, imageUrl: demoImageUrl(product) }));
    renderAdminProducts();
    renderProducts();
    await loadInventory();
    return;
  }
  const snapshot = await getDocs(collection(db, "products"));
  products = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderAdminProducts();
  renderProducts();
  await loadInventory();
}

async function loadInventory() {
  const inventoryProducts = products;
  if (!configured) {
    const inventory = await getDemoRecords("inventory");
    const quantities = new Map(inventory.map((item) => [item.id, Number(item.quantity) || 0]));
    $("inventoryTotals").innerHTML = "";
    $("inventoryList").innerHTML = inventoryProducts.map((product) => {
      const stock = quantities.get(product.id) || 0;
      const minimumStock = Number(product.minimumStock || 0);
      return `
      <article class="rounded-2xl border border-slate-700 bg-slate-800 p-5">
        <div class="flex items-start justify-between gap-4">
          <div><h5 class="font-bold">${escapeHtml(product.name)}</h5><p class="mt-1 text-xs text-slate-400">${escapeHtml(categories.find((category) => category.id === product.categoryId)?.name || "Sans catégorie")}</p><p class="mt-2 text-[10px] text-slate-400">Détail : ${getRetailPrice(product) == null ? "À définir" : escapeHtml(formatPrice(getRetailPrice(product), product.currency))} · Gros : ${product.wholesalePrice == null ? "À définir" : escapeHtml(formatPrice(product.wholesalePrice, product.currency))}</p><p class="mt-1 text-[10px] ${minimumStock > 0 && stock <= minimumStock ? "font-bold text-red-300" : "text-slate-400"}">Seuil d’alerte : ${escapeHtml(minimumStock)} ${escapeHtml(product.unit)}${minimumStock > 0 && stock <= minimumStock ? " · Stock bas" : ""}</p></div>
          <p class="shrink-0 rounded-xl bg-slate-900 px-3 py-2 text-right"><span class="block text-[9px] uppercase text-slate-400">Disponible</span><strong>${escapeHtml(stock)} ${escapeHtml(product.unit)}</strong></p>
        </div>
        <form data-local-stock="${escapeHtml(product.id)}" class="mt-4 flex flex-wrap items-end gap-3">
          <label class="min-w-40 flex-1 text-[10px] text-slate-400">Quantité disponible<input name="quantity" type="number" min="0" step="0.01" value="${escapeHtml(quantities.get(product.id) || 0)}" required class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"></label>
          <button class="rounded-lg bg-brandOrange px-4 py-2.5 text-[10px] font-bold hover:bg-brandOrangeHover">Mettre à jour le stock</button>
        </form>
      </article>
    `;
    }).join("") || '<p class="text-xs text-slate-400">Ajoutez des produits au catalogue pour gérer le stock.</p>';
    return;
  }
  const stockSnapshots = await Promise.all(inventoryProducts.map((product) => getDoc(doc(db, "inventory", product.id))));
  const stockValues = new Map();
  inventoryProducts.forEach((product, index) => {
    const stock = stockSnapshots[index].exists() ? Number(stockSnapshots[index].data().quantity) : 0;
    const value = stock * Number(getRetailPrice(product));
    if (Number.isFinite(value)) {
      stockValues.set(product.currency, (stockValues.get(product.currency) || 0) + value);
    }
  });
  $("inventoryTotals").innerHTML = [...stockValues.entries()].map(([currency, value]) => `
    <p class="rounded-xl bg-slate-800 px-4 py-3 text-xs"><span class="text-slate-400">Valeur du stock disponible (${escapeHtml(currency)})</span><strong class="ml-2 text-brandOrange">${escapeHtml(formatPrice(value, currency))}</strong></p>
  `).join("") || '<p class="text-xs text-slate-400">Aucune valeur de stock à calculer.</p>';
  $("inventoryList").innerHTML = inventoryProducts.map((product, index) => {
    const stock = stockSnapshots[index].exists() ? Number(stockSnapshots[index].data().quantity) : 0;
    const stockValue = stock * Number(getRetailPrice(product));
    const minimumStock = Number(product.minimumStock || 0);
    return `
      <article class="rounded-2xl border border-slate-700 bg-slate-800 p-5">
        <div class="flex items-start justify-between gap-4">
          <div><h5 class="font-bold">${escapeHtml(product.name)}</h5><p class="mt-1 text-xs text-slate-400">${escapeHtml(categories.find((category) => category.id === product.categoryId)?.name || "Sans catégorie")}</p><p class="mt-2 text-[10px] text-slate-400">Détail : ${getRetailPrice(product) == null ? "À définir" : escapeHtml(formatPrice(getRetailPrice(product), product.currency))} · Gros : ${product.wholesalePrice == null ? "À définir" : escapeHtml(formatPrice(product.wholesalePrice, product.currency))}</p><p class="mt-1 text-[10px] font-bold text-brandOrange">Valeur du stock : ${escapeHtml(formatPrice(stockValue, product.currency))}</p><p class="mt-1 text-[10px] ${minimumStock > 0 && stock <= minimumStock ? "font-bold text-red-300" : "text-slate-400"}">Seuil d’alerte : ${escapeHtml(minimumStock)} ${escapeHtml(product.unit)}${minimumStock > 0 && stock <= minimumStock ? " · Stock bas" : ""}</p></div>
          <p class="shrink-0 rounded-xl bg-slate-900 px-3 py-2 text-right"><span class="block text-[9px] uppercase text-slate-400">Quantité disponible</span><strong>${escapeHtml(stock)} ${escapeHtml(product.unit)}</strong></p>
        </div>
        <form data-movement-form="${escapeHtml(product.id)}" class="mt-4 grid grid-cols-2 gap-3">
          <label class="text-[10px] text-slate-400">Mouvement<select name="type" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"><option value="entry">Entrée / retour</option><option value="correction">Correction / perte</option></select></label>
          <label class="text-[10px] text-slate-400">Quantité<input name="quantity" type="number" min="0.01" step="0.01" required class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>
          <label class="text-[10px] text-slate-400">Sens de correction<select name="direction" disabled class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white disabled:opacity-50"><option value="increase">Ajouter au stock</option><option value="decrease">Retirer du stock</option></select></label>
          <label class="text-[10px] text-slate-400">Note (facultative)<input name="note" maxlength="160" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>
          <label class="col-span-2 hidden text-[10px] text-slate-400" data-customer-field>Nom du client<input name="customerName" maxlength="100" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>
          <button class="col-span-2 rounded-xl bg-brandOrange px-4 py-2.5 text-xs font-bold hover:bg-brandOrangeHover">Enregistrer le mouvement</button>
        </form>
      </article>
    `;
  }).join("") || '<p class="text-xs text-slate-400">Ajoutez des produits au catalogue pour gérer le stock.</p>';
}

function kinshasaDayBounds(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - 60 * 60 * 1000);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

function kinshasaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kinshasa", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function loadDailyReport() {
  const dateString = $("reportDate").value || kinshasaToday();
  const { start, end } = kinshasaDayBounds(dateString);
  setStatus("reportStatus", "Chargement du journal…");
  const movementQuery = query(
    collection(db, "movements"),
    where("createdAt", ">=", Timestamp.fromDate(start)),
    where("createdAt", "<", Timestamp.fromDate(end)),
    orderBy("createdAt", "desc")
  );
  const snapshot = await getDocs(movementQuery);
  const movements = snapshot.docs.map((item) => item.data());
  $("reportRows").innerHTML = movements.map((movement) => {
    const direction = movement.type === "sale" || movement.type === "credit" || movement.type === "project_issue" || (movement.type === "correction" && movement.direction === "decrease") ? "−" : "+";
    const time = formattedDate(movement.createdAt, true);
    return `<tr class="text-slate-200"><td class="p-3">${escapeHtml(time)}</td><td class="p-3 font-semibold">${escapeHtml(movement.productName)}</td><td class="p-3">${escapeHtml(inventoryTypes[movement.type] || "Mouvement")}</td><td class="p-3">${escapeHtml(movement.customerName || "—")}</td><td class="p-3">${direction}${escapeHtml(movement.quantity)} ${escapeHtml(movement.unit)}</td><td class="p-3">${escapeHtml(movement.stockAfter)} ${escapeHtml(movement.unit)}</td><td class="p-3 text-slate-400">${escapeHtml(movement.note || "—")}</td></tr>`;
  }).join("") || '<tr><td colspan="7" class="p-5 text-center text-slate-400">Aucun mouvement enregistré pour cette journée.</td></tr>';
  setStatus("reportStatus", `${movements.length} mouvement${movements.length > 1 ? "s" : ""} enregistré${movements.length > 1 ? "s" : ""} le ${new Intl.DateTimeFormat("fr-CD", { dateStyle: "long", timeZone: "Africa/Kinshasa" }).format(start)}`);
}

async function loadSalesHistory() {
  setStatus("salesHistoryStatus", "Chargement de l’historique…");
  const snapshot = await getDocs(query(
    collection(db, "movements"),
    orderBy("createdAt", "desc"),
    limit(500)
  ));
  const sales = snapshot.docs.map((item) => item.data())
    .filter((movement) => movement.type === "sale" || movement.type === "credit");
  $("salesHistoryRows").innerHTML = sales.map((sale) => `
    <tr class="text-slate-200">
      <td class="p-3">${escapeHtml(formattedDate(sale.createdAt, true))}</td>
      <td class="p-3 font-semibold">${escapeHtml(sale.productName)}</td>
      <td class="p-3">${escapeHtml(inventoryTypes[sale.type] || "Vente")}</td>
      <td class="p-3">${escapeHtml(sale.customerName || "—")}</td>
      <td class="p-3">${escapeHtml(sale.quantity)} ${escapeHtml(sale.unit)}</td>
      <td class="p-3">${escapeHtml(sale.stockAfter)} ${escapeHtml(sale.unit)}</td>
      <td class="p-3 text-slate-400">${escapeHtml(sale.note || "—")}</td>
    </tr>
  `).join("") || '<tr><td colspan="7" class="p-5 text-center text-slate-400">Aucune vente enregistrée.</td></tr>';
  setStatus("salesHistoryStatus", `${sales.length} vente${sales.length > 1 ? "s" : ""} dans les 500 mouvements les plus récents.`);
}

async function loadDebts() {
  setStatus("debtsStatus", "Chargement des dettes…");
  const [debtSnapshot, paymentSnapshot] = await Promise.all([
    getDocs(query(collection(db, "debts"), orderBy("updatedAt", "desc"), limit(200))),
    getDocs(query(collection(db, "debtPayments"), orderBy("createdAt", "desc"), limit(100)))
  ]);
  const debts = debtSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const openDebts = debts.filter((debt) => Number(debt.balance) > 0);
  $("debtsList").innerHTML = openDebts.map((debt) => `
    <article class="rounded-2xl border border-slate-700 bg-slate-800 p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div><h5 class="font-bold">${escapeHtml(debt.customerName)}</h5><p class="mt-1 text-xs text-slate-400">${escapeHtml(debt.productName)} · ${escapeHtml(debt.quantity)} ${escapeHtml(debt.unit)}</p><p class="mt-1 text-[10px] text-slate-500">Vente du ${escapeHtml(formattedDate(debt.createdAt))}</p></div>
        <div class="text-right text-xs"><p class="text-slate-400">Montant initial : ${escapeHtml(formatPrice(debt.totalAmount, debt.currency))}</p><p class="mt-1 text-emerald-300">Déjà remboursé : ${escapeHtml(formatPrice(debt.paidAmount, debt.currency))}</p><p class="mt-1 font-extrabold text-red-300">Reste dû : ${escapeHtml(formatPrice(debt.balance, debt.currency))}</p></div>
      </div>
      <form data-repay-debt="${escapeHtml(debt.id)}" class="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] items-end gap-3">
        <label class="text-[10px] text-slate-400">Montant remboursé<input name="amount" type="number" min="0.01" max="${escapeHtml(debt.balance)}" step="0.01" required class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>
        <label class="text-[10px] text-slate-400">Note facultative<input name="note" maxlength="160" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"></label>
        <button class="rounded-lg bg-emerald-700 px-3 py-2 text-[10px] font-bold hover:bg-emerald-600">Enregistrer le paiement</button>
      </form>
    </article>
  `).join("") || '<p class="text-xs text-slate-400">Aucune dette en cours.</p>';
  $("debtPaymentRows").innerHTML = paymentSnapshot.docs.map((item) => {
    const payment = item.data();
    return `<tr class="text-slate-200"><td class="p-3">${escapeHtml(formattedDate(payment.createdAt, true))}</td><td class="p-3">${escapeHtml(payment.customerName)}</td><td class="p-3 font-semibold">${escapeHtml(formatPrice(payment.amount, payment.currency))}</td><td class="p-3 text-slate-400">${escapeHtml(payment.note || "—")}</td></tr>`;
  }).join("") || '<tr><td colspan="4" class="p-5 text-center text-slate-400">Aucun remboursement enregistré.</td></tr>';
  setStatus("debtsStatus", `${openDebts.length} dette${openDebts.length > 1 ? "s" : ""} en cours.`);
}

async function recordDebtPayment(debtId, amount, note) {
  const debtRef = doc(db, "debts", debtId);
  const paymentRef = doc(collection(db, "debtPayments"));
  const activityRef = doc(collection(db, "activityLogs"));
  await runTransaction(db, async (transaction) => {
    const debtSnapshot = await transaction.get(debtRef);
    if (!debtSnapshot.exists()) throw new Error("Cette dette est introuvable.");
    const debt = debtSnapshot.data();
    const balance = Number(debt.balance);
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) {
      throw new Error("Le montant doit être supérieur à zéro et ne peut pas dépasser le reste dû.");
    }
    const paidAmount = Math.round((Number(debt.paidAmount) + amount) * 100) / 100;
    const remaining = Math.max(0, Math.round((balance - amount) * 100) / 100);
    transaction.update(debtRef, {
      paidAmount,
      balance: remaining,
      status: remaining === 0 ? "paid" : "open",
      lastPaymentId: paymentRef.id,
      lastPaymentAmount: amount,
      updatedAt: serverTimestamp()
    });
    transaction.set(paymentRef, {
      debtId,
      customerName: debt.customerName,
      amount,
      currency: debt.currency,
      note: note.slice(0, 160),
      createdBy: activeAdmin.email,
      createdAt: serverTimestamp()
    });
    transaction.set(activityRef, {
      action: "payment", collection: "debts", recordId: debtId,
      summary: `Remboursement de ${amount}`,
      actorUid: activeAdmin.uid, actorEmail: activeAdmin.email,
      createdAt: serverTimestamp()
    });
  });
}

async function recordMovement(productId, type, quantity, note, direction = "increase", customerName = "") {
  const productRef = doc(db, "products", productId);
  const inventoryRef = doc(db, "inventory", productId);
  const movementRef = doc(collection(db, "movements"));
  const debtRef = type === "credit" ? doc(collection(db, "debts")) : null;
  const activityRef = doc(collection(db, "activityLogs"));
  await runTransaction(db, async (transaction) => {
    const [productSnapshot, inventorySnapshot] = await Promise.all([
      transaction.get(productRef), transaction.get(inventoryRef)
    ]);
    if (!productSnapshot.exists() || !inventorySnapshot.exists()) {
      throw new Error("Produit ou inventaire introuvable.");
    }
    const product = productSnapshot.data();
    const currentQuantity = Number(inventorySnapshot.data().quantity);
    const adjustment = type === "sale" || type === "credit" ? -quantity
      : type === "correction" && direction === "decrease" ? -quantity : quantity;
    const nextQuantity = currentQuantity + adjustment;
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("La quantité doit être supérieure à zéro.");
    if (nextQuantity < 0) throw new Error("Stock insuffisant : la vente ou la correction n’a pas été enregistrée.");
    if (type === "credit" && !customerName.trim()) throw new Error("Indiquez le nom du client pour enregistrer une vente à crédit.");

    transaction.update(inventoryRef, {
      quantity: nextQuantity, lastMovementId: movementRef.id, updatedAt: serverTimestamp()
    });
    transaction.set(movementRef, {
      productId,
      productName: product.name,
      type,
      direction: type === "correction" ? direction : null,
      quantity,
      unit: product.unit,
      stockBefore: currentQuantity,
      stockAfter: nextQuantity,
      note: note.slice(0, 160),
      customerName: type === "credit" ? customerName.trim().slice(0, 100) : "",
      debtId: debtRef?.id || null,
      createdBy: activeAdmin.email,
      createdAt: serverTimestamp()
    });
    transaction.set(activityRef, {
      action: "stock_movement", collection: "inventory", recordId: productId,
      summary: `${inventoryTypes[type]} : ${quantity} ${product.unit}`,
      actorUid: activeAdmin.uid, actorEmail: activeAdmin.email,
      createdAt: serverTimestamp()
    });
    if (debtRef) {
      const totalAmount = Math.round(quantity * Number(getRetailPrice(product)) * 100) / 100;
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) throw new Error("Le prix du produit doit être défini avant une vente à crédit.");
      transaction.set(debtRef, {
        productId,
        productName: product.name,
        customerName: customerName.trim().slice(0, 100),
        quantity,
        unit: product.unit,
        totalAmount,
        paidAmount: 0,
        balance: totalAmount,
        currency: product.currency,
        status: "open",
        note: note.slice(0, 160),
        createdBy: activeAdmin.email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  });
}

function renderAdminContent() {
  const activeNews = newsItems.filter((item) => !isNewsArchived(item));
  const archivedNews = newsItems.filter(isNewsArchived);
  const renderNewsCard = (item) => `
    <article class="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div class="flex min-w-0 items-start gap-3">
        ${item.imageUrl ? `<img src="${escapeHtml(item.imageUrl)}" alt="" class="h-14 w-14 shrink-0 rounded-xl object-cover">` : ""}
        <div class="min-w-0"><p class="break-words text-sm font-bold text-slate-900">${escapeHtml(item.title)}</p><p class="mt-1 text-xs text-slate-500">${escapeHtml(item.category || "Actualité")} · ${escapeHtml(item.excerpt || "")}</p><p class="mt-2 text-[10px] font-semibold ${isNewsArchived(item) ? "text-slate-500" : "text-emerald-700"}">${isNewsArchived(item) ? "Archivée" : "En ligne jusqu’au"} ${escapeHtml(formattedDate(item.expiresAt || newsExpiryDate(item), true))}</p></div>
      </div>
      <button type="button" data-delete-news="${escapeHtml(item.id)}" aria-label="Supprimer ${escapeHtml(item.title)}" class="shrink-0 rounded-lg border border-red-100 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
    </article>
  `;
  $("adminNewsList").innerHTML = activeNews.map(renderNewsCard).join("")
    || '<p class="rounded-xl border border-dashed border-slate-300 p-5 text-xs text-slate-500">Aucune actualité en ligne.</p>';
  $("adminNewsArchive").innerHTML = archivedNews.map(renderNewsCard).join("")
    || '<p class="rounded-xl border border-dashed border-slate-300 p-5 text-xs text-slate-500">Aucune actualité archivée.</p>';
  const adminGalleryImages = getAdminGalleryImages();
  $("adminGalleryCount").textContent = `${adminGalleryImages.length} image${adminGalleryImages.length === 1 ? "" : "s"}`;
  $("adminServiceImageList").innerHTML = adminGalleryImages.map((item) => `
    <article class="admin-media-card">
      <button type="button" class="admin-media-preview" data-admin-image-preview data-preview-src="${escapeHtml(item.src)}" data-preview-title="${escapeHtml(item.label || "Réalisation ATP")}" data-preview-caption="${escapeHtml(item.description || "Réalisation ATP.")}" aria-label="Agrandir l’image : ${escapeHtml(item.label || "Réalisation ATP")}">
        <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.label || "")}" loading="lazy">
        <span><i class="fa-solid fa-magnifying-glass-plus" aria-hidden="true"></i>Agrandir</span>
      </button>
      <div class="admin-media-card-body">
        <div class="admin-media-card-meta"><strong>${escapeHtml(item.label || "Image de réalisation")}</strong><span>${item.isDefault ? "Image intégrée" : escapeHtml(item.category || "Galerie")}</span></div>
        <p>${escapeHtml(item.description || "Réalisation ATP.")}</p>
        <div class="admin-media-card-actions">
          <button type="button" data-publish-image-news="${escapeHtml(item.id)}" class="admin-media-primary"><i class="fa-regular fa-newspaper" aria-hidden="true"></i>Réutiliser dans une actualité</button>
          ${item.isDefault ? "" : `<button type="button" data-edit-image="${escapeHtml(item.id)}" class="admin-media-secondary"><i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>Modifier</button><button type="button" data-delete-image="${escapeHtml(item.id)}" class="admin-media-danger"><i class="fa-solid fa-trash-can" aria-hidden="true"></i>Supprimer</button>`}
        </div>
      </div>
    </article>
  `).join("") || '<p class="text-xs text-slate-400">Aucune image dans la galerie.</p>';
}

function getAdminGalleryImages() {
  const defaultImages = starterImages.map((image, index) => ({
    ...image,
    id: `default-gallery-${index}`,
    imageUrl: image.src,
    isDefault: true
  }));
  return [...defaultImages, ...galleryImages.map((image) => ({
    ...image,
    src: image.src || image.imageUrl || "",
    isDefault: false
  }))].filter((image) => image.src);
}

function setAdminTab(tabName) {
  const allowedTabs = adminTabsByRole[activeAdmin?.role] || ["dashboard"];
  if (!allowedTabs.includes(tabName)) tabName = "dashboard";
  const dashboard = $("adminDashboard");
  dashboard.dataset.workspace = "admin";
  document.querySelectorAll(".admin-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.dataset.adminPanel !== tabName);
  });
  document.querySelectorAll(".admin-tab").forEach((button) => {
    const active = button.dataset.adminTab === tabName;
    button.classList.toggle("bg-brandOrange", active);
    button.classList.toggle("bg-slate-800", !active);
  });
  if (tabName === "boutique") setShopTab("catalogue");
}

function setShopTab(tabName) {
  const allowedShopTabs = shopTabsByRole[activeAdmin?.role] || [];
  if (!allowedShopTabs.includes(tabName)) tabName = allowedShopTabs[0];
  if (!tabName) {
    document.querySelectorAll(".shop-panel").forEach((panel) => panel.classList.add("hidden"));
    return;
  }
  document.querySelectorAll(".shop-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.dataset.shopPanel !== tabName);
  });
  document.querySelectorAll(".shop-tab").forEach((button) => {
    const active = button.dataset.shopTab === tabName;
    button.classList.toggle("bg-brandOrange", active);
    button.classList.toggle("bg-slate-800", !active);
  });
  if (!activeAdmin) return;
  const loaders = {
    stock: loadInventory,
    rapport: loadDailyReport,
    historique: loadSalesHistory,
    dettes: loadDebts
  };
  if (loaders[tabName]) {
    loaders[tabName]().catch((error) => {
      const statusId = tabName === "rapport" ? "reportStatus"
        : tabName === "historique" ? "salesHistoryStatus" : tabName === "dettes" ? "debtsStatus" : "adminActionFeedback";
      setStatus(statusId, `Impossible de charger cette section : ${error.message}`, true);
    });
  }
}

function openAdminModal() {
  document.body.classList.add("admin-mode");
  $("dashboardModal").classList.remove("hidden");
  $("dashboardModal").setAttribute("aria-hidden", "false");
  $("adminAuthFeedback").textContent = configured ? "" : "L’administration est désactivée. Configurez Supabase Auth et la base de données pour vous connecter.";
  $("adminAuthPanel").classList.toggle("hidden", Boolean(activeAdmin));
  $("adminAuthHeader").classList.toggle("hidden", Boolean(activeAdmin));
  $("adminDashboard").classList.toggle("hidden", !activeAdmin);
  if (!activeAdmin) updateAdminLoginFields();
}

function setMobileAdminSidebarOpen(open, restoreFocus = true) {
  if (open && !window.matchMedia("(max-width: 680px)").matches) return;
  document.body.classList.toggle("admin-sidebar-open", open);
  const toggle = $("adminSidebarToggle");
  const backdrop = $("adminSidebarBackdrop");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Fermer le menu d’administration" : "Ouvrir le menu d’administration");
  toggle.innerHTML = `<i class="fa-solid ${open ? "fa-xmark" : "fa-bars"}" aria-hidden="true"></i>`;
  backdrop.setAttribute("aria-hidden", String(!open));
  if (open) {
    $("adminTabs").querySelector(".admin-tab:not(.hidden)")?.focus({ preventScroll: true });
  } else if (restoreFocus && window.matchMedia("(max-width: 680px)").matches) {
    toggle.focus();
  }
}

function showVisitorWelcome() {
  if (visitorOnboardingCompleted || activeAdmin) return;
  const modal = $("visitorWelcomeModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  modal.setAttribute("aria-hidden", "false");
  $("visitorName").focus();
}

function closeVisitorWelcome() {
  const modal = $("visitorWelcomeModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  modal.setAttribute("aria-hidden", "true");
}

function closeAdminModal() {
  setMobileAdminSidebarOpen(false, false);
  $("dashboardModal").classList.add("hidden");
  $("dashboardModal").setAttribute("aria-hidden", "true");
  document.body.classList.remove("admin-mode");
  if (location.hash === "#admin") {
    history.replaceState(null, "", `${location.pathname}${location.search}#accueil`);
  }
  showVisitorWelcome();
}

async function setAdminSidebarAvatar(path) {
  const image = $("adminSidebarAvatar");
  const fallbackIcon = image.nextElementSibling;
  if (!path) {
    image.removeAttribute("src");
    image.classList.add("hidden");
    fallbackIcon.classList.remove("hidden");
    return "";
  }
  const imageUrl = await getProfileImageURL(path);
  image.src = imageUrl;
  image.classList.remove("hidden");
  fallbackIcon.classList.add("hidden");
  return imageUrl;
}

function restoreAdminProfilePhotoPreview() {
  const sidebarAvatar = $("adminSidebarAvatar");
  const preview = $("adminProfileAvatarPreview");
  const fallbackIcon = preview.nextElementSibling;
  if (sidebarAvatar.classList.contains("hidden")) {
    preview.removeAttribute("src");
    preview.classList.add("hidden");
    fallbackIcon.classList.remove("hidden");
  } else {
    preview.src = sidebarAvatar.src;
    preview.classList.remove("hidden");
    fallbackIcon.classList.add("hidden");
  }
}

function openAdminProfileModal() {
  if (!activeAdmin || !activeAdminProfile) return;
  setMobileAdminSidebarOpen(false, false);
  $("adminProfileName").value = activeAdminProfile.name || "";
  $("adminProfileEmail").value = activeAdmin.email || "";
  $("adminProfilePhone").value = activeAdminProfile.phone || "";
  $("adminProfileRole").textContent = `Rôle : ${adminRoleLabels[activeAdmin.role]}`;
  $("adminCurrentPassword").value = "";
  $("adminNewPassword").value = "";
  $("adminConfirmNewPassword").value = "";
  $("adminProfilePhoto").value = "";
  $("adminProfileFeedback").textContent = "";
  $("adminProfileFeedback").classList.remove("is-success");
  restoreAdminProfilePhotoPreview();
  $("adminProfileModal").classList.remove("hidden");
  $("adminProfileModal").setAttribute("aria-hidden", "false");
  $("adminProfileName").focus();
}

function closeAdminProfileModal() {
  const modal = $("adminProfileModal");
  if (modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  if (adminProfilePreviewObjectUrl) {
    URL.revokeObjectURL(adminProfilePreviewObjectUrl);
    adminProfilePreviewObjectUrl = null;
  }
  $("adminProfileSettings").focus();
}

function previewAdminProfilePhoto() {
  const file = $("adminProfilePhoto").files[0];
  const feedback = $("adminProfileFeedback");
  if (!file) return;
  try {
    fileExtension(file);
  } catch (error) {
    $("adminProfilePhoto").value = "";
    if (adminProfilePreviewObjectUrl) URL.revokeObjectURL(adminProfilePreviewObjectUrl);
    adminProfilePreviewObjectUrl = null;
    restoreAdminProfilePhotoPreview();
    feedback.textContent = error.message;
    return;
  }
  if (adminProfilePreviewObjectUrl) URL.revokeObjectURL(adminProfilePreviewObjectUrl);
  adminProfilePreviewObjectUrl = URL.createObjectURL(file);
  const preview = $("adminProfileAvatarPreview");
  preview.src = adminProfilePreviewObjectUrl;
  preview.classList.remove("hidden");
  preview.nextElementSibling.classList.add("hidden");
  feedback.textContent = "";
}

async function saveAdminProfile(event) {
  event.preventDefault();
  const submitButton = $("saveAdminProfile");
  const feedback = $("adminProfileFeedback");
  const name = $("adminProfileName").value.trim();
  const phone = $("adminProfilePhone").value.trim();
  const currentPassword = $("adminCurrentPassword").value;
  const newPassword = $("adminNewPassword").value;
  const confirmation = $("adminConfirmNewPassword").value;
  const passwordChangeRequested = Boolean(currentPassword || newPassword || confirmation);
  const photoFile = $("adminProfilePhoto").files[0];
  const offlineProfileOnly = navigator.onLine === false && !photoFile && !passwordChangeRequested;
  const previousPhotoPath = activeAdminProfile?.profilePhotoPath || "";
  let uploadedPhotoPath = "";
  let profileSaved = false;
  let warning = "";

  feedback.textContent = "";
  feedback.classList.remove("is-success");
  if (!activeAdmin || !activeAdminProfile) {
    feedback.textContent = "La session n’est plus active. Reconnectez-vous puis réessayez.";
    return;
  }
  if (name.length < 2 || name.length > 100) {
    feedback.textContent = "Le nom complet doit contenir entre 2 et 100 caractères.";
    return;
  }
  if (passwordChangeRequested) {
    if (!currentPassword || !newPassword || !confirmation) {
      feedback.textContent = "Remplissez les trois champs pour changer le mot de passe.";
      return;
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      feedback.textContent = "Le nouveau mot de passe doit contenir entre 12 et 128 caractères.";
      return;
    }
    if (newPassword !== confirmation) {
      feedback.textContent = "La confirmation du nouveau mot de passe ne correspond pas.";
      return;
    }
  }

  submitButton.disabled = true;
  feedback.textContent = "Enregistrement du profil…";
  try {
    if (navigator.onLine === false && !offlineProfileOnly) {
      throw new Error("Reconnectez-vous à Internet pour modifier une photo ou un mot de passe.");
    }
    if (passwordChangeRequested) {
      await verifyCurrentPassword(activeAdmin.email, currentPassword);
    }
    if (photoFile) {
      uploadedPhotoPath = await uploadProfileImage(activeAdmin.uid, photoFile);
    }
    const updatedProfile = { name, phone };
    if (uploadedPhotoPath) updatedProfile.profilePhotoPath = uploadedPhotoPath;
    await updateDoc(doc(db, "userProfiles", activeAdmin.uid), updatedProfile);
    profileSaved = true;
    Object.assign(activeAdminProfile, updatedProfile);
    $("adminSignedInAs").textContent = name;
    $("adminSignedInAs").title = name;
    $("adminSession").setAttribute("aria-label", `Session active : ${name} — ${adminRoleLabels[activeAdmin.role]}`);
    $("adminSidebarName").textContent = name;
    $("adminProfileSettings").setAttribute("aria-label", `Paramètres du profil de ${name}`);

    if (uploadedPhotoPath) {
      try {
        const imageUrl = await setAdminSidebarAvatar(uploadedPhotoPath);
        const preview = $("adminProfileAvatarPreview");
        preview.src = imageUrl;
        preview.classList.remove("hidden");
        preview.nextElementSibling.classList.add("hidden");
      } catch (error) {
        console.error("La photo a été enregistrée, mais son aperçu n’a pas pu être chargé.", error);
        warning = "Le profil est enregistré, mais la photo ne peut pas être affichée pour le moment.";
      }
    }

    if (uploadedPhotoPath && previousPhotoPath) {
      try {
        await deleteProfileImage(previousPhotoPath);
      } catch (error) {
        console.error("La nouvelle photo est enregistrée, mais l’ancienne n’a pas pu être supprimée.", error);
        warning = "Le profil est enregistré, mais l’ancienne photo n’a pas pu être supprimée.";
      }
    }

    if (passwordChangeRequested) {
      try {
        await updatePassword(auth, newPassword);
      } catch (error) {
        throw new Error(`Le profil est enregistré, mais le mot de passe n’a pas été modifié : ${error.message}`);
      }
    }

    $("adminCurrentPassword").value = "";
    $("adminNewPassword").value = "";
    $("adminConfirmNewPassword").value = "";
    const successMessage = offlineProfileOnly
      ? "Profil enregistré sur cet appareil; il sera synchronisé au retour de la connexion."
      : warning || "Votre profil a été mis à jour.";
    feedback.textContent = successMessage;
    feedback.classList.add("is-success");
    showAdminMessage(successMessage);
    closeAdminProfileModal();
  } catch (error) {
    if (uploadedPhotoPath && !profileSaved) {
      try {
        await deleteProfileImage(uploadedPhotoPath);
      } catch (cleanupError) {
        console.error("La photo envoyée n’a pas pu être nettoyée après l’échec de la mise à jour du profil.", cleanupError);
      }
    }
    feedback.textContent = error.message || "Impossible d’enregistrer les modifications du profil.";
    showAdminMessage(feedback.textContent, true);
  } finally {
    submitButton.disabled = false;
  }
}

async function loadPublicVisitors() {
  const status = $("visitorsStatus");
  const list = $("adminVisitorsList");
  status.textContent = "Chargement des visiteurs…";
  status.classList.remove("text-red-300");
  try {
    const { data, error } = await supabaseClient
      .from("public_visitors")
      .select("name, phone, created_at")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw error;
    const todayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lubumbashi" });
    const today = todayFormatter.format(new Date());
    const registeredToday = data.filter((visitor) =>
      todayFormatter.format(new Date(visitor.created_at)) === today
    ).length;
    status.textContent = `${data.length} contact${data.length > 1 ? "s" : ""} affiché${data.length > 1 ? "s" : ""} (maximum 1 000) · ${registeredToday} aujourd’hui`;
    list.innerHTML = data.map((visitor) => `
      <article class="min-w-0 rounded-2xl border border-slate-800 bg-slate-800 p-4">
        <h5 class="break-words text-sm font-bold text-white">${escapeHtml(visitor.name)}</h5>
        <a href="tel:${escapeHtml(visitor.phone)}" class="mt-2 inline-flex items-center gap-2 text-xs font-semibold text-sky-300 hover:text-sky-200"><i class="fa-solid fa-phone" aria-hidden="true"></i>${escapeHtml(visitor.phone)}</a>
        <p class="mt-2 text-[10px] text-slate-400">Inscription : ${escapeHtml(formattedDate(new Date(visitor.created_at), true))}</p>
      </article>
    `).join("") || '<p class="text-xs text-slate-400">Aucun visiteur enregistré pour le moment.</p>';
  } catch (error) {
    status.textContent = `Impossible de charger les visiteurs : ${error.message}`;
    status.classList.add("text-red-300");
    list.innerHTML = "";
  }
}

async function authorizeAdmin(user) {
  $("adminAuthFeedback").textContent = "Vérification des droits d’accès…";
  try {
    const profileSnapshot = await getDoc(doc(db, "userProfiles", user.uid));
    const profile = profileSnapshot.exists() ? profileSnapshot.data() : null;
    if (!profile || profile.active !== true || profile.email !== user.email) {
      throw new Error("Aucun profil actif correspondant à ce compte.");
    }
    const role = profile.role;
    if (!["admin", "manager", "secretary"].includes(role)) {
      throw new Error("Le rôle associé à ce compte n’est pas reconnu.");
    }
    if (user.app_metadata?.mustChangePassword === true) {
      requiredPasswordChangeEmail = user.email;
      $("adminAuthPanel").classList.add("hidden");
      $("adminAuthHeader").classList.add("hidden");
      $("adminDashboard").classList.add("hidden");
      $("requiredPasswordChangePanel").classList.remove("hidden");
      return;
    }
    $("requiredPasswordChangePanel").classList.add("hidden");
    if (profileSnapshot.exists()) {
      await updateDoc(doc(db, "userProfiles", user.uid), { lastLoginAt: serverTimestamp() });
    }
    activeAdmin = { ...user, role };
    $("adminCatalogManagement").classList.toggle("hidden", role !== "admin");
    closeVisitorWelcome();
    $("adminAuthPanel").classList.add("hidden");
    $("adminAuthHeader").classList.add("hidden");
    $("adminDashboard").classList.remove("hidden");
    const displayName = profile?.name || user.email;
    $("adminSignedInAs").textContent = displayName;
    $("adminSignedInAs").title = displayName;
    activeAdminProfile = profile;
    $("adminSidebarName").textContent = displayName;
    $("adminProfileSettings").setAttribute("aria-label", `Paramètres du profil de ${displayName}`);
    try {
      await setAdminSidebarAvatar(profile.profilePhotoPath);
    } catch (error) {
      console.error("La photo de profil n’a pas pu être chargée.", error);
      showAdminMessage("La photo de profil n’a pas pu être chargée.", true);
    }
    $("adminRoleLabel").textContent = adminRoleLabels[role];
    $("adminSession").setAttribute("aria-label", `Session active : ${displayName} — ${adminRoleLabels[role]}`);
    $("adminAuthFeedback").textContent = "";
    if (role === "admin") {
      await Promise.all([seedCategoriesIfEmpty(), seedDefaultServicesIfMissing()]);
    }
    await loadPublicContent();
    await loadAdminProducts();
    await loadDailyReport();
    renderAdminContent();
    renderServices();
    if (["admin", "manager", "secretary"].includes(role)) {
      const { initializeManagement } = await import("./management.js");
      await initializeManagement(db, user, role, profile);
    }
    const allowedTabs = adminTabsByRole[role] || ["dashboard"];
    document.querySelectorAll(".admin-tab").forEach((button) => {
      button.classList.toggle("hidden", !allowedTabs.includes(button.dataset.adminTab));
    });
    document.querySelectorAll("[data-open-admin-tab]").forEach((button) => {
      button.classList.toggle("hidden", !allowedTabs.includes(button.dataset.openAdminTab));
    });
    document.querySelectorAll(".shop-tab").forEach((button) => {
      button.classList.toggle("hidden", !(shopTabsByRole[role] || []).includes(button.dataset.shopTab));
    });
    setAdminTab("dashboard");
    if (user.email) rememberAdminEmail(user.email);
  } catch (error) {
    activeAdmin = null;
    activeAdminProfile = null;
    setAdminSidebarAvatar("");
    $("adminSidebarName").textContent = "Mon compte";
    $("adminAuthPanel").classList.remove("hidden");
    $("adminAuthHeader").classList.remove("hidden");
    $("adminDashboard").classList.add("hidden");
    $("adminAuthFeedback").textContent = `Accès refusé : ${error.message}`;
    try { await signOut(auth); } catch (signOutError) {
      console.error("Impossible de fermer la session Supabase.", signOutError);
    }
  }
}

async function submitProduct(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  showAdminMessage("Enregistrement du produit…");
  let uploadedPath = "";
  try {
    if (activeAdmin?.role !== "admin") throw new Error("Seul un administrateur peut gérer le catalogue et ses prix.");
    const file = $("productImage").files[0];
    if (!file) throw new Error("Sélectionnez une image pour le produit.");
    fileExtension(file);
    const retailPrice = Number($("productRetailPrice").value);
    const wholesalePrice = Number($("productWholesalePrice").value);
    const initialStock = Number($("productInitialStock").value);
    const minimumStock = Number($("productMinimumStock").value);
    if (!Number.isFinite(retailPrice) || retailPrice < 0 || !Number.isFinite(wholesalePrice) || wholesalePrice < 0
      || !Number.isFinite(initialStock) || initialStock < 0
      || !Number.isFinite(minimumStock) || minimumStock < 0) {
      throw new Error("Vérifiez les deux prix, le stock de départ et le seuil d’alerte.");
    }
    const category = categories.find((item) => item.id === $("productCategory").value);
    if (!category) throw new Error("Choisissez une catégorie de marchandise.");

    if (!configured) {
      const id = localRecordId("product");
      const newProduct = {
        id,
        name: $("productName").value.trim(),
        description: $("productDescription").value.trim(),
        categoryId: category.id,
        price: retailPrice,
        retailPrice,
        wholesalePrice,
        currency: $("productCurrency").value,
        unit: $("productUnit").value.trim(),
        minimumStock,
        image: file,
        imageUrl: demoImageUrl({ id, image: file }),
        active: true,
        createdAt: new Date()
      };
      await saveDemoRecord("products", newProduct);
      await saveDemoRecord("inventory", { id, quantity: initialStock, updatedAt: new Date() });
      products = [...products, newProduct];
      form.reset();
      $("productInitialStock").value = "0";
      renderProductStockValue();
      renderProducts();
      renderAdminProducts();
      void loadInventory().catch((error) => showAdminMessage(error.message || "Impossible d’actualiser le stock.", true));
      showAdminMessage("Article ajouté avec ses deux prix et son stock initial sur cet appareil.");
      return;
    }

    const productRef = doc(collection(db, "products"));
    const inventoryRef = doc(db, "inventory", productRef.id);
    const movementRef = doc(collection(db, "movements"));
    const activityRef = doc(collection(db, "activityLogs"));
    const image = await uploadImage("products", file, productRef.id);
    uploadedPath = image.imagePath;
    await runTransaction(db, async (transaction) => {
      transaction.set(productRef, {
        name: $("productName").value.trim(),
        description: $("productDescription").value.trim(),
        categoryId: category.id,
        categoryName: category.name,
        price: retailPrice,
        retailPrice,
        wholesalePrice,
        currency: $("productCurrency").value,
        unit: $("productUnit").value.trim(),
        minimumStock,
        imageUrl: image.imageUrl,
        imagePath: image.imagePath,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      transaction.set(inventoryRef, {
        quantity: initialStock,
        lastMovementId: initialStock > 0 ? movementRef.id : null,
        updatedAt: serverTimestamp()
      });
      if (initialStock > 0) {
        transaction.set(movementRef, {
          productId: productRef.id,
          productName: $("productName").value.trim(),
          type: "entry",
          direction: null,
          quantity: initialStock,
          unit: $("productUnit").value.trim(),
          stockBefore: 0,
          stockAfter: initialStock,
          note: "Stock de départ",
          createdBy: activeAdmin.email,
          createdAt: serverTimestamp()
        });
      }
      transaction.set(activityRef, {
        action: "create", collection: "products", recordId: productRef.id,
        summary: `Création du produit ${$("productName").value.trim()}`,
        actorUid: activeAdmin.uid, actorEmail: activeAdmin.email,
        createdAt: serverTimestamp()
      });
    });
    const newProduct = {
      id: productRef.id,
      name: $("productName").value.trim(),
      description: $("productDescription").value.trim(),
      categoryId: category.id,
      categoryName: category.name,
      price: retailPrice,
      retailPrice,
      wholesalePrice,
      currency: $("productCurrency").value,
      unit: $("productUnit").value.trim(),
      minimumStock,
      imageUrl: image.imageUrl,
      imagePath: image.imagePath,
      active: true,
      createdAt: new Date()
    };
    products = [...products, newProduct];
    form.reset();
    $("productInitialStock").value = "0";
    renderProductStockValue();
    renderProducts();
    renderAdminProducts();
    void loadInventory().catch((error) => showAdminMessage(error.message || "Impossible d’actualiser le stock.", true));
    void loadDailyReport().catch((error) => showAdminMessage(error.message || "Impossible d’actualiser le rapport.", true));
    showAdminMessage("Produit publié avec ses deux prix et son stock initial.");
  } catch (error) {
    if (uploadedPath) {
      try {
        await deleteObject(ref(storage, uploadedPath));
      } catch (cleanupError) {
        console.error("Impossible de supprimer la photo après l’échec de la création du produit.", cleanupError);
      }
    }
    showAdminMessage(error.message || "Impossible d’ajouter le produit.", true);
  } finally {
    button.disabled = false;
  }
}

async function submitCategory(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const name = $("categoryName").value.trim();
  if (!name) return;
  try {
    if (activeAdmin?.role !== "admin") throw new Error("Seul un administrateur peut gérer les catégories.");
    if (categories.some((category) => category.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"))) {
      throw new Error("Cette catégorie existe déjà.");
    }
    if (!configured) {
      const newCategory = { id: localRecordId("category"), name, createdAt: new Date() };
      await saveDemoRecord("categories", newCategory);
      categories = [...categories, newCategory].sort((left, right) => left.name.localeCompare(right.name, "fr"));
    } else {
      const categoryRef = await addDoc(collection(db, "categories"), { name, createdAt: serverTimestamp() });
      categories = [...categories, { id: categoryRef.id, name }].sort((left, right) => left.name.localeCompare(right.name, "fr"));
    }
    form.reset();
    renderCategoryFilters();
    renderCategorySelects();
    renderAdminProducts();
    showAdminMessage("Catégorie ajoutée.");
  } catch (error) {
    showAdminMessage(error.message || "Impossible d’ajouter la catégorie.", true);
  }
}

async function submitService(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const name = $("serviceName").value.trim();
  const description = $("serviceDescription").value.trim();
  const file = $("serviceNewCoverFile").files[0];
  if (!name || !description || !file) {
    showAdminMessage("Saisissez le nom, la description et une image pour ce service.", true);
    return;
  }
  button.disabled = true;
  let uploadedPath = "";
  let serviceSaved = false;
  try {
    fileExtension(file);
    const existingNames = services.map((service) => service.name);
    if (existingNames.some((item) => item.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"))) {
      throw new Error("Ce service existe déjà.");
    }
    const serviceId = configured ? doc(collection(db, "services")).id : localRecordId("service");
    const createdAt = configured ? serverTimestamp() : new Date();
    let service;
    if (!configured) {
      service = { id: serviceId, name, description, image: file, active: true, createdAt };
      await saveDemoRecord("services", service);
      service.imageUrl = demoImageUrl(service);
      serviceSaved = true;
    } else {
      const image = await uploadImage("services", file, `${serviceId}-cover-${crypto.randomUUID()}`);
      uploadedPath = image.imagePath;
      service = { id: serviceId, name, description, ...image, active: true, createdAt };
      await setDoc(doc(db, "services", serviceId), {
        name, description, ...image, active: true, createdAt
      });
      serviceSaved = true;
    }
    services = [...services, service].sort((left, right) => left.name.localeCompare(right.name, "fr"));
    renderServices();
    form.reset();
    $("serviceEditForm").classList.add("hidden");
    showAdminMessage("Service publié et visible immédiatement sur le site.");
  } catch (error) {
    if (uploadedPath && !serviceSaved) {
      try {
        await deleteObject(ref(storage, uploadedPath));
      } catch (cleanupError) {
        console.error("Impossible de supprimer l’image après l’échec de la création du service.", cleanupError);
      }
    }
    showAdminMessage(error.message || "Impossible d’ajouter ce service.", true);
  } finally {
    button.disabled = false;
  }
}

async function submitServiceEdit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const service = services.find((item) => item.id === $("serviceEditTarget").value);
  const name = $("serviceEditName").value.trim();
  const description = $("serviceEditDescription").value.trim();
  const file = $("serviceEditCover").files[0];
  if (!service || !name || !description) {
    showAdminMessage("Vérifiez le nom et la description du service.", true);
    return;
  }
  button.disabled = true;
  let uploadedPath = "";
  let recordUpdated = false;
  let cleanupWarning = false;
  try {
    if (services.some((item) => item.id !== service.id
      && item.name.toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"))) {
      throw new Error("Un autre service porte déjà ce nom.");
    }
    if (file) fileExtension(file);
    const defaultName = service.defaultName
      || (starterServices.some((item) => item.name === service.name) ? service.name : undefined);
    let image = {};
    if (file && configured) {
      image = await uploadImage("services", file, `${service.id}-cover-${crypto.randomUUID()}`);
      uploadedPath = image.imagePath;
    } else if (file) {
      image = { image: file };
    }
    const changes = {
      name, description, ...(defaultName ? { defaultName } : {}),
      ...(file ? image : {}),
      updatedAt: configured ? serverTimestamp() : new Date()
    };
    if (!configured) {
      await saveDemoRecord("services", { ...service, ...changes });
      recordUpdated = true;
    } else {
      await updateDoc(doc(db, "services", service.id), {
        ...changes
      });
      recordUpdated = true;
      if (file && service.imagePath && service.imagePath !== image.imagePath) {
        try {
          await deleteObject(ref(storage, service.imagePath));
        } catch (error) {
          console.error("L’image du service a été mise à jour, mais l’ancienne image n’a pas pu être supprimée.", error);
          cleanupWarning = true;
        }
      }
    }
    services = services.map((item) => item.id === service.id
      ? { ...item, ...changes, ...(file && !configured ? { imageUrl: refreshDemoImageUrl({ ...item, ...changes }) } : {}) }
      : item).sort((left, right) => left.name.localeCompare(right.name, "fr"));
    renderServices();
    $("serviceEditForm").classList.add("hidden");
    form.reset();
    showAdminMessage(
      cleanupWarning ? "Service mis à jour. Le nettoyage de l’ancienne image a échoué." : "Service mis à jour.",
      cleanupWarning
    );
  } catch (error) {
    if (uploadedPath && !recordUpdated) {
      try {
        await deleteObject(ref(storage, uploadedPath));
      } catch (cleanupError) {
        console.error("Impossible de supprimer la nouvelle image après l’échec de sa mise à jour.", cleanupError);
      }
    }
    showAdminMessage(error.message || "Impossible de modifier ce service.", true);
  } finally {
    button.disabled = false;
  }
}

async function submitServiceImage(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const file = $("serviceImageFile").files[0];
  const imageId = $("serviceImageId").value;
  const existingImage = galleryImages.find((image) => image.id === imageId);
  if (!file && !existingImage) return showAdminMessage("Sélectionnez une image.", true);
  let uploadedPath = "";
  let recordSaved = false;
  let cleanupWarning = false;
  const submitButton = $("serviceImageSubmit");
  submitButton.disabled = true;
  try {
    if (file) fileExtension(file);
    const imageData = {
      category: $("serviceImageCategory").value,
      label: $("serviceImageLabel").value.trim(),
      description: $("serviceImageDescription").value.trim(),
      updatedAt: configured ? serverTimestamp() : new Date()
    };
    if (!configured) {
      const savedImage = {
        ...(existingImage || {}),
        id: imageId || localRecordId("service-image"),
        ...imageData,
        ...(file ? { image: file } : {}),
        createdAt: existingImage?.createdAt || new Date()
      };
      await saveDemoRecord("serviceImages", savedImage);
      recordSaved = true;
      const localImage = {
        ...savedImage,
        imageUrl: file ? refreshDemoImageUrl(savedImage) : existingImage?.imageUrl || "",
        src: file ? demoObjectUrls.get(savedImage.id) : existingImage?.src || ""
      };
      galleryImages = [...galleryImages.filter((image) => image.id !== savedImage.id), localImage];
      renderGallery();
      renderServices();
      setStatus("galleryStatus", `${starterImages.length + galleryImages.length} images de réalisations`);
      renderAdminContent();
      form.reset();
      $("serviceImageId").value = "";
      $("serviceImageFile").required = true;
      $("serviceImageSubmit").textContent = "Publier la réalisation";
      showAdminMessage(existingImage ? "Réalisation mise à jour." : "Photo ajoutée à la galerie du service.");
      return;
    }
    const imageDoc = existingImage ? doc(db, "serviceImages", existingImage.id) : doc(collection(db, "serviceImages"));
    let uploadedImage = {};
    if (file) {
      uploadedImage = await uploadImage("services", file, `${imageDoc.id}-${crypto.randomUUID()}`);
      uploadedPath = uploadedImage.imagePath;
    }
    const record = {
      ...imageData,
      ...(file ? uploadedImage : {}),
      ...(!existingImage ? { createdAt: serverTimestamp() } : {})
    };
    if (existingImage) await updateDoc(imageDoc, record);
    else await setDoc(imageDoc, record);
    recordSaved = true;
    if (file && existingImage?.imagePath && existingImage.imagePath !== uploadedImage.imagePath) {
      try {
        await deleteObject(ref(storage, existingImage.imagePath));
      } catch (error) {
        console.error("La réalisation a été mise à jour, mais l’ancienne image n’a pas pu être supprimée.", error);
        cleanupWarning = true;
      }
    }
    const savedImage = {
      ...existingImage,
      ...record,
      id: imageDoc.id,
      src: record.imageUrl || existingImage?.imageUrl || existingImage?.src || ""
    };
    galleryImages = [...galleryImages.filter((image) => image.id !== savedImage.id), savedImage];
    renderGallery();
    renderServices();
    setStatus("galleryStatus", `${starterImages.length + galleryImages.length} images de réalisations`);
    renderAdminContent();
    form.reset();
    $("serviceImageId").value = "";
    $("serviceImageFile").required = true;
    $("serviceImageSubmit").textContent = "Publier la réalisation";
    showAdminMessage(
      cleanupWarning
        ? "Réalisation mise à jour, mais l’ancienne image n’a pas pu être supprimée."
        : existingImage ? "Réalisation mise à jour." : "Réalisation publiée dans la galerie.",
      cleanupWarning
    );
  } catch (error) {
    if (uploadedPath && !recordSaved) {
      try {
        await deleteObject(ref(storage, uploadedPath));
      } catch (cleanupError) {
        console.error("Impossible de supprimer l’image après l’échec de sa publication.", cleanupError);
      }
    }
    showAdminMessage(error.message || "Impossible d’enregistrer la réalisation.", true);
  } finally {
    submitButton.disabled = false;
  }
}

async function submitNews(event) {
  event.preventDefault();
  const form = event.currentTarget;
  let uploadedPath = "";
  let createdNewsId = "";
  try {
    const newsRef = configured ? doc(collection(db, "news")) : null;
    createdNewsId = configured ? newsRef.id : localRecordId("news");
    let image = {};
    const file = $("newsImage").files[0];
    const sourceImage = !file
      ? getAdminGalleryImages().find((item) => item.id === $("newsSourceImageId").value)
      : null;
    if (file) {
      fileExtension(file);
      if (!configured) {
        image = { image: file };
      } else {
        image = await uploadImage("news", file, newsRef.id);
        uploadedPath = image.imagePath;
      }
    } else if (sourceImage) {
      image = {
        imageUrl: sourceImage.src,
        ...(sourceImage.imagePath ? { imagePath: sourceImage.imagePath } : {}),
        ...(sourceImage.image ? { image: sourceImage.image } : {}),
        ...(!sourceImage.isDefault ? { galleryImageId: sourceImage.id } : {})
      };
    }
    const createdAt = configured ? serverTimestamp() : new Date();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const newsRecord = {
      title: $("newsTitle").value.trim(),
      category: $("newsCategory").value.trim(),
      excerpt: $("newsExcerpt").value.trim(),
      ...image,
      published: true,
      archived: false,
      createdAt,
      expiresAt
    };
    if (!configured) await saveDemoRecord("news", { ...newsRecord, id: createdNewsId });
    else await setDoc(newsRef, newsRecord);
    const savedNews = {
      ...newsRecord,
      id: createdNewsId,
      imageUrl: image.imageUrl || (image.image ? demoImageUrl({ id: createdNewsId, image: image.image }) : "")
    };
    newsItems = [savedNews, ...newsItems];
    form.reset();
    $("newsSourceImagePreview").classList.add("hidden");
    $("newsSourceImagePreview").innerHTML = "";
    renderNews();
    renderAdminContent();
    scheduleNewsExpiry();
    showAdminMessage("Actualité publiée.");
  } catch (error) {
    if (uploadedPath) {
      try {
        await deleteObject(ref(storage, uploadedPath));
      } catch (cleanupError) {
        console.error(`Impossible de supprimer l’image de l’actualité ${createdNewsId}.`, cleanupError);
      }
    }
    showAdminMessage(error.message || "Impossible de publier l’actualité.", true);
  }
}

function setupEvents() {
  $("year").textContent = String(new Date().getFullYear());
  $("serviceImageCategory").innerHTML = serviceCategories.map((name) =>
    `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`
  ).join("");
  $("reportDate").value = kinshasaToday();
  const updateProductStockValue = () => {
    renderProductStockValue();
  };
  ["productInitialStock", "productRetailPrice", "productWholesalePrice", "productCurrency", "productMinimumStock"].forEach((id) =>
    $(id).addEventListener("input", updateProductStockValue)
  );
  $("productCurrency").addEventListener("change", updateProductStockValue);
  updateProductStockValue();

  $("heroImageTarget").addEventListener("change", (event) => {
    const target = heroSlides.find((slide) => slide.id === event.target.value);
    $("heroImageDescription").value = target?.description || "";
    updateHeroLimitStatus();
  });
  $("serviceCardsGrid").addEventListener("click", (event) => {
    const card = event.target.closest("[data-service-card]");
    if (card) openServiceDetails(card);
  });
  $("serviceCardsGrid").addEventListener("keydown", (event) => {
    if (!["Enter", " "].includes(event.key)) return;
    const card = event.target.closest('[data-service-card][role="button"]');
    if (!card) return;
    event.preventDefault();
    openServiceDetails(card);
  });
  $("closeServiceDetails").addEventListener("click", closeServiceDetails);
  $("serviceDetailsModal").addEventListener("click", (event) => {
    if (event.target === $("serviceDetailsModal")) closeServiceDetails();
  });
  $("closeAdminImagePreview").addEventListener("click", closeAdminImagePreview);
  $("adminImagePreviewModal").addEventListener("click", (event) => {
    if (event.target === $("adminImagePreviewModal")) closeAdminImagePreview();
  });
  document.addEventListener("click", (event) => {
    const previewButton = event.target.closest("[data-admin-image-preview]");
    if (previewButton) {
      openAdminImagePreview(
        previewButton.dataset.previewSrc,
        previewButton.dataset.previewTitle,
        previewButton.dataset.previewCaption
      );
    }
  });
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.setInterval(() => showHeroSlide(heroIndex + 1), 6000);
  }

  const menuButton = $("mobileMenuButton");
  const mobileNavigation = $("mobileNavigation");
  const closeMobileMenu = () => {
    mobileNavigation.classList.add("hidden");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Ouvrir le menu");
    menuButton.innerHTML = '<i class="fa-solid fa-bars" aria-hidden="true"></i>';
  };
  menuButton.addEventListener("click", () => {
    const opening = menuButton.getAttribute("aria-expanded") !== "true";
    menuButton.setAttribute("aria-expanded", String(opening));
    menuButton.setAttribute("aria-label", opening ? "Fermer le menu" : "Ouvrir le menu");
    menuButton.innerHTML = `<i class="fa-solid ${opening ? "fa-xmark" : "fa-bars"}" aria-hidden="true"></i>`;
    mobileNavigation.classList.toggle("hidden", !opening);
  });
  mobileNavigation.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMobileMenu));
  $("closeAdminModal").addEventListener("click", closeAdminModal);
  $("adminSidebarToggle").addEventListener("click", () => {
    setMobileAdminSidebarOpen(!document.body.classList.contains("admin-sidebar-open"));
  });
  $("adminSidebarClose").addEventListener("click", () => setMobileAdminSidebarOpen(false));
  $("adminSidebarBackdrop").addEventListener("click", () => setMobileAdminSidebarOpen(false));
  $("adminProfileSettings").addEventListener("click", openAdminProfileModal);
  $("closeAdminProfileModal").addEventListener("click", closeAdminProfileModal);
  $("cancelAdminProfile").addEventListener("click", closeAdminProfileModal);
  $("adminProfileModal").addEventListener("click", (event) => {
    if (event.target === $("adminProfileModal")) closeAdminProfileModal();
  });
  $("adminProfilePhoto").addEventListener("change", previewAdminProfilePhoto);
  $("adminProfileForm").addEventListener("submit", saveAdminProfile);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeServiceDetails();
      closeAdminProfileModal();
      if (!$("adminImagePreviewModal").classList.contains("hidden")) closeAdminImagePreview();
      if (!$("offlineConflictModal").classList.contains("hidden") && !$("discardOfflineConflict").disabled) {
        closeOfflineConflictReview();
      }
      if (document.body.classList.contains("admin-sidebar-open")) setMobileAdminSidebarOpen(false);
    }
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 680 && document.body.classList.contains("admin-sidebar-open")) {
      setMobileAdminSidebarOpen(false, false);
    }
  });

  $("productCategoryFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-category-filter]");
    if (!button) return;
    selectedCategory = button.dataset.categoryFilter;
    renderCategoryFilters();
    renderProducts();
  });
  $("productSearch").addEventListener("input", renderProducts);
  $("productPrevBtn").addEventListener("click", () => $("productsGrid").scrollBy({ left: -320, behavior: "smooth" }));
  $("productNextBtn").addEventListener("click", () => $("productsGrid").scrollBy({ left: 320, behavior: "smooth" }));

  $("contactForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const text = [
      "Bonjour ATP, je souhaite vous contacter.",
      "",
      `Nom : ${values.get("nom")}`,
      `Message : ${values.get("message")}`
    ].join("\n");
    window.open(`https://wa.me/243990255128?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    $("formFeedback").textContent = `Merci ${values.get("nom")} ! Votre message est prêt à être envoyé sur WhatsApp.`;
    form.reset();
  });

  $("visitorWelcomeForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $("visitorWelcomeSubmit");
    const name = $("visitorName").value.trim();
    const phone = $("visitorPhone").value.trim();
    const phoneDigits = phone.replace(/\D/g, "");
    const feedback = $("visitorWelcomeFeedback");
    feedback.textContent = "";
    feedback.classList.remove("text-emerald-700");
    feedback.classList.add("text-red-600");
    if (name.length < 2 || name.length > 100) {
      feedback.textContent = "Saisissez votre nom complet (2 à 100 caractères).";
      return;
    }
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      feedback.textContent = "Saisissez un numéro de téléphone valide avec son indicatif si nécessaire.";
      return;
    }
    if (!/^[+0-9().\s-]+$/.test(phone)) {
      feedback.textContent = "Le numéro ne peut contenir que des chiffres, espaces et signes de téléphone.";
      return;
    }
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner mr-2 animate-spin" aria-hidden="true"></i>Enregistrement…';
    try {
      if (!configured) throw new Error("L’enregistrement des visiteurs nécessite la configuration de Supabase.");
      await registerPublicVisitor(name, phone);
      rememberVisitorOnboarding();
      feedback.classList.remove("text-red-600");
      feedback.classList.add("text-emerald-700");
      feedback.textContent = "Merci ! Vos coordonnées ont été transmises à l’équipe ATP.";
      window.setTimeout(closeVisitorWelcome, 700);
      form.reset();
    } catch (error) {
      feedback.textContent = `Impossible d’enregistrer vos coordonnées : ${error.message}`;
    } finally {
      button.disabled = false;
      button.textContent = "Continuer vers le site";
    }
  });
  const openAdminLogin = () => {
    location.hash = "#admin";
    openAdminModal();
  };
  $("openAdminFromWelcome").addEventListener("click", openAdminLogin);
  $("openAdminFromFooter").addEventListener("click", openAdminLogin);
  $("adminChangeAccountBtn").addEventListener("click", () => {
    $("adminRememberedAccount").classList.add("hidden");
    $("adminChangeAccountBtn").classList.add("hidden");
    $("adminEmailField").classList.remove("hidden");
    $("adminEmail").required = true;
    $("adminEmail").focus();
  });

  $("adminAuthForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!configured) {
      $("adminAuthFeedback").textContent = "Configurez d’abord Supabase. Aucun mot de passe de démonstration n’est accepté.";
      return;
    }
    $("adminLoginBtn").disabled = true;
    $("adminAuthFeedback").textContent = "Connexion en cours…";
    try {
      await signInWithEmailAndPassword(auth, $("adminEmail").value.trim(), $("adminPassword").value);
    } catch (error) {
      $("adminAuthFeedback").textContent = error.code === "auth/invalid-credential"
        ? "Adresse e-mail ou mot de passe incorrect."
        : `Connexion impossible : ${error.message}`;
    } finally {
      $("adminLoginBtn").disabled = false;
    }
  });
  $("requiredPasswordChangeForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = String(values.get("password") || "");
    const confirmation = String(values.get("confirmPassword") || "");
    const button = form.querySelector('button[type="submit"]');
    const feedback = $("requiredPasswordChangeFeedback");
    if (password !== confirmation) {
      feedback.textContent = "Les deux mots de passe ne correspondent pas.";
      showToast(feedback.textContent, true);
      return;
    }
    if (navigator.onLine === false) {
      feedback.textContent = "Une connexion Internet est nécessaire pour modifier le mot de passe.";
      showToast(feedback.textContent, true);
      return;
    }
    button.disabled = true;
    feedback.textContent = "Mise à jour sécurisée du mot de passe…";
    try {
      const { error } = await supabaseClient.functions.invoke("complete-collaborator-password", {
        body: { password }
      });
      if (error) {
        let message = error.message || "Impossible de modifier le mot de passe.";
        if (error.context && typeof error.context.json === "function") {
          const details = await error.context.json().catch(() => null);
          if (details?.error) message = details.error;
        }
        throw new Error(message);
      }
      await signInWithEmailAndPassword(auth, requiredPasswordChangeEmail, password);
      form.reset();
      feedback.textContent = "";
      showToast("Mot de passe mis à jour. Connexion à votre espace…");
    } catch (error) {
      feedback.textContent = error.message || "Impossible de modifier le mot de passe.";
      showToast(feedback.textContent, true);
    } finally {
      button.disabled = false;
    }
  });
  $("adminResetPasswordBtn").addEventListener("click", async () => {
    if (!configured) return;
    const email = $("adminEmail").value.trim();
    if (!email) {
      $("adminAuthFeedback").textContent = "Saisissez votre adresse e-mail pour recevoir un lien de réinitialisation.";
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      $("adminAuthFeedback").textContent = "Si le compte existe, un lien de réinitialisation sera envoyé.";
    } catch (error) {
      $("adminAuthFeedback").textContent = `Réinitialisation impossible : ${error.message}`;
    }
  });
  $("adminLogoutBtn").addEventListener("click", () => {
    if (configured) {
      signOut(auth).catch((error) => showAdminMessage(error.message, true));
      return;
    }
    activeAdmin = null;
    activeAdminProfile = null;
    setAdminSidebarAvatar("");
    $("adminSidebarName").textContent = "Mon compte";
    $("adminPassword").value = "";
    $("adminAuthPanel").classList.remove("hidden");
    $("adminAuthHeader").classList.remove("hidden");
    $("adminDashboard").classList.add("hidden");
    $("adminAuthFeedback").textContent = "";
    updateAdminLoginFields();
  });
  $("heroImageForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const file = $("heroImageFile").files[0];
    button.disabled = true;
    showAdminMessage("Enregistrement de l’image…");
    try {
      if (!file) throw new Error("Sélectionnez une image pour le carrousel.");
      fileExtension(file);
      const description = $("heroImageDescription").value.trim();
      if (!description) throw new Error("Saisissez une courte description.");
      const targetId = $("heroImageTarget").value;
      const target = heroSlides.find((slide) => slide.id === targetId);
      if (!target && heroSlides.length >= MAX_HERO_SLIDES) {
        throw new Error("Le carrousel est limité à 6 images. Remplacez une diapositive existante.");
      }
      const savedSlide = await saveHeroUpload({
        id: target?.id || `hero-${Date.now()}-${crypto.randomUUID()}`,
        description,
        image: file,
        createdAt: target?.createdAt || Date.now(),
        isExisting: Boolean(target && !target.isDefault)
      });
      let src = savedSlide.imageUrl;
      if (!configured) {
        src = URL.createObjectURL(file);
        heroObjectUrls.push(src);
      }
      const slide = {
        id: savedSlide.id,
        description: savedSlide.description,
        createdAt: savedSlide.createdAt,
        imageUrl: savedSlide.imageUrl,
        imagePath: savedSlide.imagePath,
        src,
        isDefault: false
      };
      const existingIndex = heroSlides.findIndex((item) => item.id === slide.id);
      if (existingIndex >= 0) heroSlides.splice(existingIndex, 1, slide);
      else heroSlides.push(slide);
      form.reset();
      renderHeroSlides();
      showAdminMessage(savedSlide.warning || (target ? "Diapositive remplacée et description mise à jour." : "Nouvelle diapositive ajoutée au carrousel."), Boolean(savedSlide.warning));
    } catch (error) {
      showAdminMessage(error.message || "Impossible d’ajouter cette image.", true);
    } finally {
      button.disabled = false;
    }
  });
  $("heroImageList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-delete-hero]");
    if (!button) return;
    try {
      const result = await deleteHeroUpload(button.dataset.deleteHero);
      await loadHeroSlides();
      showAdminMessage(result?.warning || "Image retirée du carrousel.", Boolean(result?.warning));
    } catch (error) {
      showAdminMessage(error.message || "Impossible de supprimer cette image.", true);
    }
  });
  $("productForm").addEventListener("submit", submitProduct);
  $("categoryForm").addEventListener("submit", submitCategory);
  $("serviceForm").addEventListener("submit", submitService);
  $("serviceEditTarget").addEventListener("change", renderServiceEditForm);
  $("serviceEditForm").addEventListener("submit", submitServiceEdit);
  $("cancelServiceEditBtn").addEventListener("click", () => {
    $("serviceEditForm").reset();
    $("serviceEditForm").classList.add("hidden");
  });
  $("serviceImageForm").addEventListener("submit", submitServiceImage);
  $("newsForm").addEventListener("submit", submitNews);
  $("newsImage").addEventListener("change", () => {
    $("newsSourceImageId").value = "";
    $("newsSourceImagePreview").classList.add("hidden");
    $("newsSourceImagePreview").innerHTML = "";
  });

  document.querySelectorAll(".admin-tab").forEach((button) =>
    button.addEventListener("click", () => {
      setAdminTab(button.dataset.adminTab);
      if (document.body.classList.contains("admin-sidebar-open")) setMobileAdminSidebarOpen(false);
      if (button.dataset.adminTab === "visiteurs") loadPublicVisitors();
    })
  );
  document.querySelectorAll(".shop-tab").forEach((button) =>
    button.addEventListener("click", () => setShopTab(button.dataset.shopTab))
  );
  document.querySelectorAll("[data-open-admin-tab]").forEach((button) =>
    button.addEventListener("click", () => setAdminTab(button.dataset.openAdminTab))
  );
  document.querySelectorAll("[data-back-to-admin]").forEach((button) =>
    button.addEventListener("click", () => setAdminTab("dashboard"))
  );
  $("reportDate").addEventListener("change", () =>
    loadDailyReport().catch((error) => setStatus("reportStatus", `Erreur du rapport : ${error.message}`, true))
  );
  $("refreshVisitorsBtn").addEventListener("click", loadPublicVisitors);

  $("adminProductList").addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-price-form]");
    if (!form) return;
    event.preventDefault();
    try {
      if (activeAdmin?.role !== "admin") throw new Error("Seul un administrateur peut modifier les prix.");
      const values = new FormData(form);
      const retailPrice = Number(values.get("retailPrice"));
      const wholesalePrice = Number(values.get("wholesalePrice"));
      if (!Number.isFinite(retailPrice) || retailPrice < 0
        || !Number.isFinite(wholesalePrice) || wholesalePrice < 0) {
        throw new Error("Saisissez deux prix valides.");
      }
      const priceData = { price: retailPrice, retailPrice, wholesalePrice, updatedAt: configured ? serverTimestamp() : new Date() };
      if (!configured) {
        const product = (await getDemoRecords("products")).find((item) => item.id === form.dataset.priceForm);
        if (!product) throw new Error("Article introuvable.");
        await saveDemoRecord("products", { ...product, ...priceData });
      } else {
        await updateDoc(doc(db, "products", form.dataset.priceForm), priceData);
      }
      await loadProducts();
      await loadAdminProducts();
      showAdminMessage("Prix de détail et prix de gros mis à jour.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible de modifier le prix.", true);
    }
  });
  $("adminProductList").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-toggle-product]");
    if (!button) return;
    try {
      if (activeAdmin?.role !== "admin") throw new Error("Seul un administrateur peut publier ou retirer un article.");
      const active = button.dataset.active !== "true";
      if (!configured) {
        const product = (await getDemoRecords("products")).find((item) => item.id === button.dataset.toggleProduct);
        if (!product) throw new Error("Article introuvable.");
        await saveDemoRecord("products", { ...product, active, updatedAt: new Date() });
      } else {
        await updateDoc(doc(db, "products", button.dataset.toggleProduct), { active, updatedAt: serverTimestamp() });
      }
      await loadProducts();
      await loadAdminProducts();
      showAdminMessage(active ? "Produit remis en ligne." : "Produit retiré de la boutique.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible de modifier le produit.", true);
    }
  });
  $("adminCategories").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-delete-category]");
    if (!button) return;
    try {
      if (activeAdmin?.role !== "admin") throw new Error("Seul un administrateur peut gérer les catégories.");
      const linkedProduct = products.some((product) => product.categoryId === button.dataset.deleteCategory);
      if (linkedProduct) throw new Error("Cette catégorie contient encore des produits.");
      if (!configured) await deleteDemoRecord("categories", button.dataset.deleteCategory);
      else await deleteDoc(doc(db, "categories", button.dataset.deleteCategory));
      await loadCategories();
      showAdminMessage("Catégorie supprimée.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible de supprimer la catégorie.", true);
    }
  });
  $("inventoryList").addEventListener("submit", async (event) => {
    const localStockForm = event.target.closest("[data-local-stock]");
    if (localStockForm) {
      event.preventDefault();
      try {
        const quantity = Number(new FormData(localStockForm).get("quantity"));
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error("Saisissez une quantité valide.");
        await saveDemoRecord("inventory", { id: localStockForm.dataset.localStock, quantity, updatedAt: new Date() });
        await loadInventory();
        showAdminMessage("Quantité disponible mise à jour.");
      } catch (error) {
        showAdminMessage(error.message || "Impossible de mettre à jour le stock.", true);
      }
      return;
    }
    const form = event.target.closest("[data-movement-form]");
    if (!form) return;
    event.preventDefault();
    const values = new FormData(form);
    try {
      const type = String(values.get("type"));
      await recordMovement(
        form.dataset.movementForm,
        type,
        Number(values.get("quantity")),
        String(values.get("note") || ""),
        String(values.get("direction")),
        String(values.get("customerName") || "")
      );
      form.reset();
      const customerField = form.querySelector("[data-customer-field]");
      customerField.classList.add("hidden");
      customerField.querySelector('[name="customerName"]').required = false;
      form.querySelector('[name="direction"]').disabled = true;
      await loadAdminProducts();
      await loadDailyReport();
      if (type === "sale" || type === "credit") await loadSalesHistory();
      if (type === "credit") await loadDebts();
      showAdminMessage("Mouvement enregistré dans l’inventaire.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible d’enregistrer ce mouvement.", true);
    }
  });
  $("inventoryList").addEventListener("change", (event) => {
    const form = event.target.closest("[data-movement-form]");
    if (!form || event.target.name !== "type") return;
    form.querySelector('[name="direction"]').disabled = event.target.value !== "correction";
    const customerField = form.querySelector("[data-customer-field]");
    const customerInput = customerField.querySelector('[name="customerName"]');
    const isCredit = event.target.value === "credit";
    customerField.classList.toggle("hidden", !isCredit);
    customerInput.required = isCredit;
  });
  $("debtsList").addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-repay-debt]");
    if (!form) return;
    event.preventDefault();
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"], button:not([type])');
    if (button) button.disabled = true;
    try {
      await recordDebtPayment(
        form.dataset.repayDebt,
        Math.round(Number(values.get("amount")) * 100) / 100,
        String(values.get("note") || "")
      );
      await loadDebts();
      showAdminMessage("Remboursement enregistré dans l’historique.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible d’enregistrer ce remboursement.", true);
    } finally {
      if (button) button.disabled = false;
    }
  });
  $("adminServiceList").addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-service]");
    if (editButton) {
      $("serviceEditTarget").value = editButton.dataset.editService;
      renderServiceEditForm();
      $("serviceEditForm").classList.remove("hidden");
      $("serviceEditForm").scrollIntoView({ behavior: "smooth", block: "center" });
      $("serviceEditName").focus();
      return;
    }
    const button = event.target.closest("[data-delete-service]");
    if (!button) return;
    const service = services.find((item) => item.id === button.dataset.deleteService);
    if (!service) return;
    try {
      if (galleryImages.some((image) =>
        [service.name, service.defaultName].filter(Boolean).includes(image.category)
      )) {
        throw new Error("Supprimez ou reclassez d’abord les réalisations liées à ce service.");
      }
      if (!configured) await deleteDemoRecord("services", service.id);
      else await deleteDoc(doc(db, "services", service.id));
      services = services.filter((item) => item.id !== service.id);
      renderServices();
      showAdminMessage("Service supprimé.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible de supprimer ce service.", true);
    }
  });
  const deleteNews = async (event) => {
    const button = event.target.closest("[data-delete-news]");
    if (!button) return;
    try {
      const item = newsItems.find((news) => news.id === button.dataset.deleteNews);
      if (configured && item?.imagePath && !item.galleryImageId) {
        await deleteObject(ref(storage, item.imagePath));
      }
      if (!configured) await deleteDemoRecord("news", button.dataset.deleteNews);
      else await deleteDoc(doc(db, "news", button.dataset.deleteNews));
      newsItems = newsItems.filter((news) => news.id !== button.dataset.deleteNews);
      renderNews();
      renderAdminContent();
      scheduleNewsExpiry();
      showAdminMessage("Actualité supprimée.");
    } catch (error) {
      showAdminMessage(error.message || "Impossible de supprimer l’actualité.", true);
    }
  };
  $("adminNewsList").addEventListener("click", deleteNews);
  $("adminNewsArchive").addEventListener("click", deleteNews);
  $("adminServiceImageList").addEventListener("click", async (event) => {
    const publishButton = event.target.closest("[data-publish-image-news]");
    if (publishButton) {
      const image = getAdminGalleryImages().find((item) => item.id === publishButton.dataset.publishImageNews);
      if (!image) return;
      const form = $("newsForm");
      if ($("newsTitle").value.trim() || $("newsExcerpt").value.trim()) {
        showAdminMessage("Enregistrez ou effacez le brouillon d’actualité avant de réutiliser une image.", true);
        return;
      }
      setAdminTab("actualites");
      $("newsTitle").value = image.label || "Réalisation ATP";
      $("newsCategory").value = "Réalisation";
      $("newsExcerpt").value = image.description || image.label || "Découvrez une réalisation de l’équipe ATP.";
      $("newsSourceImageId").value = image.id;
      $("newsSourceImagePreview").innerHTML = `<div class="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><img src="${escapeHtml(image.src)}" alt="" class="h-14 w-14 rounded-lg object-cover"><span class="text-xs font-semibold text-slate-700">Image réutilisée : ${escapeHtml(image.label || "Galerie ATP")}</span></div>`;
      $("newsSourceImagePreview").classList.remove("hidden");
      form.scrollIntoView({ behavior: "smooth", block: "start" });
      $("newsTitle").focus();
      showAdminMessage("Image ajoutée au formulaire d’actualité. Complétez et publiez le texte.");
      return;
    }
    const editButton = event.target.closest("[data-edit-image]");
    if (editButton) {
      const image = galleryImages.find((item) => item.id === editButton.dataset.editImage);
      if (!image) return;
      $("serviceImageId").value = image.id;
      $("serviceImageCategory").value = image.category;
      $("serviceImageLabel").value = image.label || "";
      $("serviceImageDescription").value = image.description || "";
      $("serviceImageFile").required = false;
      $("serviceImageSubmit").textContent = "Enregistrer les modifications";
      $("serviceImageForm").scrollIntoView({ behavior: "smooth", block: "center" });
      $("serviceImageLabel").focus();
      return;
    }
    const button = event.target.closest("[data-delete-image]");
    if (!button) return;
    const image = galleryImages.find((item) => item.id === button.dataset.deleteImage);
    if (!image) return;
    try {
      if (newsItems.some((item) => item.galleryImageId === image.id)) {
        throw new Error("Cette image est utilisée par une actualité. Supprimez d’abord l’actualité correspondante.");
      }
      if (configured && image.imagePath) await deleteObject(ref(storage, image.imagePath));
      if (!configured) await deleteDemoRecord("serviceImages", image.id);
      else await deleteDoc(doc(db, "serviceImages", image.id));
      galleryImages = galleryImages.filter((item) => item.id !== image.id);
      renderGallery();
      renderServices();
      setStatus("galleryStatus", `${starterImages.length + galleryImages.length} images de réalisations`);
      renderAdminContent();
      showAdminMessage("Réalisation supprimée.");
      $("serviceImageForm").reset();
      $("serviceImageId").value = "";
      $("serviceImageFile").required = true;
      $("serviceImageSubmit").textContent = "Publier la réalisation";
    } catch (error) {
      showAdminMessage(error.message || "Impossible de supprimer cette réalisation.", true);
    }
  });
}

setupEvents();
document.documentElement.dataset.atpAppReady = "true";
window.addEventListener("hashchange", () => {
  if (location.hash === "#admin") openAdminModal();
  else if (!$("dashboardModal").classList.contains("hidden")) {
    $("dashboardModal").classList.add("hidden");
    $("dashboardModal").setAttribute("aria-hidden", "true");
    document.body.classList.remove("admin-mode");
    showVisitorWelcome();
  }
});
if (location.hash === "#admin") openAdminModal();
document.querySelectorAll(".admin-tab").forEach((button) => {
  button.classList.toggle("hidden", !configured);
});
document.querySelectorAll(".shop-tab").forEach((button) => {
  button.classList.toggle("hidden", !configured);
});
if (!configured) {
  $("adminResetPasswordBtn").classList.add("hidden");
  $("adminAuthDescription").textContent = "L’espace privé nécessite Supabase Auth, la base de données et le stockage configurés.";
} else {
  $("adminResetPasswordBtn").classList.remove("hidden");
}
updateAdminLoginFields();
setupOfflineSync();
if (!configured) {
  setSupabaseUnavailable();
  $("adminAuthDescription").textContent = "Configurez Supabase pour utiliser l’authentification et les données de l’application.";
  $("adminAuthFeedback").textContent = "Aucun mode de stockage local n’est activé.";
  loadHeroSlides();
  if (location.hash !== "#admin") showVisitorWelcome();
} else {
  try {
    auth = getAuth(supabaseClient);
    db = supabaseClient;
    storage = getStorage(supabaseClient);
    loadHeroSlides();
    loadPublicContent();
    onAuthStateChanged(auth, (user) => {
      setOfflineUser(user?.uid);
      if (user) {
        authorizeAdmin(user);
      } else {
        activeAdmin = null;
        activeAdminProfile = null;
        setAdminSidebarAvatar("");
        $("adminSidebarName").textContent = "Mon compte";
        requiredPasswordChangeEmail = "";
        $("adminAuthPanel").classList.remove("hidden");
        $("adminAuthHeader").classList.remove("hidden");
        $("requiredPasswordChangePanel").classList.add("hidden");
        $("adminDashboard").classList.add("hidden");
        updateAdminLoginFields();
        if (location.hash !== "#admin") showVisitorWelcome();
      }
    });
  } catch (error) {
    console.error("Échec de l’initialisation Supabase.", error);
    setSupabaseUnavailable();
    $("adminAuthFeedback").textContent = "Impossible d’initialiser Supabase. Vérifiez supabase-config.js.";
  }
}
