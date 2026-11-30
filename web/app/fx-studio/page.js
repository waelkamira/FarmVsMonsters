import "../studio/studio.css";
import "./fx-studio.css";
import FxStudioWorkspace from "./FxStudioWorkspace.jsx";

export const metadata = { title: "FX Studio | FarmVsMonsters", description: "مساحة مستقلة لرفع الشخصيات وضبط الحركة والمؤثرات ونشرها." };

export default function FxStudioPage() {
  return <FxStudioWorkspace />;
}
