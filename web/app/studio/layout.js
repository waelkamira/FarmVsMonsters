import StudioNavigation from "./StudioNavigation.jsx";
import "./studio-navigation.css";

export const metadata = {
  title: "FarmVsMonsters Studio",
};

export default function StudioLayout({ children }) {
  return (
    <div className="studio-route-layout">
      <StudioNavigation />
      <div className="studio-route-content">{children}</div>
    </div>
  );
}
