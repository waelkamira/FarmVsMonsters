import "../../studio/studio.css";
import "../fx-studio.css";
import SkeletalRigStudio from "./SkeletalRigStudio.jsx";

export const metadata = { title: "محرر العظام | FarmVsMonsters", description: "قصّ الشخصية إلى أجزاء وحرّكها بعظام ومفاتيح وإيزينغ وأحداث." };

export default async function RigStudioPage({ searchParams }) {
  const params = await searchParams;
  const initialAssetId = typeof params?.asset === "string" ? params.asset : "";
  return <SkeletalRigStudio initialAssetId={initialAssetId} />;
}
