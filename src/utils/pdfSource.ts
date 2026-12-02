export interface PdfSource {
  filename: string;
  localId?: string;
  fields: Record<string, { page?: number; edited: boolean }>;
}

function openSources(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("bpg-original-documents", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pdf");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function savePdfSource(file: File): Promise<string> {
  const db = await openSources();
  try {
    const key = crypto.randomUUID();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("pdf", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
      tx.objectStore("pdf").add(file, key);
    });
    return key;
  } finally { db.close(); }
}

export async function getPdfSource(key: string): Promise<Blob | undefined> {
  const db = await openSources();
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const read = db.transaction("pdf").objectStore("pdf").get(key);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
  } finally { db.close(); }
}
