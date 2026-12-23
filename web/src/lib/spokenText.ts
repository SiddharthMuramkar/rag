/** Lesson text as a screen reader should say it, without the marks for bold. */
export const spokenText = (text: string): string => text.replaceAll("**", "");
