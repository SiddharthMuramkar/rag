import { permanentRedirect } from "next/navigation";

// The old map page now lives at /progress. The proxy redirects first; this
// covers any request that reaches the route itself.
export default function MapPage(): never {
  permanentRedirect("/progress");
}
