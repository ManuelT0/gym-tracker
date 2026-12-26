const DB_NAME = 'gym-tracker';
const DB_VERSION = 1;
const STORES = ['exercises', 'routines', 'workouts', 'sets'];

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = (e) => reject((e && e.target && e.target.error) || req.error || new Error('Could not open the database.'));
      req.onblocked = () => reject(new Error('Database is blocked by another tab.'));
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

// Runs fn(tx) in one transaction; resolves with fn's return value after commit.
async function run(storeNames, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = (e) => reject((e && e.target && e.target.error) || tx.error || new Error('Database error.'));
    tx.onabort = (e) => reject((e && e.target && e.target.error) || tx.error || new Error('Transaction aborted.'));
    try {
      result = fn(tx);
    } catch (err) {
      try { tx.abort(); } catch (_) { /* already finished */ }
      reject(err);
    }
  });
}

export async function loadAll() {
  const data = {};
  await run(STORES, 'readonly', (tx) => {
    for (const s of STORES) {
      const req = tx.objectStore(s).getAll();
      req.onsuccess = () => { data[s] = req.result; };
    }
  });
  return data;
}

export function put(store, record) {
  return run([store], 'readwrite', (tx) => { tx.objectStore(store).put(record); });
}

export function remove(store, id) {
  return run([store], 'readwrite', (tx) => { tx.objectStore(store).delete(id); });
}

export function replaceAll(data) {
  for (const s of STORES) {
    if (!data || !Array.isArray(data[s])) {
      return Promise.reject(new Error('Missing or invalid "' + s + '" list.'));
    }
  }
  return run(STORES, 'readwrite', (tx) => {
    for (const s of STORES) {
      const os = tx.objectStore(s);
      os.clear();
      for (const rec of data[s]) os.put(rec);
    }
  });
}

export function clearAll() {
  return run(STORES, 'readwrite', (tx) => {
    for (const s of STORES) tx.objectStore(s).clear();
  });
}

export function writeMany(ops) {
  if (!Array.isArray(ops)) return Promise.reject(new Error('ops must be an array.'));
  if (ops.length === 0) return Promise.resolve();
  for (const op of ops) {
    if (!op || (op.type !== 'put' && op.type !== 'remove')) {
      return Promise.reject(new Error('Unknown operation type.'));
    }
    if (!STORES.includes(op.store)) {
      return Promise.reject(new Error('Unknown store: ' + op.store));
    }
  }
  const names = [...new Set(ops.map((op) => op.store))];
  return run(names, 'readwrite', (tx) => {
    for (const op of ops) {
      const os = tx.objectStore(op.store);
      if (op.type === 'put') os.put(op.record);
      else os.delete(op.id);
    }
  });
}
