import React from "react";
import ReactDOM from "react-dom/client";
import { createGreeting } from "@leap/shared";
import "./style.css";

function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-white">
      <h1 className="text-3xl font-semibold tracking-tight">
        {createGreeting("Client")}
      </h1>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
