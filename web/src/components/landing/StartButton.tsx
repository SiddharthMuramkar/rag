// The one button on a public page. Visitors start lesson 1; anyone signed in goes back to where they were.

import { SITE } from "@/copy/landing";
import { LESSONS_HREF, START_HREF } from "@/lib/links";
import { WayIn } from "./WayIn";

/** `aside` is a line under the button that only makes sense to someone who hasn't signed in. */
export function StartButton({ aside }: { aside?: string }) {
  return <WayIn start={{ label: SITE.start, href: START_HREF }} back={{ label: SITE.back, href: LESSONS_HREF }} aside={aside} />;
}
