const DB_NAME = 'gym-tracker';
const DB_VERSION = 2;
const STORES = ['exercises', 'routines', 'workouts', 'sets', 'water', 'meals', 'settings'];
const OPEN_TIMEOUT_MS = 8000;

let dbPromise = null; // the one open request or connection
let current = null; // the connection behind dbPromise, once open

// Drops a dead connection, unless a newer one has already taken its place.
function forget(db) {
  if (db !== current) return;
  current = null;
  dbPromise = null;
}

function connect() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      // Only adds what is missing. Existing stores are never deleted or rewritten.
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        current = db;
        db.onclose = () => forget(db);
        // A newer version of the app wants to upgrade: get out of its way.
        db.onversionchange = () => { db.close(); forget(db); };
        resolve(db);
      };
      req.onerror = (e) => reject((e && e.target && e.target.error) || req.error || new Error('Could not open the database.'));
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

// Gives up waiting after a while, e.g. when another open tab blocks the upgrade.
// The open request itself cannot be cancelled, so it is kept: a retry waits for
// the same request, and it succeeds once the other tab is closed. A caller that
// gave up never writes anything later.
function openDb() {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Could not open the database. Close other Gym Tracker tabs and try again.')),
      OPEN_TIMEOUT_MS
    );
    connect().then(
      (db) => { clearTimeout(timer); resolve(db); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

// Runs fn(tx) in one transaction; resolves with fn's return value after commit.
async function run(storeNames, mode, fn) {
  // No await in here: some iOS Safari versions end a transaction that is not used
  // in the same synchronous step that created it.
  const start = (db) => {
    const tx = db.transaction(storeNames, mode); // may throw: nothing has started
    return new Promise((resolve, reject) => {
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
  };
  const db = await openDb();
  // iOS can drop a connection without a close event; db.transaction() then throws
  // InvalidStateError. Reopen and try once more. Nothing has started at that point,
  // so nothing can be written twice. Errors after the start reject the promise,
  // which is returned without await, so they are never retried.
  try {
    return start(db);
  } catch (err) {
    if (!err || err.name !== 'InvalidStateError') throw err;
    forget(db);
    return start(await openDb());
  }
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
