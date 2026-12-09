import StudioNavigation from "../studio/StudioNavigation.jsx";
import "../studio/studio-navigation.css";

export default function FxStudioLayout({ children }) {
  return (
    <div className="studio-route-layout">
      <StudioNavigation />
      <div className="studio-route-content">{children}</div>
    </div>
  );
}
