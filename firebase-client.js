const firebaseSdkVersion = "12.15.0";
const firebaseAppUrl = `https://www.gstatic.com/firebasejs/${firebaseSdkVersion}/firebase-app.js`;
const firebaseFirestoreUrl = `https://www.gstatic.com/firebasejs/${firebaseSdkVersion}/firebase-firestore.js`;

let firebaseServicesPromise = null;
const pendingReads = new Map();
const searchCache = new Map();
const searchCacheLifetime = 60_000;
const readTimeout = 12_000;
let firestoreBusyUntil = 0;

async function runFirestoreRequest(request) {
  if (Date.now() < firestoreBusyUntil) {
    throw Object.assign(new Error("Firestore is in a cooldown period."), { code: "resource-exhausted" });
  }

  try {
    return await request();
  } catch (error) {
    if (error.code === "resource-exhausted") {
      firestoreBusyUntil = Date.now() + 30_000 + Math.random() * 15_000;
    }
    throw error;
  }
}

async function readFirestore(key, request) {
  // A UI timeout doesn't cancel the SDK request. Reuse it until it settles.
  if (!pendingReads.has(key)) {
    const pending = runFirestoreRequest(request).finally(() => pendingReads.delete(key));
    pendingReads.set(key, pending);
  }

  let timer;
  try {
    return await Promise.race([
      pendingReads.get(key),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(Object.assign(new Error("Firestore read timed out."), { code: "deadline-exceeded" }));
        }, readTimeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function hasFirebaseConfig(config) {
  return Boolean(config?.apiKey && config?.authDomain && config?.projectId && config?.appId);
}

export function normalizeRecipientSearch(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("en")
    .replace(/\s+/g, " ")
    .slice(0, 80);
}

async function getFirebaseServices(config) {
  if (!hasFirebaseConfig(config)) {
    return null;
  }

  if (!firebaseServicesPromise) {
    firebaseServicesPromise = Promise.all([
      import(firebaseAppUrl),
      import(firebaseFirestoreUrl),
    ]).then(([appSdk, firestoreSdk]) => {
      const app = appSdk.getApps().length ? appSdk.getApp() : appSdk.initializeApp(config);
      const services = {
        app,
        db: firestoreSdk.getFirestore(app),
        firestoreSdk,
      };

      return services;
    }).catch((error) => {
      firebaseServicesPromise = null;
      throw error;
    });
  }

  return firebaseServicesPromise;
}

export async function searchFirebaseConfessions(
  config,
  {
    searchTerm = "",
    pageSize = 8,
    startAfterDocument = null,
  } = {},
) {
  const normalizedSearch = normalizeRecipientSearch(searchTerm);

  if (!normalizedSearch) {
    return {
      items: [],
      hasMore: false,
      nextCursor: null,
    };
  }

  const key = JSON.stringify(["search", config?.projectId, normalizedSearch, pageSize, startAfterDocument?.id]);
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.page;
  }

  return readFirestore(key, async () => {
    const services = await getFirebaseServices(config);
    if (!services) {
      return { items: [], hasMore: false, nextCursor: null };
    }

    const { db, firestoreSdk } = services;
    const constraints = [
      firestoreSdk.where("recipientSearch", ">=", normalizedSearch),
      firestoreSdk.where("recipientSearch", "<=", `${normalizedSearch}\uf8ff`),
      firestoreSdk.orderBy("recipientSearch", "asc"),
    ];

    if (startAfterDocument) {
      constraints.push(firestoreSdk.startAfter(startAfterDocument));
    }

    constraints.push(firestoreSdk.limit(pageSize + 1));

    const confessionQuery = firestoreSdk.query(firestoreSdk.collection(db, "confessionIndex"), ...constraints);
    const snapshot = await firestoreSdk.getDocsFromServer(confessionQuery);
    const visibleDocuments = snapshot.docs.slice(0, pageSize);
    const hasMore = snapshot.docs.length > pageSize;
    const page = {
      items: visibleDocuments.map((documentSnapshot) => ({
        ...documentSnapshot.data(),
        id: documentSnapshot.id,
      })),
      hasMore,
      nextCursor: hasMore ? visibleDocuments[visibleDocuments.length - 1] : null,
    };

    searchCache.delete(key);
    searchCache.set(key, { page, expiresAt: Date.now() + searchCacheLifetime });
    if (searchCache.size > 20) {
      searchCache.delete(searchCache.keys().next().value);
    }
    return page;
  });
}

export async function loadFirebaseConfession(config, confessionId) {
  if (!confessionId) {
    return null;
  }

  return readFirestore(JSON.stringify(["letter", config?.projectId, confessionId]), async () => {
    const services = await getFirebaseServices(config);
    if (!services) {
      return null;
    }

    const { db, firestoreSdk } = services;
    const confessionReference = firestoreSdk.doc(db, "confessions", confessionId);
    const snapshot = await firestoreSdk.getDocFromServer(confessionReference);
    return snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null;
  });
}

export async function saveFirebaseConfession(config, confession) {
  const services = await getFirebaseServices(config);

  if (!services) {
    return false;
  }

  const confessionReference = services.firestoreSdk.doc(services.db, "confessions", confession.id);
  const indexReference = services.firestoreSdk.doc(services.db, "confessionIndex", confession.id);
  const batch = services.firestoreSdk.writeBatch(services.db);
  const createdAt = services.firestoreSdk.serverTimestamp();
  const recipientSearch = normalizeRecipientSearch(confession.recipient);

  batch.set(confessionReference, {
    ...confession,
    recipientSearch,
    status: "approved",
    createdAt,
  });
  batch.set(indexReference, {
    recipient: confession.recipient,
    recipientSearch,
    sealedAt: confession.sealedAt,
  });
  await runFirestoreRequest(() => batch.commit());
  searchCache.clear();

  return true;
}
