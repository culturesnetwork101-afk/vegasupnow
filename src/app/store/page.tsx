import Link from "next/link";
import { Sparkles } from "lucide-react";
import { getCatalog, isStoreConfigured, type CatalogProduct } from "@/lib/printful";
import styles from "@/components/store/store.module.css";

// Rebuild the catalog hourly; merch changes rarely.
export const revalidate = 3600;

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export default async function StorePage() {
  const configured = isStoreConfigured();
  let products: CatalogProduct[] = [];
  if (configured) {
    try {
      products = await getCatalog();
    } catch {
      products = [];
    }
  }

  return (
    <section className={styles.lounge}>
      <div className={styles.container}>
        <div className={styles.hero}>
          <span className={`slate-eyebrow ${styles.heroEyebrow}`}>
            <span className="slate-dot" />
            Cultures Network Connections
          </span>
          <h1 className={`neon-title neon-breathe-gold ${styles.heroTitle}`}>The Lounge</h1>
          <div className={`divider ${styles.heroDivider}`} />
          <p className={styles.heroLead}>
            Official Vegas Up Now merch, printed to order. Wear the frequency.
          </p>
        </div>

        {products.length === 0 ? (
          <div className={`glass ${styles.comingSoon}`}>
            <span className={styles.comingRing}>
              <Sparkles size={26} strokeWidth={1.6} />
            </span>
            <h2 className={styles.comingTitle}>The first drop is on the way</h2>
            <p className={styles.comingText}>
              The lounge is being stocked right now. Check back soon, the merch is coming.
            </p>
          </div>
        ) : (
          <div className={styles.grid}>
            {products.map((p) => (
              <Link key={p.id} href={`/store/${p.id}`} className={`glass ${styles.card}`}>
                <div className={styles.cardMedia}>
                  {p.thumbnailUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.thumbnailUrl} alt={p.name} className={styles.cardImg} loading="lazy" />
                  )}
                </div>
                <div className={styles.cardBody}>
                  <span className={styles.cardName}>{p.name}</span>
                  {p.fromPrice != null && (
                    <span className={styles.cardPrice}>from {money(p.fromPrice, p.currency)}</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
