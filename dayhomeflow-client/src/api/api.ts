import axios from "axios";
import { forgetAll } from "../lib/cache";
import { endSession, getToken } from "../lib/session";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5192/api"
});

api.interceptors.request.use((config) => {
  const token = getToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.config.method !== "get") forgetAll();
    return response;
  },
  (error) => {
    // A 401 while logged in means the session ran out. A 401 without a token is
    // a wrong password, which the login form explains itself.
    if (error.response?.status === 401 && getToken()) {
      endSession();
      window.location.assign("/login?expired=1");
    }

    return Promise.reject(error);
  }
);

/** The server sleeps between visits. Any request wakes it, so ask early while someone is still typing. */
export const wakeServer = () => void api.get("/Scans/status").catch(() => {});

/** Turns any API failure into one sentence we can show. */
export function errorText(error: unknown, fallback: string): string {
  if (!axios.isAxiosError(error)) return fallback;
  if (!error.response) {
    return "Can't reach DayhomeFlow. Check your connection and try again.";
  }

  const data: unknown = error.response.data;
  if (typeof data === "string" && data.length > 0 && data.length < 200) return data;

  if (data && typeof data === "object") {
    const { errors, message } = data as {
      errors?: Record<string, string[]>;
      message?: string;
    };
    const first = errors && Object.values(errors).flat()[0];
    if (first) return first;
    if (message) return message;
  }

  return fallback;
}

export default api;
