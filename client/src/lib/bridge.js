import { getDashboardOrigin, navigate } from "salesive-dev-tools/permissions";

// App Bridge: how this page talks to the Salesive dashboard around it. Import bridge
// calls from here, so there is one place to look.
//
//   getSessionToken()     proves the store and user to your server (lib/api.js uses it)
//   onAppOpened(fn)       the merchant opened the app again
//   navigate(path)        show a dashboard page
//   pickFiles(options)    the store's media library
//   requestPermission()   auto launch, and other runtime permissions
//
// All of them: https://docs.salesive.com/apps/app-bridge
export {
    getSessionToken,
    getDashboardOrigin,
    navigate,
    onAppOpened,
    onAppWake,
    onAppMinimized,
    onAppClosed,
    onStoreChanged,
    onLogout,
    pickFiles,
    requestPermission,
    getGrantedPermissions,
} from "salesive-dev-tools/permissions";

export const insideDashboard = window.parent !== window;

export function dashboardUrl(path) {
    let origin = null;
    try {
        origin = getDashboardOrigin();
    } catch {
        /* not framed yet */
    }
    return (origin || "https://app.salesive.com").replace(/\/$/, "") + path;
}

// Open a dashboard page such as "/orders/<id>" beside the app. If the dashboard doesn't
// answer, load it in the whole tab: still allowed, because this starts from a click.
export async function openDashboard(path) {
    const res = await navigate(path, { timeoutMs: 2500 }).catch(() => null);
    if (!res?.ok) window.open(dashboardUrl(path), "_top");
}
