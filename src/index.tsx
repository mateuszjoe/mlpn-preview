import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider } from "./contexts/AuthContext";
import { MemberProvider } from "./contexts/MemberContext";
import "./styles.css";
import "./remaster.css";

const rootElement = document.getElementById("root")!;
const root = ReactDOM.createRoot(rootElement);

document.documentElement.dataset.mlpnBuild = "pages-domain-recovery-2026-05-14";

root.render(
  <React.StrictMode>
    <AuthProvider>
      <MemberProvider><App /></MemberProvider>
    </AuthProvider>
  </React.StrictMode>
);
