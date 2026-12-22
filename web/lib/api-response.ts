/** Parse a JSON response, while accepting successful endpoints with no response body. */
export async function responseData<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}