/**
 * Safely extract an array from NestJS/REST API responses regardless of whether
 * it is wrapped as { data: { data: [...] } }, { data: [...] }, or a raw array [...].
 */
export function extractArrayData<T = any>(resJson: any): T[] {
  if (!resJson) return [];
  if (Array.isArray(resJson)) return resJson;
  if (resJson.data) {
    if (Array.isArray(resJson.data)) return resJson.data;
    if (resJson.data.data && Array.isArray(resJson.data.data)) return resJson.data.data;
    if (resJson.data.items && Array.isArray(resJson.data.items)) return resJson.data.items;
  }
  if (resJson.items && Array.isArray(resJson.items)) return resJson.items;
  return [];
}
