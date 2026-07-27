import type { Metadata } from "next";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/store/cart-context";
import StoreHeader from "@/components/store/store-header";
import CartDrawer from "@/components/store/cart-drawer";

export const metadata: Metadata = {
  title: "Cultures Network Connections Lounge | Vegas Up Now",
  description:
    "Official Vegas Up Now merch — the Cultures Network Connections Lounge. Printed to order and shipped worldwide.",
  alternates: { canonical: "/store" },
  openGraph: {
    title: "Cultures Network Connections Lounge",
    description: "Official Vegas Up Now merch. Wear the frequency.",
    url: "/store",
  },
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <StoreHeader />
      <main>{children}</main>
      <Footer />
      <CartDrawer />
    </CartProvider>
  );
}
