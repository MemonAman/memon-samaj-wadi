import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/variables.css";
import "./styles/global.css";
import "./styles/auth.css";
import "./styles/layout.css";
import "./styles/calendar.css";
import "./styles/bookings.css";
import "./styles/phase8.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
