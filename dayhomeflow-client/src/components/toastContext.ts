import { createContext, useContext } from "react";

export type ShowToast = (message: string, kind?: "ok" | "error") => void;

export const ToastContext = createContext<ShowToast>(() => {});
export const useToast = () => useContext(ToastContext);
