import { fetchTextBounded } from "../network/boundedHttp";

export async function fetchSwapJson<T>(
  url: string,
  options: { timeoutMs: number; maxBytes: number },
): Promise<{ response: Response; data: T }> {
  const { response, text } = await fetchTextBounded(
    url,
    { method: "GET" },
    options,
  );
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Swap API returned invalid JSON");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Swap API returned an invalid response");
  }
  return { response, data: data as T };
}

export { boundedApiError as swapApiError } from "../network/boundedHttp";
