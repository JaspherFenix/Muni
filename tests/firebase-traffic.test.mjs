import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../firebase-client.js", import.meta.url), "utf8");
const config = { apiKey: "fake", authDomain: "example.test", projectId: "test", appId: "test" };
const confession = { id: "letter", recipient: "Someone", sealedAt: "2026-12-02T00:00:00.000Z" };

async function mockClient(firestore = {}, environment = {}) {
  const context = vm.createContext({ setTimeout, clearTimeout, ...environment });
  const sdk = {
    getApps: () => [],
    initializeApp: () => ({}),
    getFirestore: () => ({}),
    collection: (_, path) => path,
    doc: (_, path, id) => path + "/" + id,
    where: (...args) => args,
    orderBy: (...args) => args,
    startAfter: (cursor) => cursor,
    limit: (value) => value,
    query: (...args) => args,
    serverTimestamp: () => 0,
    ...firestore,
  };
  const sdkModule = new vm.SyntheticModule(Object.keys(sdk), function () {
    for (const [key, value] of Object.entries(sdk)) {
      this.setExport(key, value);
    }
  }, { context });
  await sdkModule.link(() => {});
  const client = new vm.SourceTextModule(source, {
    context,
    async importModuleDynamically() {
      if (sdkModule.status === "linked") await sdkModule.evaluate();
      return sdkModule;
    },
  });
  await client.link(() => {});
  await client.evaluate();
  return client.namespace;
}

test("blank searches make no Firestore request", async () => {
  const client = await mockClient({
    getFirestore: () => assert.fail("should not initialize Firestore"),
  });
  const page = await client.searchFirebaseConfessions(config, { searchTerm: "  " });
  assert.equal(page.items.length, 0);
});

test("matching requests share a read, cache pages, and use a distinct next cursor", async () => {
  const queries = [];
  const docs = Array.from({ length: 9 }, (_, id) => ({
    id: String(id),
    data: () => ({ recipient: "Someone" }),
  }));
  const client = await mockClient({
    getDocsFromServer: async (query) => {
      queries.push(query);
      return { docs: queries.length === 1 ? docs : [docs[8]] };
    },
  });
  const search = (searchTerm, startAfterDocument) =>
    client.searchFirebaseConfessions(config, { searchTerm, startAfterDocument });

  const [first, duplicate] = await Promise.all([search(" Someone "), search("someone")]);
  assert.strictEqual(first, duplicate);
  assert.strictEqual(await search("someone"), first);
  assert.equal(first.items.length, 8);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextCursor.id, "7");
  assert.equal(queries.length, 1);
  assert.equal(queries[0].at(-1), 9);

  const second = await search("someone", first.nextCursor);
  assert.equal(second.items[0].id, "8");
  assert.equal(second.hasMore, false);
  assert.strictEqual(queries[1].at(-2), first.nextCursor);
});

test("transient errors are retryable and not cached as empty results", async () => {
  let attempts = 0;
  const client = await mockClient({
    getDocsFromServer: async () => {
      if (++attempts === 1) throw Object.assign(new Error(), { code: "unavailable" });
      return { docs: [] };
    },
  });
  const search = () => client.searchFirebaseConfessions(config, { searchTerm: "Someone" });
  await assert.rejects(search, { code: "unavailable" });
  assert.equal((await search()).items.length, 0);
  assert.equal(attempts, 2);
});

test("retrying a timed-out read reuses the outstanding Firestore request", async () => {
  let reads = 0;
  let finishRead;
  let expireDeadline;
  let markStarted;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const client = await mockClient({
    getDocFromServer: () => {
      reads++;
      markStarted();
      return new Promise((resolve) => { finishRead = resolve; });
    },
  }, {
    setTimeout(callback) { expireDeadline = callback; },
    clearTimeout() {},
  });
  const load = () => client.loadFirebaseConfession(config, "letter");
  const first = assert.rejects(load, { code: "deadline-exceeded" });
  await started;
  expireDeadline();
  await first;

  const retry = load();
  finishRead({ exists: () => true, id: "letter", data: () => confession });
  assert.equal((await retry).id, "letter");
  assert.equal(reads, 1);
});

test("quota errors stop new read and write attempts during cooldown", async () => {
  let reads = 0;
  const client = await mockClient({
    getDocsFromServer: async () => {
      reads++;
      throw Object.assign(new Error(), { code: "resource-exhausted" });
    },
    getDocFromServer: () => assert.fail("cooldown should block a new read"),
    writeBatch: () => ({ set() {}, commit: () => assert.fail("cooldown should block a commit") }),
  });

  await assert.rejects(client.searchFirebaseConfessions(config, { searchTerm: "Someone" }), { code: "resource-exhausted" });
  await assert.rejects(client.loadFirebaseConfession(config, "letter"), { code: "resource-exhausted" });
  await assert.rejects(client.saveFirebaseConfession(config, confession), { code: "resource-exhausted" });
  assert.equal(reads, 1);
});

test("a successful send still commits both documents and invalidates search cache", async () => {
  const writes = [];
  let commits = 0;
  let reads = 0;
  const client = await mockClient({
    getDocsFromServer: async () => {
      reads++;
      return { docs: [] };
    },
    writeBatch: () => ({
      set(path, data) { writes.push({ path, data }); },
      async commit() { commits++; },
    }),
  });
  await client.searchFirebaseConfessions(config, { searchTerm: "Someone" });
  assert.equal(await client.saveFirebaseConfession(config, confession), true);
  await client.searchFirebaseConfessions(config, { searchTerm: "Someone" });
  assert.equal(reads, 2);
  assert.equal(commits, 1);
  assert.deepEqual(writes.map(({ path }) => path), ["confessions/letter", "confessionIndex/letter"]);
  assert.equal(writes[1].data.recipientSearch, "someone");
});
