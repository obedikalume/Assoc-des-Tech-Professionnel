import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { supabaseConfig } from "./supabase-config.js";
import {
  cacheCommittedChanges, cacheReadDocuments, deleteQueuedChange, markQueuedChangeConflict,
  queueOfflineChanges, readCachedCollection, readCachedDocument, readOfflineQueue,
  setOfflineScope
} from "./offline-store.js";

const supabaseUrl = new URL(supabaseConfig.url).origin;
export const configured = Boolean(
  supabaseUrl && supabaseConfig.publishableKey && !supabaseConfig.publishableKey.startsWith("REMPLACER")
);
export const supabaseClient = configured
  ? createClient(supabaseUrl, supabaseConfig.publishableKey)
  : null;

let currentOfflineUserId = null;

export function setOfflineUser(userId) {
  currentOfflineUserId = userId || null;
  setOfflineScope(currentOfflineUserId);
}

const database = () => {
  if (!supabaseClient) throw new Error("La configuration Supabase est manquante.");
  return supabaseClient;
};

const asError = (error) => {
  if (!error) return null;
  return new Error(error.message || "Erreur Supabase.");
};

function isNetworkFailure(error) {
  if (globalThis.navigator?.onLine === false || error instanceof TypeError) return true;
  return /failed to fetch|network|offline|connection|timed? out|load failed/i.test(String(error?.message || ""));
}

function announceOfflineStatus() {
  globalThis.dispatchEvent?.(new CustomEvent("atp:offline-queue-change"));
}

async function cacheOnlineResult(operation) {
  try {
    await operation();
  } catch (error) {
    console.error("La synchronisation du cache local a échoué.", error);
    globalThis.dispatchEvent?.(new CustomEvent("atp:offline-storage-error", {
      detail: { message: error.message || "Le cache local n’a pas pu être actualisé." }
    }));
  }
}

const normalizeUser = (user) => user ? { ...user, uid: user.id } : null;

export function collection(_database, name) {
  return { kind: "collection", name };
}

export function doc(databaseOrCollection, nameOrId, maybeId) {
  if (databaseOrCollection?.kind === "collection") {
    return { kind: "document", collection: databaseOrCollection.name, id: nameOrId || crypto.randomUUID() };
  }
  return { kind: "document", collection: nameOrId, id: maybeId };
}

export function where(field, operator, value) {
  return { kind: "where", field, operator, value };
}

export function orderBy(field, direction = "asc") {
  return { kind: "orderBy", field, direction };
}

export function limit(value) {
  return { kind: "limit", value };
}

export function query(collectionRef, ...constraints) {
  return { kind: "query", collection: collectionRef.name, constraints };
}

export const serverTimestamp = () => new Date().toISOString();
export const Timestamp = { fromDate: (date) => date };

function documentSnapshot(row, id) {
  const exists = Boolean(row) && row.deleted !== true;
  return {
    id,
    version: row?.version ?? null,
    exists: () => exists,
    data: () => exists ? row.data : undefined
  };
}

async function readCachedSnapshot(reference) {
  const cached = await readCachedDocument(reference.collection, reference.id);
  if (!cached) {
    throw new Error("Cette donnée n’a pas encore été chargée sur cet appareil. Reconnectez-vous puis réessayez.");
  }
  return documentSnapshot(cached, reference.id);
}

async function readDocument(reference) {
  try {
    const { data, error } = await database()
      .from("app_records")
      .select("record_id,data,version")
      .eq("collection_name", reference.collection)
      .eq("record_id", reference.id)
      .maybeSingle();
    if (error) {
      if (isNetworkFailure(error)) return readCachedSnapshot(reference);
      throw asError(error);
    }
    const snapshot = documentSnapshot(data, reference.id);
    await cacheOnlineResult(() => cacheReadDocuments(reference.collection, [{
      id: reference.id,
      data: data?.data || {},
      version: data?.version ?? null,
      exists: Boolean(data)
    }]));
    return snapshot;
  } catch (error) {
    if (isNetworkFailure(error)) return readCachedSnapshot(reference);
    throw error instanceof Error ? error : asError(error);
  }
}

