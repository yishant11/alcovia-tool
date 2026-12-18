const API_BASE_URL = __ALCOVIA_API_BASE_URL__.replace(/\/+$/, '');

export function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}
