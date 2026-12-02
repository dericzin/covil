import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { LauncherApi } from "../../shared/types.ts";
import { App } from "./App.tsx";
import "@fontsource-variable/inter";
import "@fontsource-variable/sora";
import "./styles.css";

declare global {
  interface Window {
    launcher: LauncherApi;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
