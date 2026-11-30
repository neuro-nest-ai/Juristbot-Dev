import axiosInstance from '../components/config/apiconfig';

export async function Marketplace_Api(path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const requestHeaders = { ...headers };
  const auth = requestHeaders.Authorization || requestHeaders.authorization;
  if (!auth || !String(auth).replace(/^Bearer\s*/i, '').trim()) {
    delete requestHeaders.Authorization;
    delete requestHeaders.authorization;
  }
  let data = body;
  if (typeof body === 'string') {
    try { data = JSON.parse(body); } catch (error) { data = body; }
  }
  const response = await axiosInstance.request({
    url: path,
    method,
    data,
    headers: requestHeaders,
    responseType: 'text',
    transformResponse: [(raw) => raw],
    validateStatus: () => true,
  });
  const rawText = typeof response.data === 'string' ? response.data : response.data == null ? '' : JSON.stringify(response.data);
  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    text: async () => rawText,
    json: async () => JSON.parse(rawText || 'null'),
  };
}

export async function Marketplace_ReadResponse(response) {
  const responseText = await response.text();
  if (!responseText) {
    if (response.status === 401 || response.status === 403) return { message: 'Your session has expired. Please log in again and retry.' };
    return { message: `Marketplace API returned ${response.status} without a response.` };
  }
  try {
    const parsedResponse = JSON.parse(responseText);
    if (Array.isArray(parsedResponse)) return parsedResponse;
    return { ...parsedResponse, message: parsedResponse.message || parsedResponse.msg || `Marketplace API returned ${response.status}.` };
  } catch (error) {
    return { message: `Marketplace API returned ${response.status} instead of JSON.` };
  }
}
