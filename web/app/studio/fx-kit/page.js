import { redirect } from "next/navigation";

export const metadata = { title: "FX Studio | FarmVsMonsters" };

export default async function LegacyFxStudioRoute({ searchParams }) {
  const params = await searchParams;
  const assetId = typeof params?.asset === "string" ? params.asset : "";
  redirect("/fx-studio" + (assetId ? "?asset=" + encodeURIComponent(assetId) : ""));
}
