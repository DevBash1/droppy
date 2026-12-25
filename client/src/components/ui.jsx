import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, LoaderCircle } from "lucide-react";

export const cx = (...parts) => parts.filter(Boolean).join(" ");

export const Spinner = ({ className = "h-4 w-4" }) => <LoaderCircle className={cx("animate-spin", className)} aria-hidden="true" />;

// Keeps its width while busy, so nothing beside it jumps.
export function Button({ variant = "secondary", busy = false, disabled, className, children, ...props }) {
    return (
        <button type="button" className={cx(`btn-${variant}`, "relative", className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
            <span className={cx("inline-flex items-center gap-1.5", busy && "opacity-0")}>{children}</span>
            {busy && (
                <span className="absolute inset-0 flex items-center justify-center">
                    <Spinner />
                </span>
            )}
        </button>
    );
}

export function IconButton({ label, className, children, ...props }) {
    return (
        <button type="button" className={cx("icon-btn", className)} aria-label={label} title={label} {...props}>
            {children}
        </button>
    );
}

// The centre of a screen with nothing else on it: empty, error, not installed.
export function Notice({ icon, title, children, action }) {
    return (
        <div className="mx-auto flex max-w-xs animate-fade-in flex-col items-center px-6 py-10 text-center">
            {icon && <div className="mb-4">{icon}</div>}
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {children && <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{children}</p>}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}

export function ErrorNotice({ error, onRetry }) {
    return (
        <Notice
            icon={<CircleAlert className="h-6 w-6 text-red-600" aria-hidden="true" />}
            title="That didn't load"
            action={onRetry && <Button onClick={onRetry}>Try again</Button>}
        >
            {error?.message}
        </Notice>
    );
}

export function Confirm({ open, title, children, confirmLabel, busy, onConfirm, onClose }) {
    const cancel = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        cancel.current?.focus();
        const onKey = (e) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    if (!open) return null;
    return createPortal(
        <div className="fixed inset-0 z-40 flex animate-fade-in items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-sm animate-pop-in rounded-xl bg-white p-5 shadow-xl">
                <h2 id="confirm-title" className="text-[15px] font-semibold">{title}</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{children}</p>
                <div className="mt-5 flex justify-end gap-2">
                    <button ref={cancel} type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
                    <Button variant="danger" busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
                </div>
            </div>
        </div>,
        document.body,
    );
}

const Toasts = createContext(() => {});
export const useToast = () => useContext(Toasts);

export function ToastProvider({ children }) {
    const [toast, setToast] = useState(null);
    const show = useCallback((text, tone = "ok") => setToast({ text, tone, id: Date.now() }), []);
    useEffect(() => {
        if (!toast) return undefined;
        const t = setTimeout(() => setToast(null), toast.tone === "error" ? 6000 : 3000);
        return () => clearTimeout(t);
    }, [toast]);
    return (
        <Toasts.Provider value={show}>
            {children}
            <div className="pointer-events-none fixed inset-x-0 bottom-[max(20px,env(safe-area-inset-bottom))] z-50 flex justify-center px-4" aria-live="polite">
                {toast && (
                    <p key={toast.id} className="flex max-w-sm animate-fade-up items-center gap-2 rounded-lg bg-ink px-3.5 py-2.5 text-[13px] font-medium text-white shadow-lg">
                        {toast.tone === "error" && <CircleAlert className="h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />}
                        {toast.text}
                    </p>
                )}
            </div>
        </Toasts.Provider>
    );
}
