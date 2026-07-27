"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { useCart } from "@/components/store/cart-context";
import styles from "@/components/store/store.module.css";

export default function SuccessPage() {
  const { clear } = useCart();

  // The order is placed and paid — empty the bag so a refresh doesn't re-show it.
  useEffect(() => {
    clear();
  }, [clear]);

  return (
    <section className={styles.lounge}>
      <div className={styles.container}>
        <div className={`glass ${styles.success}`}>
          <span className={styles.successIcon}>
            <Check size={28} strokeWidth={1.6} />
          </span>
          <h1 className={styles.successTitle}>Order received</h1>
          <p className={styles.successText}>
            Thanks for supporting the show. A receipt is on its way to your email, and your order
            is printed to order and shipped from Printful. Real people you can reach if you need
            anything.
          </p>
          <Link href="/store" className="btn btn-ghost">
            Back to the lounge
          </Link>
        </div>
      </div>
    </section>
  );
}