export function getDoc(reference) {
  return readDocument(reference);
}

function queryValue(value) {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

async function readQuery(reference) {
  const client = database();
  const queryRef = reference.kind === "query"
    ? reference
    : { collection: reference.name, constraints: [] };
  let request = client.from("app_records")
    .select("record_id,collection_name,data,version,created_at,updated_at")
    .eq("collection_name", queryRef.collection);
  let maxRows = 1000;

  for (const constraint of queryRef.constraints) {
    if (constraint.kind === "where") {
      const column = constraint.field === "createdAt" ? "created_at"
        : constraint.field === "updatedAt" ? "updated_at"
          : `data->>${constraint.field}`;
      const value = queryValue(constraint.value);
      if (constraint.operator === "==") request = request.eq(column, value);
      else if (constraint.operator === "!=") request = request.neq(column, value);
      else if (constraint.operator === ">") request = request.gt(column, value);
      else if (constraint.operator === ">=") request = request.gte(column, value);
      else if (constraint.operator === "<") request = request.lt(column, value);
      else if (constraint.operator === "<=") request = request.lte(column, value);
      else throw new Error(`Opérateur de recherche non pris en charge : ${constraint.operator}`);
    } else if (constraint.kind === "orderBy") {
      const column = constraint.field === "createdAt" ? "created_at"
        : constraint.field === "updatedAt" ? "updated_at"
          : `data->>${constraint.field}`;
      request = request.order(column, { ascending: constraint.direction !== "desc" });
    } else if (constraint.kind === "limit") {
      maxRows = constraint.value;
    }
  }

  try {
    const { data, error } = await request.limit(maxRows);
    if (error) {
      if (isNetworkFailure(error)) return readOfflineQuery(queryRef, maxRows);
      throw asError(error);
    }
    await cacheOnlineResult(() => cacheReadDocuments(queryRef.collection, data.map((row) => ({
      id: row.record_id,
      data: row.data,
      version: row.version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      exists: true
    }))));
    return {
      docs: data.map((row) => documentSnapshot(row, row.record_id)),
      empty: data.length === 0,
      size: data.length
    };
  } catch (error) {
    if (isNetworkFailure(error)) return readOfflineQuery(queryRef, maxRows);
    throw error instanceof Error ? error : asError(error);
  }
}

async function readOfflineQuery(queryRef, maxRows) {
  const cachedRows = await readCachedCollection(queryRef.collection);
  if (!cachedRows.some((row) => row.marker)) {
    throw new Error("Cette rubrique n’a pas encore été chargée sur cet appareil. Reconnectez-vous puis réessayez.");
  }
  let rows = cachedRows.filter((row) => !row.deleted && !row.marker);
  for (const constraint of queryRef.constraints) {
    if (constraint.kind === "where") {
      rows = rows.filter((row) => {
        const fieldValue = constraint.field === "createdAt"
          ? row.data.createdAt || row.createdAt
          : constraint.field === "updatedAt"
            ? row.data.updatedAt || row.updatedAt
            : row.data[constraint.field];
        const left = queryValue(fieldValue);
        const right = queryValue(constraint.value);
        if (constraint.operator === "==") return left === right;
        if (constraint.operator === "!=") return left !== right;
        if (constraint.operator === ">") return left > right;
        if (constraint.operator === ">=") return left >= right;
        if (constraint.operator === "<") return left < right;
        if (constraint.operator === "<=") return left <= right;
        return false;
      });
    } else if (constraint.kind === "orderBy") {
      const direction = constraint.direction === "desc" ? -1 : 1;
      rows.sort((left, right) => {
        const leftValue = constraint.field === "createdAt"
          ? left.data.createdAt || left.createdAt
          : constraint.field === "updatedAt"
            ? left.data.updatedAt || left.updatedAt
            : left.data[constraint.field];
        const rightValue = constraint.field === "createdAt"
          ? right.data.createdAt || right.createdAt
          : constraint.field === "updatedAt"
            ? right.data.updatedAt || right.updatedAt
            : right.data[constraint.field];
        return String(leftValue ?? "").localeCompare(String(rightValue ?? ""), "fr") * direction;
      });
    }
  }
  rows = rows.slice(0, maxRows);
  return {
    docs: rows.map((row) => documentSnapshot(row, row.id)),
    empty: rows.length === 0,
    size: rows.length
  };
}

export function getDocs(reference) {
  return readQuery(reference);
}

function serializeChange(change) {
  return {
    collection_name: change.reference.collection,
    record_id: change.reference.id,
    action: change.action,
    data: change.data || {},
    merge: Boolean(change.merge),
    check_version: change.checkVersion,
    expected_version: change.expectedVersion
  };
}

async function commitToServer(changes) {
  if (!changes.length) return;
  const { error } = await database().rpc("commit_records", {
    p_changes: changes.map(serializeChange)
  });
  if (error) throw asError(error);
}

async function commitChanges(changes) {
  if (!changes.length) return;
  const serializedChanges = changes.map(serializeChange);
  if (globalThis.navigator?.onLine === false) {
    await queueOfflineChanges(serializedChanges);
    announceOfflineStatus();
    return;
  }
  try {
    await commitToServer(changes);
  } catch (error) {
    if (!isNetworkFailure(error)) throw error instanceof Error ? error : asError(error);
    await queueOfflineChanges(serializedChanges);
    announceOfflineStatus();
    return;
  }
  await cacheOnlineResult(() => cacheCommittedChanges(serializedChanges));
}

export async function getOfflineQueueState() {
  const items = await readOfflineQueue();
  return {
    pending: items.filter((item) => item.state === "pending").length,
    conflicts: items.filter((item) => item.state === "conflict").length,
    items
  };
}

async function refreshDocumentFromServer(collectionName, recordId) {
  const { data, error } = await database()
    .from("app_records")
    .select("record_id,data,version")
    .eq("collection_name", collectionName)
    .eq("record_id", recordId)
    .maybeSingle();
  if (error) throw asError(error);
  await cacheReadDocuments(collectionName, [{
    id: recordId,
    data: data?.data || {},
    version: data?.version ?? null,
    exists: Boolean(data)
  }]);
}

export async function discardOfflineConflict(id) {
  if (globalThis.navigator?.onLine === false) {
    throw new Error("Reconnectez-vous à Internet pour examiner et abandonner ce conflit.");
  }
  const item = (await readOfflineQueue()).find((entry) => entry.id === id);
  if (!item || item.state !== "conflict") throw new Error("Ce conflit n’existe plus dans la file de synchronisation.");
  for (const change of item.changes) {
    await refreshDocumentFromServer(change.collection_name, change.record_id);
  }
  await deleteQueuedChange(id);
  announceOfflineStatus();
  return getOfflineQueueState();
}

export async function syncOfflineChanges() {
  if (!currentOfflineUserId || globalThis.navigator?.onLine === false) return getOfflineQueueState();
  const items = await readOfflineQueue();
  for (const item of items) {
    if (item.state === "conflict") break;
    try {
      await commitToServer(item.changes);
      await deleteQueuedChange(item.id);
    } catch (error) {
      if (isNetworkFailure(error)) break;
      await markQueuedChangeConflict(item.id, error.message || "Conflit de synchronisation.");
      break;
    }
  }
  announceOfflineStatus();
  return getOfflineQueueState();
}

export async function setDoc(reference, data, options = {}) {
  await commitChanges([{
    reference, action: "set", data, merge: options.merge, checkVersion: false
  }]);
}

export async function updateDoc(reference, data) {
  await commitChanges([{
    reference, action: "update", data, merge: true, checkVersion: false
  }]);
}

export async function deleteDoc(reference) {
  await commitChanges([{
    reference, action: "delete", checkVersion: false
  }]);
}

export async function addDoc(collectionRef, data) {
  const reference = doc(collectionRef);
  await setDoc(reference, data);
  return reference;
}

export async function runTransaction(_client, callback) {
  const reads = new Map();
  const changes = [];
  const transaction = {
    async get(reference) {
      const key = `${reference.collection}/${reference.id}`;
      if (!reads.has(key)) reads.set(key, await readDocument(reference));
      return reads.get(key);
    },
    set(reference, data, options = {}) {
      changes.push({ reference, action: "set", data, merge: options.merge, checkVersion: false });
    },
    update(reference, data) {
      changes.push({ reference, action: "update", data, checkVersion: false });
    },
    delete(reference) {
      changes.push({ reference, action: "delete", checkVersion: false });
    }
  };

  await callback(transaction);
  const checkedChanges = changes.map((change) => {
    const snapshot = reads.get(`${change.reference.collection}/${change.reference.id}`);
    return snapshot
      ? { ...change, checkVersion: true, expectedVersion: snapshot.version }
      : change;
  });
  await commitChanges(checkedChanges);
}

export function writeBatch() {
  const changes = [];
  return {
    set(reference, data, options = {}) {
      changes.push({ reference, action: "set", data, merge: options.merge, checkVersion: false });
      return this;
    },
    async commit() {
      await commitChanges(changes);
    }
  };
}

export function getAuth(client) {
  return client.auth;
}

export async function registerPublicVisitor(name, phone) {
  const { error } = await database().rpc("register_public_visitor", {
    p_name: name,
    p_phone: phone
  });
  if (error) throw asError(error);
}

export async function signInWithEmailAndPassword(auth, email, password) {
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error) throw asError(error);
  return data;
}

