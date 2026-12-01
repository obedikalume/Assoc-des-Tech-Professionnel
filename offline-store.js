const DATABASE_NAME = "atp-offline-data";
const DATABASE_VERSION = 1;

let databasePromise;
let offlineScope = "anonymous";

function openDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error("Le stockage hors ligne n’est pas disponible dans ce navigateur."));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      const records = database.objectStoreNames.contains("records")
        ? request.transaction.objectStore("records")
        : database.createObjectStore("records", { keyPath: "key" });
      if (!records.indexNames.contains("scopeCollection")) {
        records.createIndex("scopeCollection", ["scope", "collection"], { unique: false });
      }
      const queue = database.objectStoreNames.contains("queue")
        ? request.transaction.objectStore("queue")
        : database.createObjectStore("queue", { keyPath: "id", autoIncrement: true });
      if (!queue.indexNames.contains("scope")) queue.createIndex("scope", "scope", { unique: false });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error || new Error("Impossible d’ouvrir le stockage hors ligne."));
    request.onblocked = () => reject(new Error("Fermez les autres onglets ATP pour initialiser le stockage hors ligne."));
  });
  return databasePromise;
}

function recordKey(scope, collection, id) {
  return `${scope}\u001f${collection}\u001f${id}`;
}

function transact(storeNames, mode, operation) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(storeNames, mode);
    let result;
    let operationError;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(operationError || transaction.offlineError || transaction.error || new Error("Échec du stockage hors ligne."));
    transaction.onabort = () => reject(operationError || transaction.offlineError || transaction.error || new Error("Opération hors ligne annulée."));
    try {
      result = operation(transaction);
    } catch (error) {
      operationError = error;
      transaction.abort();
    }
  }));
}

export function setOfflineScope(userId) {
  offlineScope = userId ? `user:${userId}` : "anonymous";
}

export async function readCachedDocument(collection, id) {
  let row;
  await transact(["records"], "readonly", (transaction) => {
    const request = transaction.objectStore("records").get(recordKey(offlineScope, collection, id));
    request.onsuccess = () => { row = request.result || null; };
  });
  return row;
}

export async function readCachedCollection(collection) {
  let rows = [];
  await transact(["records"], "readonly", (transaction) => {
    const request = transaction.objectStore("records").index("scopeCollection").getAll([offlineScope, collection]);
    request.onsuccess = () => { rows = request.result || []; };
  });
  return rows;
}

export async function cacheReadDocuments(collection, rows) {
  await transact(["records"], "readwrite", (transaction) => {
    const store = transaction.objectStore("records");
    rows.forEach((row) => store.put({
      key: recordKey(offlineScope, collection, row.id),
      scope: offlineScope,
      collection,
      id: row.id,
      data: row.data,
      version: row.version ?? null,
      createdAt: row.createdAt || null,
      updatedAt: row.updatedAt || null,
      deleted: !row.exists
    }));
    store.put({
      key: recordKey(offlineScope, collection, "__atp_collection_cache_marker__"),
      scope: offlineScope,
      collection,
      id: "__atp_collection_cache_marker__",
      data: {},
      marker: true,
      deleted: false
    });
  });
}

function applyChanges(store, scope, changes, index, done, fail) {
  if (index >= changes.length) {
    done();
    return;
  }
  const change = changes[index];
  const key = recordKey(scope, change.collection_name, change.record_id);
  const request = store.get(key);
  request.onsuccess = () => {
    const previous = request.result || null;
    if ((change.action === "update" || change.action === "delete") && (!previous || previous.deleted)) {
      fail(new Error("Cette donnée n’est pas disponible dans le cache local. Reconnectez-vous pour la charger."));
      return;
    }
    if (change.action === "delete") {
      store.put({
        key, scope, collection: change.collection_name, id: change.record_id,
        data: {}, version: (previous?.version || 0) + 1,
        createdAt: previous?.createdAt || null,
        updatedAt: new Date().toISOString(),
        deleted: true
      });
    } else {
      const merge = change.action === "update" || change.merge === true;
      if (merge && !previous && change.action !== "set") {
        fail(new Error("Cette donnée n’est pas disponible dans le cache local. Reconnectez-vous pour la charger."));
        return;
      }
      const data = merge ? { ...(previous?.data || {}), ...change.data } : change.data;
      store.put({
        key, scope, collection: change.collection_name, id: change.record_id,
        data, version: (previous?.version || 0) + 1,
        createdAt: previous?.createdAt || data.createdAt || null,
        updatedAt: data.updatedAt || new Date().toISOString(),
        deleted: false
      });
    }
    applyChanges(store, scope, changes, index + 1, done, fail);
  };
  request.onerror = () => fail(request.error || new Error("Impossible de lire le cache hors ligne."));
}

export async function cacheCommittedChanges(changes) {
  await transact(["records"], "readwrite", (transaction) => {
    const store = transaction.objectStore("records");
    applyChanges(store, offlineScope, changes, 0, () => {}, (error) => {
      transaction.offlineError = error;
      transaction.abort();
    });
  });
}

export async function queueOfflineChanges(changes) {
  let queuedId;
  await transact(["records", "queue"], "readwrite", (transaction) => {
    const records = transaction.objectStore("records");
    const queue = transaction.objectStore("queue");
    const preparedChanges = [];
    const prepareNext = (index) => {
      if (index >= changes.length) {
        const request = queue.add({
          scope: offlineScope,
          state: "pending",
          changes: preparedChanges,
          createdAt: new Date().toISOString()
        });
        request.onsuccess = () => { queuedId = request.result; };
        request.onerror = () => {
          transaction.offlineError = request.error || new Error("Impossible d’ajouter les modifications à la file hors ligne.");
          transaction.abort();
        };
        return;
      }
      const source = changes[index];
      const key = recordKey(offlineScope, source.collection_name, source.record_id);
      const request = records.get(key);
      request.onsuccess = () => {
        const previous = request.result || null;
        if ((source.action === "update" || source.action === "delete") && (!previous || previous.deleted)) {
          transaction.offlineError = new Error("Certaines données nécessaires ne sont pas disponibles hors ligne. Reconnectez-vous puis réessayez.");
          transaction.abort();
          return;
        }
        const change = source.check_version
          ? { ...source }
          : {
            ...source,
            check_version: true,
            expected_version: previous && !previous.deleted ? previous.version : null
          };
        preparedChanges.push(change);
        const fail = (error) => {
          transaction.offlineError = error;
          transaction.abort();
        };
        applyChanges(records, offlineScope, [change], 0, () => prepareNext(index + 1), fail);
      };
      request.onerror = () => {
        transaction.offlineError = request.error || new Error("Impossible de lire le cache hors ligne.");
        transaction.abort();
      };
    };
    prepareNext(0);
  }).catch((error) => {
    throw error;
  });
  return queuedId;
}

export async function readOfflineQueue() {
  let items = [];
  await transact(["queue"], "readonly", (transaction) => {
    const request = transaction.objectStore("queue").index("scope").getAll(offlineScope);
    request.onsuccess = () => { items = request.result || []; };
  });
  return items.sort((left, right) => left.id - right.id);
}

export async function deleteQueuedChange(id) {
  await transact(["queue"], "readwrite", (transaction) => {
    transaction.objectStore("queue").delete(id);
  });
}

export async function markQueuedChangeConflict(id, message) {
  await transact(["queue"], "readwrite", (transaction) => {
    const store = transaction.objectStore("queue");
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) store.put({ ...request.result, state: "conflict", error: message });
    };
  });
}
