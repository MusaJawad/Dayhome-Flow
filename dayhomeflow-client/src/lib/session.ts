import { forgetAll } from "./cache";

const TOKEN_KEY = "dayhomeflow_token";
const EMAIL_KEY = "dayhomeflow_email";

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export function startSession(token: string, email: string) {
  forgetAll();
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EMAIL_KEY, email);
}

export function endSession() {
  forgetAll();
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMAIL_KEY);
}
