// Separate from the frequently refreshed words2 snapshot. Keep only one compressed
// dictionary per origin, never the input text or its analysis.
const store = 'dictionary';
const key = 'current';
type CachedDictionary = { version: string; url: string; bytes: Uint8Array };

async function access(record?: CachedDictionary): Promise<CachedDictionary | undefined> {
	const db = await new Promise<IDBDatabase>((resolve, reject) => {
		const open = indexedDB.open('ja-snap-annotator-dictionary', 1);
		open.onupgradeneeded = () => open.result.createObjectStore(store);
		open.onerror = () => reject(open.error);
		open.onsuccess = () => resolve(open.result);
		open.onblocked = () => {
			open.onsuccess = () => open.result.close();
			reject(new Error('Dictionary cache is blocked.'));
		};
	});
	try {
		return await new Promise<CachedDictionary | undefined>((resolve, reject) => {
			const tx = db.transaction(store, record ? 'readwrite' : 'readonly');
			const table = tx.objectStore(store);
			const request = record ? table.put(record, key) : table.get(key);
			tx.oncomplete = () => resolve(record ? undefined : request.result);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

/** A missing, corrupt or inaccessible cache must never prevent an ordinary load. */
export async function loadBrowserDictionary<T>(
	url: string, version: string, read: (url: string) => Promise<Uint8Array>, decode: (bytes: Uint8Array) => Promise<T>,
): Promise<T> {
	try {
		const cached = await access();
		if (cached?.version === version && cached.url === url && cached.bytes instanceof Uint8Array) {
			return await decode(cached.bytes);
		}
	} catch {
		// Includes disabled storage and cached bytes the decoder rejected.
	}

	const bytes = await read(url);
	const dictionary = await decode(bytes);
	// Only publish a complete, successfully decoded download. Quota errors are non-fatal.
	await access({ version, url, bytes }).catch(() => undefined);
	return dictionary;
}
