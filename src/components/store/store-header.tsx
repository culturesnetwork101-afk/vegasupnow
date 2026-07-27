"use client";

import Link from "next/link";
import Image from "next/image";
import { ShoppingBag, ArrowLeft } from "lucide-react";
import { useCart } from "./cart-context";
import styles from "./store.module.css";

export default function StoreHeader() {
  const { count, open } = useCart();

  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/store" className={styles.brand}>
          <Image
            src="/logo-chip.jpg"
            alt="Vegas Up Now"
            width={42}
            height={42}
            className={styles.brandMark}
          />
          <span className={styles.brandText}>
            <span className={styles.brandTop}>Cultures Network Connections</span>
            <span className={styles.brandBottom}>Lounge</span>
          </span>
        </Link>

        <div className={styles.headerRight}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={15} />
            <span>Back to the show</span>
          </Link>
          <button type="button" className={styles.cartBtn} onClick={open} aria-label="Open cart">
            <ShoppingBag size={16} />
            Cart
            {count > 0 && <span className={styles.cartCount}>{count}</span>}
          </button>
        </div>
      </div>
    </header>
  );
}
