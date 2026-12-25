import { SessionProvider } from "./lib/session.jsx";
import { ToastProvider } from "./components/ui.jsx";
import Gate from "./components/Gate.jsx";
import Import from "./screens/Import.jsx";
import icon from "./assets/icon.png";

const APP = {
    name: "Droppy",
    icon,
    pitch: "Paste a product link from Amazon or AliExpress, set your profit, and sell it in your store.",
    approval: "Droppy needs permission to add products and categories to your store.",
};

export default function App() {
    return (
        <SessionProvider>
            <ToastProvider>
                <Gate app={APP}>
                    <Import />
                </Gate>
            </ToastProvider>
        </SessionProvider>
    );
}
