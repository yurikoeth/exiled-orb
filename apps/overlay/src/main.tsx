import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import Hud from "./components/Hud";
import "./index.css";

// Two windows load this page: the main overlay ("overlay") and the compact
// in-game HUD ("hud"). The HUD only renders what the main window sends it.
const isHud = getCurrentWindow().label === "hud";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isHud ? <Hud /> : <App />}</StrictMode>
);
