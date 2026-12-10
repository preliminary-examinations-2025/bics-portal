/**
 * offlineDb.js: Native IndexedDB storage layer for BICS OT Examination Terminal.
 * Provides high-capacity, non-blocking offline persistence for:
 * 1. Pending offline exam submissions (bypassing 5MB localStorage quota)
 * 2. Queued proctoring event telemetry during network outages
 * 3. Offline proctoring evidence snapshots (base64 images)
 * 4. Autosaved code & answer drafts
 */

const DB_NAME = 'BICS_OFFLINE_DB';
const DB_VERSION = 1;

let dbPromise = null;

function getDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported in this browser environment.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // 1. Pending Submissions store (keyed by submissionId)
      if (!db.objectStoreNames.contains('submissions')) {
        db.createObjectStore('submissions', { keyPath: 'submissionId' });
      }

      // 2. Offline Proctoring Events store
      if (!db.objectStoreNames.contains('proctoringEvents')) {
        const eventStore = db.createObjectStore('proctoringEvents', { keyPath: 'id', autoIncrement: true });
        eventStore.createIndex('submissionId', 'submissionId', { unique: false });
      }

      // 3. Offline Proctoring Evidence Snapshots store
      if (!db.objectStoreNames.contains('proctoringSnapshots')) {
        const snapStore = db.createObjectStore('proctoringSnapshots', { keyPath: 'id', autoIncrement: true });
        snapStore.createIndex('submissionId', 'submissionId', { unique: false });
      }

      // 4. Answer / Code Drafts store (keyed by draftKey)
      if (!db.objectStoreNames.contains('drafts')) {
        db.createObjectStore('drafts', { keyPath: 'key' });
      }
    };

    request.onsuccess = (event) => {
      resolve(event.target.result);
    };

    request.onerror = (event) => {
      console.error('[IndexedDB] Initialization error:', event.target.error);
      reject(event.target.error);
    };
  });

  return dbPromise;
}

// Helper generic transaction runner
async function performTx(storeName, mode, callback) {
  try {
    const db = await getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);

      let result;
      try {
        result = callback(store);
      } catch (err) {
        reject(err);
        return;
      }

      tx.oncomplete = () => resolve(result);
      tx.onerror = (e) => reject(e.target.error);
      tx.onabort = (e) => reject(e.target.error);
    });
  } catch (err) {
    console.warn(`[IndexedDB Tx Error] Store: ${storeName}:`, err);
    throw err;
  }
}

/**
 * Submissions Store Methods
 */
export async function saveOfflineSubmission(payload) {
  if (!payload || !payload.submissionId) return;
  return performTx('submissions', 'readwrite', (store) => {
    store.put({
      ...payload,
      updatedAt: new Date().toISOString()
    });
  });
}

