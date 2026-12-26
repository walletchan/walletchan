export function privacyDatabasePromises(context: string, requestError: string) {
  function requestResult<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error(requestError));
    });
  }

  function transactionComplete(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () =>
        reject(transaction.error ?? new Error(`${context} transaction aborted`));
      transaction.onerror = () =>
        reject(transaction.error ?? new Error(`${context} transaction failed`));
    });
  }

  return { requestResult, transactionComplete };
}
