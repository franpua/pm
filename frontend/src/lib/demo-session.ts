import { useSyncExternalStore } from "react";

const DEMO_SESSION_KEY = "project-manager-demo-session";
const SESSION_CHANGE_EVENT = "project-manager-demo-session-change";

const subscribe = (onStoreChange: () => void) => {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(SESSION_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(SESSION_CHANGE_EVENT, onStoreChange);
  };
};

const getSnapshot = () => localStorage.getItem(DEMO_SESSION_KEY) === "active";
const getServerSnapshot = () => false;

export const useDemoSession = () =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

export const setDemoSession = (isActive: boolean) => {
  if (isActive) {
    localStorage.setItem(DEMO_SESSION_KEY, "active");
  } else {
    localStorage.removeItem(DEMO_SESSION_KEY);
  }

  window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
};
