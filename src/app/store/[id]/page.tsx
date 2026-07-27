import { notFound } from "next/navigation";
import { getProduct, isStoreConfigured } from "@/lib/printful";
import ProductView from "@/components/store/product-view";
import styles from "@/components/store/store.module.css";

export const revalidate = 3600;

// Next 16: route params arrive as a Promise.
export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numId = Number(id);
  if (!isStoreConfigured() || !Number.isInteger(numId) || numId <= 0) {
    notFound();
  }

  const product = await getProduct(numId);
  if (!product || product.variants.length === 0) {
    notFound();
  }

  return (
    <section className={styles.lounge}>
      <div className={styles.container}>
        <ProductView product={product} />
      </div>
    </section>
  );
}
