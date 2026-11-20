import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { supabaseConfig } from "./supabase-config.js";

const supabaseUrl = new URL(supabaseConfig.url).origin;
export const configured = Boolean(
  supabaseUrl && supabaseConfig.publishableKey && !supabaseConfig.publishableKey.startsWith("REMPLACER")
);
export const supabaseClient = configured
  ? createClient(supabaseUrl, supabaseConfig.publishableKey)
  : null;

const database = () => {
  if (!supabaseClient) throw new Error("La configuration Supabase est manquante.");
  return supabaseClient;
};

const asError = (error) => {
  if (!error) return null;
  return new Error(error.message || "Erreur Supabase.");
};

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
  const data = row?.data;
  return {
    id,
    version: row?.version ?? null,
    exists: () => Boolean(row),
    data: () => data
  };
}

async function readDocument(reference) {
  const { data, error } = await database()
    .from("app_records")
    .select("record_id,data,version")
    .eq("collection_name", reference.collection)
    .eq("record_id", reference.id)
    .maybeSingle();
  if (error) throw asError(error);
  return documentSnapshot(data, reference.id);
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

  const { data, error } = await request.limit(maxRows);
  if (error) throw asError(error);
  return {
    docs: data.map((row) => documentSnapshot(row, row.record_id)),
    empty: data.length === 0,
    size: data.length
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

async function commitChanges(changes) {
  if (!changes.length) return;
  const { error } = await database().rpc("commit_records", {
    p_changes: changes.map(serializeChange)
  });
  if (error) throw asError(error);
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
