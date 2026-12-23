import { SHARE_SIZE, sharePicture } from "@/components/landing/sharePicture";
import { HOME } from "@/copy/landing";
import { BRAND } from "@/copy/strings";

export const alt = `${BRAND.name}. ${HOME.title.join(" ")}`;
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default function ShareImage() {
  return sharePicture(HOME.title);
}
