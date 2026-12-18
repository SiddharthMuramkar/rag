import { AppHeader } from "@/components/chrome/AppHeader";
import { LandingPage } from "@/components/landing/LandingPage";

// Public landing. Signed-in visitors are sent to /learn by the proxy before this renders.
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      <AppHeader variant="public" />
      <LandingPage />
    </div>
  );
}
