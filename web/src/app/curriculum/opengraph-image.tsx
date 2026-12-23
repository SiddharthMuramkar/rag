import { SHARE_SIZE, sharePicture } from "@/components/landing/sharePicture";
import { COURSES_PAGE } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { COURSE_STATS } from "@/lib/curriculum/courseCatalog";

const TITLE = COURSES_PAGE.shareTitle(COURSE_STATS.lessons);

export const alt = `${BRAND.name}. ${TITLE.join(" ")}`;
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default function ShareImage() {
  return sharePicture(TITLE);
}
