"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Minus, ArrowLeft, ShoppingBag } from "lucide-react";
import { useCart } from "./cart-context";
import styles from "./store.module.css";

interface Variant {
  id: number;
  name: string;
  price: number;
  currency: string;
  available: boolean;
  imageUrl: string | null;
}
interface Product {
  id: number;
  name: string;
  variants: Variant[];
}

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

/** "Vegas Tee - Black / L" -> "Black / L" so the option reads cleanly. */
function variantLabel(productName: string, variantName: string) {
  if (variantName.startsWith(productName)) {
    return variantName.slice(productName.length).replace(/^\s*[-–—:]\s*/, "") || variantName;
  }
  return variantName;
}

export default function ProductView({ product }: { product: Product }) {
  const { add } = useCart();
  const [selectedId, setSelectedId] = useState<number>(
    product.variants.find((v) => v.available)?.id ?? product.variants[0]?.id ?? 0,
  );
  const [qty, setQty] = useState(1);

  const selected = useMemo(
    () => product.variants.find((v) => v.id === selectedId) ?? product.variants[0],
    [product.variants, selectedId],
  );

  if (!selected) {
    return (
      <div className={styles.backRow}>
        <Link href="/store" className={styles.backLink}>
          <ArrowLeft size={15} /> <span>Back to the lounge</span>
        </Link>
        <p className={styles.detailNote}>This piece has no options available right now.</p>
      </div>
    );
  }

  const image = selected.imageUrl ?? product.variants.find((v) => v.imageUrl)?.imageUrl ?? null;

  function addToBag() {
    if (!selected.available) return;
    add(
      {
        variantId: selected.id,
        productId: product.id,
        productName: product.name,
        variantName: variantLabel(product.name, selected.name),
        price: selected.price,
        currency: selected.currency,
        image,
      },
      qty,
    );
  }

  return (
    <>
      <div className={styles.backRow}>
        <Link href="/store" className={styles.backLink}>
          <ArrowLeft size={15} /> <span>Back to the lounge</span>
        </Link>
      </div>

      <div className={styles.product}>
        <div className={`glass ${styles.productMedia}`}>
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt={product.name} className={styles.productImg} />
          )}
        </div>

        <div className={styles.productDetails}>
          <span className={`slate-eyebrow ${styles.productEyebrow}`}>
            <span className="slate-dot" />
            Lounge exclusive
          </span>
          <h1 className={styles.productName}>{product.name}</h1>
          <div className={styles.productPrice}>{money(selected.price, selected.currency)}</div>

          {product.variants.length > 1 && (
            <div className={styles.field}>
              <label htmlFor="variant">Options</label>
              <select
                id="variant"
                className={styles.select}
                value={selectedId}
                onChange={(e) => setSelectedId(Number(e.target.value))}
              >
                {product.variants.map((v) => (
                  <option key={v.id} value={v.id} disabled={!v.available}>
                    {variantLabel(product.name, v.name)}
                    {v.available ? "" : " — sold out"}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.qtyRow}>
            <span className={styles.qtyStepper}>
              <button
                type="button"
                className={styles.qtyBtn}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
              >
                <Minus size={16} />
              </button>
              <span className={styles.qtyValue}>{qty}</span>
              <button
                type="button"
                className={styles.qtyBtn}
                onClick={() => setQty((q) => Math.min(20, q + 1))}
                aria-label="Increase quantity"
              >
                <Plus size={16} />
              </button>
            </span>
          </div>

          {selected.available ? (
            <button type="button" className={`btn btn-primary ${styles.addBtn}`} onClick={addToBag}>
              <ShoppingBag size={17} />
              Add to bag
            </button>
          ) : (
            <p className={styles.soldOut}>This option is sold out right now.</p>
          )}

          <p className={styles.detailNote}>
            Printed to order and shipped by Printful. Shipping and tax are shown at checkout.
          </p>
        </div>
      </div>
    </>
  );
}
