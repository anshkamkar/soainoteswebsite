import HomeClient from "@/components/home/HomeClient";
import { getLibrary } from "@/lib/library";

// New Drive uploads appear within the cache window; no rebuild is needed.
export const revalidate = 300;

export default async function HomePage() {
  const { data, error } = await getLibrary();
  return <HomeClient library={data} error={error} />;
}
