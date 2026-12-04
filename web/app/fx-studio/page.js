import "../studio/studio.css";
import "./fx-studio.css";
import FxStudioWorkspace from "./FxStudioWorkspace.jsx";

export const metadata = { title: "FX Studio | FarmVsMonsters", description: "مساحة مستقلة لرفع الشخصيات وضبط الحركة والمؤثرات ونشرها." };

export default async function FxStudioPage({ searchParams }) {
  const params = await searchParams;
  const initialAssetId = typeof params?.asset === "string" ? params.asset : "";
  return <FxStudioWorkspace initialAssetId={initialAssetId} />;
}
