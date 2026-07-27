"use client";

/**
 * Client cart for the Cultures Network Connections Lounge.
 *
 * State lives here plus localStorage, so a cart survives a refresh. Prices are
 * kept only for display; the checkout route re-fetches every price from Printful
 * server-side, so a tampered localStorage value can never change what a customer
 * is actually charged.
 */

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";

export interface CartItem {
  /** Printful sync_variant_id — the only field the server trusts. */
  variantId: number;
  productId: number;
  productName: string;
  variantName: string;
  price: number;
  currency: string;
  image: string | null;
  quantity: number;
}

interface CartState {
  items: CartItem[];
  count: number;
  subtotal: number;
  currency: string;
  isOpen: boolean;
  add: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  setQty: (variantId: number, qty: number) => void;
  remove: (variantId: number) => void;
  clear: () => void;
  open: () => void;
  close: () => void;
}

const KEY = "cnc-lounge-cart-v1";
const MAX_QTY = 20;

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Load once on mount (avoids an SSR/client hydration mismatch).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time SSR-safe cart restore from localStorage after mount
        if (Array.isArray(parsed)) setItems(parsed.filter(isCartItem));
      }
    } catch {
      /* ignore corrupt storage */
    }
    setHydrated(true);
  }, []);

  // Persist after hydration.
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* storage full / disabled — cart still works in-memory */
    }
  }, [items, hydrated]);

  const add = useCallback((item: Omit<CartItem, "quantity">, qty = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.variantId === item.variantId);
      if (existing) {
        return prev.map((i) =>
          i.variantId === item.variantId
            ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + qty) }
            : i,
        );
      }
      return [...prev, { ...item, quantity: Math.min(MAX_QTY, Math.max(1, qty)) }];
    });
    setIsOpen(true);
  }, []);

  const setQty = useCallback((variantId: number, qty: number) => {
    setItems((prev) =>
      qty <= 0
        ? prev.filter((i) => i.variantId !== variantId)
        : prev.map((i) =>
            i.variantId === variantId
              ? { ...i, quantity: Math.min(MAX_QTY, qty) }
              : i,
          ),
    );
  }, []);

  const remove = useCallback((variantId: number) => {
    setItems((prev) => prev.filter((i) => i.variantId !== variantId));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const count = items.reduce((n, i) => n + i.quantity, 0);
  const subtotal = items.reduce((n, i) => n + i.price * i.quantity, 0);
  const currency = items[0]?.currency ?? "USD";

  return (
    <CartContext.Provider
      value={{
        items,
        count,
        subtotal,
        currency,
        isOpen,
        add,
        setQty,
        remove,
        clear,
        open: () => setIsOpen(true),
        close: () => setIsOpen(false),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

function isCartItem(v: unknown): v is CartItem {
  return (
    !!v &&
    typeof v === "object" &&
    typeof (v as CartItem).variantId === "number" &&
    typeof (v as CartItem).quantity === "number"
  );
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
