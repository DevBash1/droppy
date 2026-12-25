import { launch, useSession } from "../lib/session.jsx";
import { dashboardUrl } from "../lib/bridge.js";
import { ErrorNotice, Notice, Spinner } from "./ui.jsx";

// Shows the app only when it can run on this store, and otherwise says what to do.
//
// Installing leaves this page: the consent screen can't open inside a frame, so the link
// takes over the whole tab. Salesive brings the merchant back with the app open.
export default function Gate({ app, children }) {
    const session = useSession();
    if (session.status === "ready") return children;

    const icon = <img src={app.icon} alt="" className="h-14 w-14 rounded-[14px]" />;
    const install = (label) => (
        <a className="btn-primary" href="/oauth/start" target="_top" rel="noopener">{label}</a>
    );
    const store = launch.get("name");
    return (
        <main className="flex min-h-[100dvh] items-center justify-center">
            {session.status === "loading" && (
                <span role="status" className="text-ink-3">
                    <Spinner className="h-5 w-5" />
                    <span className="sr-only">Loading</span>
                </span>
            )}
            {session.status === "not_installed" && (
                <Notice icon={icon} title={`Install ${app.name}${store ? ` on ${store}` : ""}`} action={install("Install")}>
                    {app.pitch}
                </Notice>
            )}
            {session.status === "needs_approval" && (
                <Notice
                    icon={icon}
                    title={`${app.name} needs your approval`}
                    action={install("Review and approve")}
                >
                    {app.approval}
                </Notice>
            )}
            {session.status === "outside" && (
                <Notice icon={icon} title={`Open ${app.name} from Salesive`} action={<a className="btn-primary" href={dashboardUrl("/apps")}>Go to your dashboard</a>}>
                    It runs inside your Salesive dashboard, under Apps.
                </Notice>
            )}
            {session.status === "error" && <ErrorNotice error={session.error} onRetry={session.reload} />}
        </main>
    );
}