export async function verifyCurrentPassword(email, password) {
  const verificationClient = createClient(supabaseUrl, supabaseConfig.publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      storageKey: `atp-password-verification-${crypto.randomUUID()}`
    }
  });
  const { error } = await verificationClient.auth.signInWithPassword({ email, password });
  if (error) throw asError(error);
}

export async function updatePassword(auth, password) {
  const { error } = await auth.updateUser({ password });
  if (error) throw asError(error);
}

export async function sendPasswordResetEmail(auth, email) {
  const { error } = await auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  if (error) throw asError(error);
}

export async function signOut(auth) {
  const { error } = await auth.signOut();
  if (error) throw asError(error);
}

export function onAuthStateChanged(auth, callback) {
  const { data } = auth.onAuthStateChange((_event, session) => {
    callback(normalizeUser(session?.user || null));
  });
  return () => data.subscription.unsubscribe();
}

export function getStorage(client) {
  return client.storage;
}

const imageBucket = "atp-public";

export function ref(storage, path) {
  return { storage, fullPath: path };
}

export async function uploadBytes(imageRef, file, options = {}) {
  const { data, error } = await imageRef.storage.from(imageBucket).upload(imageRef.fullPath, file, {
    contentType: options.contentType || file.type,
    upsert: false
  });
  if (error) throw asError(error);
  return data;
}

export async function getDownloadURL(imageRef) {
  const { data } = imageRef.storage.from(imageBucket).getPublicUrl(imageRef.fullPath);
  return data.publicUrl;
}

export async function deleteObject(imageRef) {
  const { error } = await imageRef.storage.from(imageBucket).remove([imageRef.fullPath]);
  if (error) throw asError(error);
}

const profileImageBucket = "atp-profiles";

export async function uploadProfileImage(userId, file) {
  const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
  const extension = extensions[file.type];
  if (!extension) throw new Error("Choisissez une image JPG, PNG, WebP ou AVIF.");
  if (file.size > 5 * 1024 * 1024) throw new Error("La photo ne doit pas dépasser 5 Mo.");
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await database().storage.from(profileImageBucket).upload(path, file, {
    contentType: file.type,
    upsert: false
  });
  if (error) throw asError(error);
  return path;
}

export async function getProfileImageURL(path) {
  const { data, error } = await database().storage.from(profileImageBucket).createSignedUrl(path, 3600);
  if (error) throw asError(error);
  return data.signedUrl;
}

export async function deleteProfileImage(path) {
  const { error } = await database().storage.from(profileImageBucket).remove([path]);
  if (error) throw asError(error);
}
