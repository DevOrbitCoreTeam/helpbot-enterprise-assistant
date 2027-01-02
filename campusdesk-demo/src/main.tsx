import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/theme.css";
import "./styles/portal.css";
import "./styles/access-control.css";
import "./styles/toast.css";
import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
