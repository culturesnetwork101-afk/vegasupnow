"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Plus, Minus, ShoppingBag } from "lucide-react";
import { useCart } from "./cart-context";
import styles from "./store.module.css";

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export default function CartDrawer() {
  const { items, isOpen, close, setQty, remove, subtotal, currency } = useCart();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lock body scroll and close on Escape while open.
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, close]);

  async function checkout() {
    if (!items.length) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/store/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        window.location.href = data.url;
        return;
      }
      setError(data.error ?? "Could not start checkout. Please try again.");
    } catch {
      setError("Could not reach checkout. Check your connection and try again.");
    }
    setLoading(false);
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            className={styles.drawerOverlay}
            onClick={close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          />
          <motion.aside
            className={styles.drawer}
            role="dialog"
            aria-modal="true"
            aria-label="Shopping cart"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className={styles.drawerHeader}>
              <span className={styles.drawerTitle}>Your bag</span>
              <button type="button" className={styles.closeBtn} onClick={close} aria-label="Close cart">
                <X size={18} />
              </button>
            </div>

            {items.length === 0 ? (
              <div className={styles.drawerEmpty}>
                <ShoppingBag size={30} strokeWidth={1.5} style={{ opacity: 0.5, marginBottom: "0.75rem" }} />
                <p>Your bag is empty.</p>
              </div>
            ) : (
              <div className={styles.drawerItems}>
                {items.map((item) => (
                  <div key={item.variantId} className={styles.lineItem}>
                    {item.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image} alt="" className={styles.lineThumb} />
                    ) : (
                      <span className={styles.lineThumb} aria-hidden="true" />
                    )}
                    <div className={styles.lineInfo}>
                      <div className={styles.lineName}>{item.productName}</div>
                      <div className={styles.linePrice}>
                        {item.variantName} · {money(item.price, item.currency)}
                      </div>
                      <div className={styles.lineControls}>
                        <span className={styles.miniStepper}>
                          <button
                            type="button"
                            className={styles.miniBtn}
                            onClick={() => setQty(item.variantId, item.quantity - 1)}
                            aria-label="Decrease quantity"
                          >
                            <Minus size={13} />
                          </button>
                          <span className={styles.miniValue}>{item.quantity}</span>
                          <button
                            type="button"
                            className={styles.miniBtn}
                            onClick={() => setQty(item.variantId, item.quantity + 1)}
                            aria-label="Increase quantity"
                          >
                            <Plus size={13} />
                          </button>
                        </span>
                        <button
                          type="button"
                          className={styles.removeBtn}
                          onClick={() => remove(item.variantId)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {items.length > 0 && (
              <div className={styles.drawerFooter}>
                <div className={styles.subtotalRow}>
                  <span className={styles.subtotalLabel}>Subtotal</span>
                  <span className={styles.subtotalValue}>{money(subtotal, currency)}</span>
                </div>
                <p className={styles.shipNote}>Shipping and tax calculated at checkout.</p>
                <button
                  type="button"
                  className={`btn btn-primary ${styles.checkoutBtn}`}
                  onClick={checkout}
                  disabled={loading}
                >
                  {loading ? "Starting checkout..." : "Checkout"}
                </button>
                {error && (
                  <p className={styles.checkoutError} role="alert">
                    {error}
                  </p>
                )}
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
