import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { insideDashboard } from "./bridge.js";
import { startSession } from "./api.js";

// Which store is open, and whether the app may run on it.
//
// status: "loading" | "ready" | "not_installed" | "needs_approval" | "outside" | "error"
const Session = createContext(null);
export const useSession = () => useContext(Session);

// Hints from the launch URL, for the first paint only. The server never trusts them.
export const launch = new URLSearchParams(window.location.search);

export function SessionProvider({ children }) {
    const [state, setState] = useState({ status: insideDashboard ? "loading" : "outside" });

    const load = useCallback(async () => {
        if (!insideDashboard) return;
        setState((s) => (s.status === "ready" ? s : { status: "loading" }));
        try {
            const data = await startSession();
            setState({ ...data, status: data.missingScopes.length ? "needs_approval" : "ready" });
        } catch (error) {
            setState({ status: error.code === "not_installed" ? "not_installed" : "error", error });
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    return <Session.Provider value={{ ...state, reload: load }}>{children}</Session.Provider>;
}
