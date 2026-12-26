import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Check, ImageOff, Link2 } from "lucide-react";
import { Button, ErrorNotice, Notice, useToast } from "../components/ui.jsx";
import { openDashboard } from "../lib/bridge.js";
import { readLink, start } from "../lib/droppy.js";
import { timeAgo } from "../lib/format.js";
import { money } from "../lib/price.js";
import { useSession } from "../lib/session.jsx";
import Review from "./Review.jsx";

// Paste a link, check the product, done. One screen with three moments.
export default function Import() {
    const { store } = useSession();
    const toast = useToast();
    const [setup, setSetup] = useState(null);
    const [error, setError] = useState(null);
    const [url, setUrl] = useState("");
    const [reading, setReading] = useState(false);
    const [problem, setProblem] = useState(null);
    const [found, setFound] = useState(null);
    const [added, setAdded] = useState(null);

    const load = useCallback(async () => {
        try {
            setSetup(await start(store.currency?.code));
            setError(null);
        } catch (e) {
            setError(e);
        }
    }, [store.currency?.code]);
    useEffect(() => {
        load();
    }, [load]);

    const read = async (e) => {
        e.preventDefault();
        if (!url.trim()) return setProblem("Paste a product link first.");
        setProblem(null);
        setReading(true);
        try {
            setFound(await readLink(url));
        } catch (err) {
            setProblem(err.message);
        } finally {
            setReading(false);
        }
    };
    const onAdded = (product) => {
        setFound(null);
        setUrl("");
        setAdded(product);
        load();
    };

    if (error && !setup) return <Centre><ErrorNotice error={error} onRetry={load} /></Centre>;
    if (found && setup) {
        return <Review found={found} setup={setup} store={store} onBack={() => setFound(null)} onAdded={onAdded} onCategory={(c) => setSetup((s) => ({ ...s, categories: [...s.categories, c] }))} toast={toast} />;
    }
    if (added) {
        return (
            <Centre>
                <Notice
                    icon={
                        <span className="relative block">
                            <Picture src={added.image} className="h-20 w-20 rounded-xl" />
                            <span className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 animate-pop-in items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-white">
                                <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
                            </span>
                        </span>
                    }
                    title="Added to your store"
                    action={
                        <div className="flex gap-2">
                            <Button onClick={() => openDashboard(`/inventory/${added.id}`)}>Open in Salesive</Button>
                            <Button variant="primary" onClick={() => setAdded(null)}>Import another</Button>
                        </div>
                    }
                >
                    {added.name}
                </Notice>
            </Centre>
        );
    }

    const imports = setup?.imports;
    return (
        <main className="mx-auto max-w-2xl px-4 pb-12 pt-10 sm:px-6 sm:pt-16">
            <h1 className="text-xl font-semibold tracking-tight">Import a product</h1>
            <p className="mt-1 text-ink-2">Paste its link from any shop. We fill in what the shop lets us read, you add the rest.</p>
            <form onSubmit={read} className="mt-5 flex flex-col gap-2 sm:flex-row" noValidate>
                <label className="relative min-w-0 flex-1">
                    <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
                    <input
                        className="input !h-11 pl-9"
                        type="url"
                        inputMode="url"
                        autoComplete="off"
                        placeholder="https://www.amazon.com/dp/..."
                        aria-label="Product link"
                        aria-invalid={Boolean(problem)}
                        aria-describedby={problem ? "link-problem" : undefined}
                        value={url}
                        disabled={reading}
                        onChange={(e) => {
                            setUrl(e.target.value);
                            setProblem(null);
                        }}
                    />
                </label>
                <Button type="submit" variant="primary" className="!h-11 sm:px-5" busy={reading} disabled={!setup}>Continue</Button>
            </form>
            <p id="link-problem" role="alert" className="mt-2 min-h-[20px] text-[13px] text-red-700">{problem}</p>

            {imports?.length > 0 && (
                <section className="mt-8 animate-fade-in">
                    <h2 className="text-[13px] font-medium text-ink-2">Imported before</h2>
                    <ul className="mt-1 divide-y divide-line">
                        {imports.map((i) => (
                            <li key={i.productId}>
                                <button type="button" onClick={() => openDashboard(`/inventory/${i.productId}`)} className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-soft">
                                    <Picture src={i.image} className="h-11 w-11 rounded-lg" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-medium">{i.name}</span>
                                        <span className="mt-0.5 block text-[13px] text-ink-3">{[i.source, i.source ? timeAgo(i.at).toLowerCase() : timeAgo(i.at)].filter(Boolean).join(", ")}</span>
                                    </span>
                                    <span className="shrink-0 font-medium tabular-nums">{money(i.price, store.currency)}</span>
                                    <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-3 transition-colors group-hover:text-ink" aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </main>
    );
}

export function Picture({ src, className }) {
    const [broken, setBroken] = useState(false);
    if (!src || broken) {
        return (
            <span className={`flex shrink-0 items-center justify-center bg-soft-2 text-ink-3 ${className}`}>
                <ImageOff className="h-4 w-4" aria-hidden="true" />
            </span>
        );
    }
    return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`shrink-0 border border-line bg-white object-contain ${className}`} />;
}

const Centre = ({ children }) => <main className="flex min-h-[100dvh] items-center justify-center">{children}</main>;