export async function getOfflineSubmission(submissionId) {
  if (!submissionId) return null;
  return new Promise(async (resolve, reject) => {
    try {
      const db = await getDb();
      const tx = db.transaction('submissions', 'readonly');
      const store = tx.objectStore('submissions');
      const req = store.get(String(submissionId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    } catch (e) {
      resolve(null);
    }
  });
}

export async function deleteOfflineSubmission(submissionId) {
  if (!submissionId) return;
  return performTx('submissions', 'readwrite', (store) => {
    store.delete(String(submissionId));
  });
}

/**
 * Proctoring Events Store Methods
 */
export async function saveOfflineEvent(eventObj) {
  if (!eventObj || !eventObj.submissionId) return;
  return performTx('proctoringEvents', 'readwrite', (store) => {
    store.add({
      ...eventObj,
      queuedAt: new Date().toISOString()
    });
  });
}

export async function getOfflineEvents(submissionId) {
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('proctoringEvents', 'readonly');
      const store = tx.objectStore('proctoringEvents');
      const index = store.index('submissionId');
      const req = index.getAll(String(submissionId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearOfflineEvents(submissionId) {
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('proctoringEvents', 'readwrite');
      const store = tx.objectStore('proctoringEvents');
      const index = store.index('submissionId');
      const req = index.openKeyCursor(IDBKeyRange.only(String(submissionId)));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        } else {
          resolve(true);
        }
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Proctoring Snapshots Store Methods
 */
export async function saveOfflineSnapshot(snapshotObj) {
  if (!snapshotObj || !snapshotObj.submissionId) return;
  return performTx('proctoringSnapshots', 'readwrite', (store) => {
    store.add({
      ...snapshotObj,
      savedAt: new Date().toISOString()
    });
  });
}

export async function getOfflineSnapshots(submissionId) {
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('proctoringSnapshots', 'readonly');
      const store = tx.objectStore('proctoringSnapshots');
      const index = store.index('submissionId');
      const req = index.getAll(String(submissionId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearOfflineSnapshots(submissionId) {
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('proctoringSnapshots', 'readwrite');
      const store = tx.objectStore('proctoringSnapshots');
      const index = store.index('submissionId');
      const req = index.openKeyCursor(IDBKeyRange.only(String(submissionId)));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          cursor.continue();
        } else {
          resolve(true);
        }
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Drafts Store Methods
 */
export async function saveOfflineDraft(key, data) {
  if (!key) return;
  return performTx('drafts', 'readwrite', (store) => {
    store.put({ key, data, updatedAt: new Date().toISOString() });
  });
}

export async function getOfflineDraft(key) {
  if (!key) return null;
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('drafts', 'readonly');
      const store = tx.objectStore('drafts');
      const req = store.get(String(key));
      req.onsuccess = () => resolve(req.result ? req.result.data : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteOfflineDraft(key) {
  if (!key) return;
  return performTx('drafts', 'readwrite', (store) => {
    store.delete(String(key));
  });
}

/**
 * Clear offline drafts (either drafts matching submissionId or all drafts)
 */
export async function clearOfflineDrafts(submissionId = null) {
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('drafts', 'readwrite');
      const store = tx.objectStore('drafts');
      if (submissionId) {
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            const keyStr = String(cursor.key || '');
            if (keyStr.includes(String(submissionId))) {
              store.delete(cursor.key);
            }
            cursor.continue();
          } else {
            resolve(true);
          }
        };
        req.onerror = () => resolve(false);
      } else {
        const req = store.clear();
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      }
    } catch {
      resolve(false);
    }
  });
}

/**
 * Complete flush of all offline cache stores associated with a submission (events, snapshots, drafts, pending submit)
 */
export async function flushAllOfflineStorage(submissionId = null) {
  try {
    const promises = [];
    if (submissionId) {
      promises.push(deleteOfflineSubmission(submissionId).catch(() => {}));
      promises.push(clearOfflineEvents(submissionId).catch(() => {}));
      promises.push(clearOfflineSnapshots(submissionId).catch(() => {}));
      promises.push(clearOfflineDrafts(submissionId).catch(() => {}));
    } else {
      const db = await getDb();
      for (const storeName of ['submissions', 'proctoringEvents', 'proctoringSnapshots', 'drafts']) {
        if (db.objectStoreNames.contains(storeName)) {
          promises.push(new Promise((res) => {
            try {
              const tx = db.transaction(storeName, 'readwrite');
              tx.objectStore(storeName).clear();
              tx.oncomplete = () => res(true);
              tx.onerror = () => res(false);
            } catch {
              res(false);
            }
          }));
        }
      }
    }
    await Promise.all(promises);
    return true;
  } catch (err) {
    console.warn('[OfflineDb] Flush error:', err);
    return false;
  }
}

export async function getAllOfflineDrafts() {
  return new Promise(async (resolve) => {
    try {
      const db = await getDb();
      const tx = db.transaction('drafts', 'readonly');
      const store = tx.objectStore('drafts');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getOfflineDbStats() {
  try {
    const db = await getDb();
    const countStore = (storeName) => new Promise((res) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.count();
        req.onsuccess = () => res(req.result || 0);
        req.onerror = () => res(0);
      } catch {
        res(0);
      }
    });

    const [submissionsCount, eventsCount, snapshotsCount, draftsCount] = await Promise.all([
      countStore('submissions'),
      countStore('proctoringEvents'),
      countStore('proctoringSnapshots'),
      countStore('drafts')
    ]);

    return {
      submissionsCount,
      eventsCount,
      snapshotsCount,
      draftsCount
    };
  } catch (err) {
    return {
      submissionsCount: 0,
      eventsCount: 0,
      snapshotsCount: 0,
      draftsCount: 0
    };
  }
}

/**
 * Determines whether a /tests/submit response indicates the server accepted OR already finalized the submission.
 */
export function isSubmissionFinalizedResponse(res, data) {
  if (res?.ok && data?.success) {
    return { finalized: true, alreadyFinalized: false };
  }
  const errMsg = typeof data?.error === 'string' ? data.error.toLowerCase() : '';
  const alreadyFinalized =
    res?.status === 409 ||
    Boolean(data?.isFinalized) ||
    errMsg.includes('permanently closed');
  return { finalized: alreadyFinalized, alreadyFinalized };
}

/**
 * Removes cached pending submission payload from both localStorage and IndexedDB.
 */
export async function clearPendingSubmissionCache(subId) {
  if (!subId) return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`bics_pending_submit_${subId}`);
    }
  } catch {}
  await deleteOfflineSubmission(subId).catch(() => {});
}

/**
 * Drains queued offline proctoring events and snapshots sequentially to prevent backend VersionError storms and OOM spikes.
 */
export async function drainOfflineProctoringQueues(
  apiBase,
  subId,
  headers = {},
  { includeSnapshots = true, maxEvents = 60, maxSnapshots = 10 } = {}
) {
  if (!apiBase || !subId) return;

  const authHeaders = { 'Content-Type': 'application/json', ...headers };

  const drainList = async (items, endpoint, clearFn) => {
    if (!Array.isArray(items) || items.length === 0) return;
    let allSettled = true;
    for (const item of items) {
      try {
        const res = await fetch(`${apiBase}${endpoint}`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(item)
        });
        if (!res.ok && res.status !== 400 && res.status !== 409) {
          allSettled = false;
          if (res.status >= 500) break;
        }
      } catch {
        allSettled = false;
        break;
      }
    }
    if (allSettled) {
      await clearFn(subId).catch(() => {});
    }
  };

  try {
    const events = await getOfflineEvents(subId);
    if (events && events.length > 0) {
      await drainList(events.slice(0, maxEvents), `/tests/proctoring/event/${subId}`, clearOfflineEvents);
    }
  } catch {}

  if (includeSnapshots) {
    try {
      const snapshots = await getOfflineSnapshots(subId);
      if (snapshots && snapshots.length > 0) {
        await drainList(snapshots.slice(0, maxSnapshots), `/tests/proctoring/snapshot/${subId}`, clearOfflineSnapshots);
      }
    } catch {}
  }
}

