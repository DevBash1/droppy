import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ImagePlus, Info, X } from "lucide-react";
import { Button, cx, IconButton } from "../components/ui.jsx";
import { pickFiles } from "../lib/bridge.js";
import { addCategory, addProduct, shortName } from "../lib/droppy.js";
import { timeAgo } from "../lib/format.js";
import { costIn, currencyChoices, markupFrom, money, priceFrom, toNumber } from "../lib/price.js";
import { Picture } from "./Import.jsx";

// The product as it will be in the store. Everything can be changed.
export default function Review({ found, setup, store, onBack, onAdded, onCategory, toast }) {
    const { product, shop } = found;
    const code = store.currency?.code;
    const { rates } = setup;
    const [f, setF] = useState(() => {
        const cost = product?.price ? { amount: String(product.price.amount), currency: product.price.currency } : { amount: "", currency: shop ? "USD" : code };
        const markup = String(setup.markup);
        const price = priceFrom(costIn(cost, code, rates), markup);
        return {
            name: shortName(product?.name),
            description: product?.description || "",
            images: product?.images || [],
            cost,
            markup,
            price: price === null ? "" : String(price),
            quantity: "10",
            weight: String(product?.weight || 0.5),
            category: "",
            listed: true,
        };
    });
    const [problem, setProblem] = useState(null); // { field, text }
    const [busy, setBusy] = useState(false);
    const form = useRef(null);
    const set = (fields) => {
        setF((old) => ({ ...old, ...fields }));
        setProblem(null);
    };

    const cost = costIn(f.cost, code, rates);
    // Cost and markup set the price. Typing a price sets the markup instead.
    const setCost = (next) => {
        const price = priceFrom(costIn(next, code, rates), f.markup);
        set({ cost: next, price: price === null ? "" : String(price) });
    };
    const setMarkup = (markup) => {
        const price = priceFrom(cost, markup);
        set({ markup, ...(price === null ? {} : { price: String(price) }) });
    };
    const setPrice = (price) => {
        const markup = markupFrom(cost, price);
        set({ price, ...(markup === null ? {} : { markup: String(markup) }) });
    };
    const profit = cost !== null && toNumber(f.price) > 0 ? Number(f.price) - cost : null;
    const converted = f.cost.currency !== code;

    const message = useMemo(() => {
        if (found.before) return `You imported this ${timeAgo(found.before.at).toLowerCase()}. Adding it again makes a second product.`;
        if (!product) return shop ? `${shop} didn't let us read this page. Fill the product in here.` : "We can't read this shop. Fill the product in here.";
        if (!product.price) return `${shop} didn't show us the price. Type what you pay for it.`;
        return null;
    }, [found, product, shop]);

    const addPictures = async () => {
        try {
            const picked = await pickFiles({ mediaType: "images", multiple: true, maxSelection: 10 - f.images.length });
            const urls = (picked || []).map((p) => p.url);
            if (urls.length) set({ images: [...new Set([...f.images, ...urls])].slice(0, 10) });
        } catch {
            toast("The file picker didn't open. Try again.", "error");
        }
    };

    const submit = async (e) => {
        e.preventDefault();
        const wrong = [
            ["name", !f.name.trim() && "Give the product a name."],
            ["price", !(toNumber(f.price) > 0) && "Set a price to sell it for."],
            ["category", !f.category && "Pick a category."],
            ["quantity", !(Number.isInteger(toNumber(f.quantity)) && Number(f.quantity) >= 0) && "Use a whole number."],
            ["weight", !(toNumber(f.weight) > 0) && "Set the weight in kilos."],
        ].find(([, text]) => text);
        if (wrong) {
            setProblem({ field: wrong[0], text: wrong[1] });
            form.current?.querySelector(`[name="${wrong[0]}"]`)?.focus();
            return;
        }
        setBusy(true);
        try {
            onAdded(await addProduct({ ...f, cost: undefined, url: found.url, source: shop }));
        } catch (err) {
            toast(err.message, "error");
            setBusy(false);
        }
    };
    const field = (name) => ({ name, id: `f-${name}`, "aria-invalid": problem?.field === name || undefined });
    const error = (name) => problem?.field === name && problem.text;

    return (
        <form ref={form} onSubmit={submit} noValidate className="flex h-[100dvh] animate-fade-in flex-col">
            <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-3">
                <IconButton label="Back" onClick={onBack} disabled={busy}><ArrowLeft className="h-[18px] w-[18px]" /></IconButton>
                <h1 className="truncate font-semibold">Check the product</h1>
                {shop && <span className="ml-auto pr-2 text-[13px] text-ink-3">{shop}</span>}
            </header>

            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
                    {message && (
                        <p className="mb-5 flex items-start gap-2 rounded-lg bg-brand-soft px-3 py-2.5 text-[13px] text-brand-dark">
                            <Info className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
                            {message}
                        </p>
                    )}
                    <div className="grid gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_320px]">
                        <div className="space-y-5">
                            <Pictures images={f.images} onChange={(images) => set({ images })} onAdd={addPictures} />
                            <Field label="Name" htmlFor="f-name" error={error("name")} hint={f.name.length > 85 ? `${f.name.length} of 100` : null}>
                                <input {...field("name")} className="input" maxLength={100} value={f.name} onChange={(e) => set({ name: e.target.value })} />
                            </Field>
                            <Field label="Description" htmlFor="f-description">
                                <textarea {...field("description")} className="input" rows={9} value={f.description} onChange={(e) => set({ description: e.target.value })} />
                            </Field>
                        </div>

                        <div className="space-y-5">
                            <div className="rounded-xl border border-line p-4">
                                <Field label="You pay" htmlFor="f-cost" hint={converted && cost !== null ? `About ${money(roundMoney(cost), store.currency)}` : null}>
                                    <div className="flex gap-2">
                                        <input {...field("cost")} className="input tabular-nums" inputMode="decimal" placeholder="0" value={f.cost.amount} onChange={(e) => setCost({ ...f.cost, amount: decimal(e.target.value) })} />
                                        <select className="input !w-[92px] shrink-0" aria-label="Currency you pay in" value={f.cost.currency} onChange={(e) => setCost({ ...f.cost, currency: e.target.value })}>
                                            {currencyChoices(f.cost.currency, code).map((c) => <option key={c}>{c}</option>)}
                                        </select>
                                    </div>
                                </Field>
                                <div className="mt-4 grid grid-cols-[96px_minmax(0,1fr)] gap-3">
                                    <Field label="Markup" htmlFor="f-markup">
                                        <Suffixed unit="%">
                                            <input {...field("markup")} className="input pr-8 tabular-nums" inputMode="decimal" disabled={cost === null} value={cost === null ? "" : f.markup} onChange={(e) => setMarkup(decimal(e.target.value))} />
                                        </Suffixed>
                                    </Field>
                                    <Field label={`You sell for (${code || "store currency"})`} htmlFor="f-price" error={error("price")}>
                                        <input {...field("price")} className="input font-semibold tabular-nums" inputMode="decimal" placeholder="0" value={f.price} onChange={(e) => setPrice(decimal(e.target.value))} />
                                    </Field>
                                </div>
                                <p className={cx("mt-3 text-[13px]", profit < 0 ? "font-medium text-red-700" : "text-ink-2")}>
                                    {profit === null
                                        ? converted && !rates && f.cost.amount
                                            ? "We couldn't load today's exchange rates. Type your price."
                                            : "Add what you pay to see your profit."
                                        : profit < 0
                                          ? `You lose ${money(-roundMoney(profit), store.currency)} on each sale.`
                                          : `You keep ${money(roundMoney(profit), store.currency)} on each sale, before delivery to you.`}
                                </p>
                            </div>

                            <Category {...field("category")} list={setup.categories} value={f.category} error={error("category")} onChange={(category) => set({ category })} onCreated={onCategory} toast={toast} />
                            <div className="grid grid-cols-2 gap-3">
                                <Field label="How many" htmlFor="f-quantity" error={error("quantity")}>
                                    <input {...field("quantity")} className="input tabular-nums" inputMode="numeric" value={f.quantity} onChange={(e) => set({ quantity: e.target.value.replace(/\D/g, "") })} />
                                </Field>
                                <Field label="Weight" htmlFor="f-weight" error={error("weight")}>
                                    <Suffixed unit="kg">
                                        <input {...field("weight")} className="input pr-9 tabular-nums" inputMode="decimal" value={f.weight} onChange={(e) => set({ weight: decimal(e.target.value) })} />
                                    </Suffixed>
                                </Field>
                            </div>
                            <label className="relative flex cursor-pointer items-center justify-between gap-3">
                                <span>
                                    <span className="block font-medium">Show in my store now</span>
                                    <span className="block text-[13px] text-ink-3">Off keeps it hidden from customers.</span>
                                </span>
                                <input type="checkbox" role="switch" className="peer sr-only" checked={f.listed} onChange={(e) => set({ listed: e.target.checked })} />
                                <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 peer-focus-visible:ring-offset-2" />
                            </label>
                            {converted && rates && (
                                <p className="text-xs text-ink-3">
                                    <a className="hover:underline" href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a>
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <footer className="shrink-0 border-t border-line py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
                <div className="mx-auto flex max-w-5xl items-center justify-end gap-4 px-4 sm:px-6">
                    {toNumber(f.price) > 0 && <span className="text-ink-2">Sells for <span className="font-semibold tabular-nums text-ink">{money(f.price, store.currency)}</span></span>}
                    <Button type="submit" variant="primary" className="px-5" busy={busy}>Add to my store</Button>
                </div>
            </footer>
        </form>
    );
}

const roundMoney = (n) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100);
const decimal = (text) => text.replace(/,/g, ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

const Field = ({ label, htmlFor, hint, error, children }) => (
    <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <label htmlFor={htmlFor} className="text-[13px] font-medium">{label}</label>
            {hint && <span className="text-xs tabular-nums text-ink-3">{hint}</span>}
        </div>
        {children}
        {error && <p role="alert" className="mt-1 text-[13px] text-red-700">{error}</p>}
    </div>
);

const Suffixed = ({ unit, children }) => (
    <div className="relative">
        {children}
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">{unit}</span>
    </div>
);

function Pictures({ images, onChange, onAdd }) {
    return (
        <div>
            <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-[13px] font-medium">Pictures</span>
                {images.length > 1 && <span className="text-xs text-ink-3">Tap one to show it first</span>}
            </div>
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {images.map((src, n) => (
                    <li key={src} className="group relative">
                        <button type="button" aria-label={n ? `Show picture ${n + 1} first` : "First picture"} onClick={() => onChange([src, ...images.filter((i) => i !== src)])} className={cx("block w-full overflow-hidden rounded-lg", n === 0 && "ring-2 ring-ink ring-offset-2")}>
                            <Picture src={src} className="aspect-square w-full rounded-lg" />
                        </button>
                        <button type="button" aria-label={`Remove picture ${n + 1}`} onClick={() => onChange(images.filter((i) => i !== src))} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-ink-2 shadow-sm transition-colors hover:text-ink">
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    </li>
                ))}
                {images.length < 10 && (
                    <li>
                        <button type="button" onClick={onAdd} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 text-ink-2 transition-colors hover:border-slate-400 hover:bg-soft">
                            <ImagePlus className="h-[18px] w-[18px]" aria-hidden="true" />
                            <span className="text-xs">Add</span>
                        </button>
                    </li>
                )}
            </ul>
        </div>
    );
}

function Category({ list, value, error, onChange, onCreated, toast, ...field }) {
    const [name, setName] = useState(null); // null: picking from the list
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!list.length) setName("");
        // Only on the first look: a store without categories starts by making one.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const create = async () => {
        const wanted = name.trim();
        if (!wanted) return;
        const same = list.find((c) => c.name.toLowerCase() === wanted.toLowerCase());
        setBusy(true);
        try {
            const category = same || (await addCategory(wanted));
            if (!same) onCreated(category);
            onChange(category.id);
            setName(null);
        } catch (e) {
            toast(e.message, "error");
        } finally {
            setBusy(false);
        }
    };
    return (
        <Field label="Category" htmlFor={field.id} error={error}>
            {name === null ? (
                <select {...field} className={cx("input", !value && "text-ink-3")} value={value} onChange={(e) => (e.target.value === "new" ? setName("") : onChange(e.target.value))}>
                    <option value="" disabled>Pick a category</option>
                    {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    <option value="new">New category...</option>
                </select>
            ) : (
                <div className="flex gap-2">
                    <input
                        {...field}
                        className="input"
                        placeholder="New category"
                        autoFocus={list.length > 0}
                        maxLength={60}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") e.preventDefault(), create();
                            if (e.key === "Escape" && list.length) setName(null);
                        }}
                    />
                    <Button className="!h-10 sm:!h-9" busy={busy} disabled={!name.trim()} onClick={create}>Create</Button>
                    {list.length > 0 && <IconButton label="Pick from the list" onClick={() => setName(null)}><X className="h-4 w-4" /></IconButton>}
                </div>
            )}
        </Field>
    );
}
